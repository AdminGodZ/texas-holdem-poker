import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer(); });
afterAll(() => server.stop());

const password = 'correct horse';

describe('accounts', () => {
  it('creates an account, signs in and keeps the session in a protected cookie', async () => {
    const reply = await server.post('/api/register', { username: 'Annie_Duke', password });
    expect(reply.status).toBe(200);
    expect(reply.body.account).toMatchObject({ username: 'Annie_Duke', stats: { handsPlayed: 0, netChips: 0 } });
    expect(reply.setCookie).toMatch(/HttpOnly/i);
    expect(reply.setCookie).toMatch(/SameSite=Lax/i);
    expect((await server.get('/api/me', reply.cookie)).body.account.username).toBe('Annie_Duke');
    expect((await server.get('/api/me')).body.account).toBeNull();
    expect((await server.get('/api/me', 'session=made-up')).body.account).toBeNull();
  });

  it('treats usernames that only differ in letter case as the same', async () => {
    await server.register('Doyle');
    const again = await server.post('/api/register', { username: 'dOYLE', password });
    expect(again.status).toBe(409);
    expect(again.body.error).toContain('taken');
    const login = await server.post('/api/login', { username: 'DOYLE', password });
    expect(login.body.account.username).toBe('Doyle');
  });

  it('lets only one of two simultaneous sign-ups have a username', async () => {
    const replies = await Promise.all([1, 2, 3].map(() => server.post('/api/register', { username: 'racer', password })));
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it.each([
    [{ username: 'ab', password }, 'at least 3'],
    [{ username: 'has space', password }, 'letters, numbers'],
    [{ username: 'x'.repeat(17), password }, 'at most 16'],
    [{ username: 'shortpass', password: '1234567' }, 'at least 8'],
  ])('explains what is wrong with %o', async (body, message) => {
    const reply = await server.post('/api/register', body);
    expect(reply.status).toBe(400);
    expect(reply.body.error).toContain(message);
  });

  it('gives the same answer for a wrong password and an unknown username', async () => {
    await server.register('known');
    const wrong = await server.post('/api/login', { username: 'known', password: 'nope nope' });
    const unknown = await server.post('/api/login', { username: 'unknown', password: 'nope nope' });
    expect(wrong.status).toBe(401);
    expect(unknown).toMatchObject({ status: 401, body: wrong.body });
  });

  it('never stores passwords or session tokens in readable form', async () => {
    const cookie = await server.register('secretive', 'my very secret words');
    const users = JSON.stringify(await server.db.convex.run((ctx) => ctx.db.query('users').collect()));
    const sessions = JSON.stringify(await server.db.convex.run((ctx) => ctx.db.query('sessions').collect()));
    expect(users).toContain('secretive');
    expect(users).not.toContain('my very secret words');
    expect(sessions).not.toContain(cookie.split('=')[1]);
  });

  it('ends the session on sign out', async () => {
    const cookie = await server.register('leaver');
    await server.post('/api/logout', {}, cookie);
    expect((await server.get('/api/me', cookie)).body.account).toBeNull();
  });

  it('changes the password and signs out other devices', async () => {
    const first = await server.register('changer');
    const second = (await server.post('/api/login', { username: 'changer', password })).cookie;
    expect((await server.post('/api/password', { current: 'wrong one', next: 'brand new words' }, first)).status).toBe(401);
    const changed = await server.post('/api/password', { current: password, next: 'brand new words' }, first);
    expect(changed.status).toBe(200);
    expect((await server.get('/api/me', second)).body.account).toBeNull();
    expect((await server.get('/api/me', changed.cookie)).body.account.username).toBe('changer');
    expect((await server.post('/api/login', { username: 'changer', password })).status).toBe(401);
  });

  it('refuses requests and sockets from other sites', async () => {
    const cookie = await server.register('careful');
    const reply = await server.post('/api/logout', {}, cookie, { origin: 'https://evil.example' });
    expect(reply.status).toBe(403);
    await expect(server.connect(cookie, { origin: 'https://evil.example' })).rejects.toThrow();
    await expect(server.connect()).rejects.toThrow('signed-out');
  });

  it('slows down password guessing', async () => {
    const strict = await startServer({ db: server.db, authLimit: 3 });
    const statuses = [];
    for (let i = 0; i < 5; i++) {
      statuses.push((await strict.post('/api/login', { username: 'known', password: 'guess' })).status);
    }
    await strict.stop();
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
  });
});
