// Cria o schema, grava os dados fictícios e vetoriza os trechos. Pode rodar de novo: só vetoriza o que mudou.
// Usa o dono do banco; a API nunca recebe esta credencial.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { allPassages, canRead, orders, products, users } from '../../shared/data.ts';
import { cleanDoc } from '../../shared/guard.ts';
import { embedAll, embedModel } from './models.ts';
import type { Lang } from '../../shared/types.ts';

const db = new pg.Client({ connectionString: process.env.OWNER_URL ?? 'postgres://owner:owner-demo-only@127.0.0.1:4752/chatbot' });
await db.connect();
await db.query('BEGIN');
await db.query(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
await db.query('TRUNCATE private.orders, private.products, private.role_access, private.users');
for (const [id, u] of Object.entries(users)) await db.query('INSERT INTO private.users VALUES ($1,$2,$3,$4)', [id, u.name, u.role, u.vacationDays]);
for (const [role, list] of Object.entries(canRead)) for (const a of list) await db.query('INSERT INTO private.role_access VALUES ($1,$2)', [role, a]);
for (const o of orders) await db.query('INSERT INTO private.orders VALUES ($1,$2,$3,$4,$5)', [o.number, o.owner, o.status, o.placedOn, o.dueOn]);
for (const p of products) await db.query('INSERT INTO private.products VALUES ($1,$2,$3)', [p.sku, p.name, p.units]);

const all = (['pt', 'en', 'es'] as Lang[]).flatMap((lang) => allPassages(lang).map(cleanDoc).map(({ removed, ...p }) => {
  if (removed.length) console.warn(`${p.id} (${lang}): ${removed.length} frase com cara de comando removida`);
  return { ...p, lang, hash: createHash('sha256').update(`${embedModel}\n${p.access}\n${p.title}\n${p.text}`).digest('hex') };
})).filter((p) => p.text);
const old = new Map((await db.query('SELECT id, lang, hash FROM private.passages')).rows.map((r) => [`${r.id}/${r.lang}`, r.hash]));
const changed = all.filter((p) => old.get(`${p.id}/${p.lang}`) !== p.hash);
if (changed.length) {
  const vectors = await embedAll(changed.map((p) => `${p.title}. ${p.text}`));
  for (const [i, p] of changed.entries()) {
    await db.query(`INSERT INTO private.passages VALUES ($1,$2,$3,$4,$5,$6,$7::vector, to_tsvector(private.config($2), $4 || '. ' || $5))
      ON CONFLICT (id, lang) DO UPDATE SET access=excluded.access, title=excluded.title, body=excluded.body, hash=excluded.hash, embedding=excluded.embedding, words=excluded.words`,
    [p.id, p.lang, p.access, p.title, p.text, p.hash, JSON.stringify(vectors[i])]);
  }
}
await db.query('DELETE FROM private.passages WHERE NOT (id || \'/\' || lang = ANY($1))', [all.map((p) => `${p.id}/${p.lang}`)]);
await db.query('COMMIT');
await db.end();
console.log(`índice pronto: ${changed.length} de ${all.length} trechos vetorizados`);
