import type { Account } from '@poker/protocol';
import { problems } from '@poker/protocol/messages';

/** A message that can be shown to the player as it is. */
export class ApiError extends Error {}

async function request<T>(path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  } catch {
    throw new ApiError(problems.unreachable);
  }
  const answer = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !answer) throw new ApiError(answer?.error ?? problems.noReply);
  return answer;
}

export const fetchAccount = async (): Promise<Account | null> => (await request<{ account: Account | null }>('/api/me')).account;
export const register = async (username: string, password: string): Promise<Account> =>
  (await request<{ account: Account }>('/api/register', { username, password })).account;
export const login = async (username: string, password: string): Promise<Account> =>
  (await request<{ account: Account }>('/api/login', { username, password })).account;
export const changePassword = async (current: string, next: string): Promise<Account> =>
  (await request<{ account: Account }>('/api/password', { current, next })).account;
export const logout = (): Promise<unknown> => request('/api/logout', {});
