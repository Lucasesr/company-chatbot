import { buildApp } from './app.ts';
import { dbPorts, pool } from './db.ts';
import { chatModel, provider } from './models.ts';

const app = buildApp({ ports: dbPorts, info: { provider, model: chatModel }, ready: () => pool.query('SELECT 1') });
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 4750) });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { void app.close().then(() => pool.end()).then(() => process.exit(0)); });
