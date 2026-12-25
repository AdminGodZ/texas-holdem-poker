import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from './helpers.ts';

const webRoot = mkdtempSync(join(tmpdir(), 'poker-site-'));
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  const page = '<!doctype html><title>Poker</title>';
  for (const folder of ['assets', 'sounds']) mkdirSync(join(webRoot, folder));
  writeFileSync(join(webRoot, 'index.html'), page);
  writeFileSync(join(webRoot, 'index.html.br'), brotliCompressSync(page));
  writeFileSync(join(webRoot, 'assets/app-1234.js'), 'plain()');
  writeFileSync(join(webRoot, 'assets/app-1234.js.br'), brotliCompressSync('packed()'));
  writeFileSync(join(webRoot, 'sounds/check.mp3'), 'sound');
  server = await startServer({ webRoot });
});
afterAll(async () => {
  await server.stop();
  await server.db.close();
  rmSync(webRoot, { recursive: true });
});

const get = async (path: string, encoding: string) => {
  const response = await fetch(server.url + path, { headers: { 'accept-encoding': encoding } });
  return { status: response.status, headers: response.headers, text: await response.text() };
};

describe('website', () => {
  it('sends compressed files to browsers that can read them', async () => {
    const packed = await get('/assets/app-1234.js', 'gzip, br');
    expect(packed.headers.get('content-encoding')).toBe('br');
    expect(packed.headers.get('content-type')).toContain('javascript');
    expect(packed.text).toBe('packed()');
    const plain = await get('/assets/app-1234.js', 'identity');
    expect(plain.headers.get('content-encoding')).toBeNull();
    expect(plain.text).toBe('plain()');
  });

  it('answers table links with the page, and unknown files and routes with an error', async () => {
    const page = await get('/table/abcdef', 'br');
    expect(page.status).toBe(200);
    expect(page.text).toContain('<title>Poker</title>');
    expect(page.headers.get('content-type')).toContain('text/html');
    expect((await get('/missing.js', 'br')).status).toBe(404);
    expect((await get('/api/missing', 'br')).status).toBe(404);
  });

  it('lets browsers keep what cannot go stale', async () => {
    const kept = async (path: string) => (await get(path, 'br')).headers.get('cache-control');
    expect(await kept('/')).toBe('no-cache');
    expect(await kept('/table/abcdef')).toBe('no-cache');
    expect(await kept('/assets/app-1234.js')).toContain('immutable');
    expect(await kept('/sounds/check.mp3')).toContain('max-age=86400');
  });
});
