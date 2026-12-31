// Portas da versão pública: tudo em memória, no navegador. Os vetores são reais, mas simplificados
// (conceitos + trigramas), e a "IA" só reescreve o trecho encontrado. Nenhuma chamada de rede.
import { allPassages, canRead, orders, products, users } from './data.ts';
import { cleanDoc } from './guard.ts';
import { terms, words } from './text.ts';
import type { Facts, FnCall, Hit, Lang, Ports, UserId } from './types.ts';

// Um eixo por conceito, com radicais em português, inglês e espanhol.
const CONCEPTS = [
  'troc devol retur exchan cambi arrepen', 'defei quebr danif estrag broke broken damag fault defect rot roto dana', 'entreg cheg prazo deliver arriv lleg plazo entrega demor',
  'frete envio shipp grati free', 'pag paga pix cartao bolet pay card tarjet bank', 'descon disco descu', 'atras late venci overdue retras cancel',
  'feria vacac vacat holid folga', 'viage trip trave viaje hotel comida meal refei aliment', 'caixa box boxes caja cajas suport holds pesa peso kg weigh med tamanh size',
  'aument reajus incre price preco precio papel paper', 'aprov autor approv aprueb limit alcad', 'reemb refun reimb',
].map((l) => l.split(' '));
const HASH = 96;

export function embed(text: string): number[] {
  const v = new Array<number>(CONCEPTS.length + HASH).fill(0);
  for (const w of words(text)) CONCEPTS.forEach((c, i) => { if (c.some((s) => (s.length < 4 ? w === s || w.startsWith(s) && w.length <= s.length + 3 : w.startsWith(s)))) v[i] = Math.min(2, (v[i] ?? 0) + 1); });
  for (const w of terms(text)) for (let i = 0; i + 3 <= w.length; i++) {
    let h = 7; for (const c of w.slice(i, i + 3)) h = (h * 31 + c.charCodeAt(0)) % HASH;
    v[CONCEPTS.length + h]! += 0.12;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
const dot = (a: number[], b: number[]): number => a.reduce((s, x, i) => s + x * b[i]!, 0);

type Row = Hit & { access: string; terms: string[]; vec: number[] };
const index = new Map<Lang, Row[]>();
const rows = (lang: Lang): Row[] => {
  let r = index.get(lang);
  if (!r) index.set(lang, r = allPassages(lang).map(cleanDoc).filter((p) => p.text).map((p) => ({ ...p, score: 0, terms: terms(`${p.title} ${p.text}`), vec: embed(`${p.title}. ${p.text}`) })));
  return r;
};
const top = (hits: Hit[], k: number): Hit[] => hits.filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, k);

export function memoryPorts(user: UserId, lang: Lang): Ports {
  const { role, vacationDays } = users[user];
  const mine = (): Row[] => rows(lang).filter((r) => (canRead[role] as string[]).includes(r.access));
  const hit = (r: Row, score: number): Hit => ({ id: r.id, title: r.title, text: r.text, score });
  return {
    minVector: 0.38,
    async keyword(q, k) { // BM25
      const all = mine(); const avg = all.reduce((s, r) => s + r.terms.length, 0) / all.length;
      const asked = [...new Set(terms(q))];
      return top(all.map((r) => hit(r, asked.reduce((s, t) => {
        const f = r.terms.filter((x) => x === t).length; if (!f) return s;
        const n = all.filter((x) => x.terms.includes(t)).length;
        return s + Math.log(1 + (all.length - n + 0.5) / (n + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * r.terms.length / avg));
      }, 0))), k);
    },
    async vector(q, k) { const v = embed(q); return top(mine().map((r) => hit(r, dot(v, r.vec))), k); },
    async call(c: FnCall): Promise<Facts | null> {
      if (c.fn === 'order_status') {
        const o = orders.find((x) => x.number === c.arg && (role === 'sales' || x.owner === user));
        return o ? { fn: c.fn, row: { number: o.number, status: o.status, placedOn: o.placedOn, dueOn: o.dueOn } } : null;
      }
      if (c.fn === 'product_stock') {
        const p = products.find((x) => x.sku === c.arg);
        return p ? { fn: c.fn, row: { sku: p.sku, name: p.name[lang], units: p.units } } : null;
      }
      return vacationDays === null ? null : { fn: c.fn, row: { days: vacationDays } };
    },
    async compose({ role: r, passages, facts }) {
      const p = passages[0]!;
      const open = { customer: { pt: 'Claro! ', en: 'Of course! ', es: '¡Claro! ' }, sales: { pt: '', en: '', es: '' }, employee: { pt: 'A regra é esta: ', en: 'The rule is: ', es: 'La regla es esta: ' } }[r][lang];
      return { answered: true, answer: `${open}${facts ? `${facts} ` : ''}${p.text}`, sources: [p.id] };
    },
  };
}
