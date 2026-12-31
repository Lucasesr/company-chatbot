import { randomBytes } from 'node:crypto';
import Fastify from 'fastify';
import { ask } from '../../shared/engine.ts';
import { users } from '../../shared/data.ts';
import type { Lang, Ports, UserId } from '../../shared/types.ts';

const HOUR = 3_600_000;
/** Por sessão, por endereço (abrir outra sessão não zera a conta) e no total (o modelo atende poucas por vez). */
const LIMITS = { perSession: 20, perAddress: 60, sessionsPerAddress: 50, sessions: 1000, concurrent: 4 };
export type Deps = { ports: (user: UserId, lang: Lang) => Ports; info: { provider: string; model: string }; ready: () => Promise<unknown>; origins?: string[]; limits?: Partial<typeof LIMITS> };

export function buildApp({ ports, info, ready, origins = ['http://127.0.0.1:4751', 'http://localhost:4751'], limits }: Deps) {
  const max = { ...LIMITS, ...limits };
  const app = Fastify({ bodyLimit: 8192 });
  const sessions = new Map<string, { user: UserId; address: string; until: number; hits: number[] }>();
  const addresses = new Map<string, number[]>();
  let running = 0;
  const recent = (hits: number[], now: number) => hits.filter((t) => t > now - 60_000);
  const fail = (status: number, code: string) => Object.assign(new Error(code), { statusCode: status, code });

  app.addHook('onRequest', async (req, reply) => {
    const o = req.headers.origin;
    if (o && origins.includes(o)) reply.headers({ 'access-control-allow-origin': o, vary: 'Origin', 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST' });
    if (req.method === 'OPTIONS') return reply.code(204).send();
  });
  app.setErrorHandler((e: any, _req, reply) => {
    const status = e.statusCode ?? 500;
    if (status >= 500) console.error(e.message);
    reply.code(status).type('application/problem+json').send({ status, code: status >= 500 ? 'internal_error' : e.validation ? 'validation_failed' : String(e.code).startsWith('FST') ? 'bad_request' : e.code });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).type('application/problem+json').send({ status: 404, code: 'not_found' }));

  app.get('/health', async () => { await ready(); return { ok: true }; });
  app.get('/api/info', async () => info);

  // Login de demonstração, sem senha. O perfil fica no servidor: o navegador só recebe um código aleatório.
  app.post<{ Body: { user: UserId } }>('/api/session', { schema: { body: { type: 'object', additionalProperties: false, required: ['user'], properties: { user: { enum: Object.keys(users) } } } } }, async (req, reply) => {
    const now = Date.now();
    for (const [k, s] of sessions) if (s.until < now) sessions.delete(k);
    for (const [k, h] of addresses) if (!recent(h, now).length) addresses.delete(k);
    // Um endereço que passa da sua cota perde a própria sessão mais antiga, sem ocupar a vaga dos outros.
    const own = [...sessions].filter(([, s]) => s.address === req.ip);
    if (own.length >= max.sessionsPerAddress) sessions.delete(own[0]![0]);
    if (sessions.size >= max.sessions) throw fail(503, 'busy');
    const token = randomBytes(24).toString('base64url');
    sessions.set(token, { user: req.body.user, address: req.ip, until: now + HOUR, hits: [] });
    return reply.code(201).send({ token });
  });

  app.post<{ Body: { question: string; lang: Lang } }>('/api/ask', { schema: { body: { type: 'object', additionalProperties: false, required: ['question', 'lang'], properties: { question: { type: 'string', minLength: 1, maxLength: 2000 }, lang: { enum: ['pt', 'en', 'es'] } } } } }, async (req) => {
    const s = sessions.get((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    const now = Date.now();
    if (!s || s.until < now) throw fail(401, 'unauthenticated');
    s.hits = recent(s.hits, now);
    const fromAddress = recent(addresses.get(req.ip) ?? [], now);
    if (s.hits.length >= max.perSession || fromAddress.length >= max.perAddress) throw fail(429, 'rate_limited');
    if (running >= max.concurrent) throw fail(503, 'busy');
    s.hits.push(now);
    addresses.set(req.ip, [...fromAddress, now]);
    running++;
    try { return await ask(req.body.question, { role: users[s.user].role, lang: req.body.lang }, ports(s.user, req.body.lang)); } finally { running--; }
  });
  return app;
}
