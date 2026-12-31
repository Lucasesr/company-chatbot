import pg from 'pg';
import { compose, embedAll } from './models.ts';
import type { Facts, FnCall, Hit, Lang, Ports, UserId } from '../../shared/types.ts';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgres://assistant:assistant-demo-only@127.0.0.1:4752/chatbot', max: 5, connectionTimeoutMillis: 3000 });
pool.on('error', () => { /* conexão ociosa caiu: o pool abre outra */ });

const hits = (rows: any[]): Hit[] => rows.map((r) => ({ id: r.id, title: r.title, text: r.body, score: r.score }));

/** Todo valor vai como parâmetro ($1, $2…), nunca dentro do texto do SQL. O usuário vem da sessão. */
export function dbPorts(user: UserId, lang: Lang): Ports {
  return {
    minVector: Number(process.env.MIN_SIMILARITY ?? 0.47),
    async keyword(q, k) { return hits((await pool.query('SELECT * FROM api.search_words($1, $2, $3, $4)', [user, lang, q, k])).rows); },
    async vector(q, k) {
      const [v] = await embedAll([q]);
      return hits((await pool.query('SELECT * FROM api.search_meaning($1, $2, $3::vector, $4)', [user, lang, JSON.stringify(v), k])).rows);
    },
    async call(c: FnCall): Promise<Facts | null> {
      if (c.fn === 'order_status') {
        const r = (await pool.query('SELECT * FROM api.order_status($1, $2)', [user, c.arg])).rows[0];
        return r ? { fn: c.fn, row: { number: r.number, status: r.status, placedOn: r.placed_on, dueOn: r.due_on } } : null;
      }
      if (c.fn === 'product_stock') {
        const r = (await pool.query('SELECT * FROM api.product_stock($1, $2, $3)', [user, c.arg, lang])).rows[0];
        return r ? { fn: c.fn, row: r } : null;
      }
      const r = (await pool.query('SELECT * FROM api.vacation_balance($1)', [user])).rows[0];
      return r ? { fn: c.fn, row: r } : null;
    },
    compose,
  };
}
