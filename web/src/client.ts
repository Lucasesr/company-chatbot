// Uma interface, dois adaptadores: em memória (público) e HTTP (API real).
import { ask } from '../../shared/engine.ts';
import { memoryPorts } from '../../shared/memory.ts';
import { users } from '../../shared/data.ts';
import type { Lang, Reply, UserId } from '../../shared/types.ts';

export interface Client { ask(user: UserId, question: string, lang: Lang): Promise<Reply> }
export class ApiError extends Error { constructor(readonly code: string) { super(code); } }

export const memoryClient: Client = {
  // Pausa curta: sem ela, a resposta surge antes de o leitor perceber que perguntou.
  async ask(user, q, lang) { const [r] = await Promise.all([ask(q, { role: users[user].role, lang }, memoryPorts(user, lang)), new Promise((ok) => setTimeout(ok, 350))]); return r; },
};

export function httpClient(base: string): Client {
  const tokens = new Map<UserId, string>();
  const call = async (path: string, body: unknown, token?: string) => {
    let r: Response;
    try { r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) }); } catch { throw new ApiError('offline'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(data.code ?? 'internal_error');
    return data;
  };
  const login = async (user: UserId) => { const { token } = await call('/api/session', { user }); tokens.set(user, token); return token as string; };
  return {
    async ask(user, question, lang) {
      const token = tokens.get(user) ?? await login(user);
      try { return await call('/api/ask', { question, lang }, token); } catch (e) {
        if (!(e instanceof ApiError) || e.code !== 'unauthenticated') throw e;
        return call('/api/ask', { question, lang }, await login(user)); // sessão venceu ou a API reiniciou
      }
    },
  };
}
export const usingMock = import.meta.env.VITE_ADAPTER !== 'http';
export const client: Client = usingMock ? memoryClient : httpClient(import.meta.env.VITE_API_BASE ?? 'http://127.0.0.1:4750');
