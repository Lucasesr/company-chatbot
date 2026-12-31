// O caminho de uma pergunta. Código resolve o que dá para resolver com regra; a IA só entra para interpretar.
import { checkDraft, looksLikeInjection, looksLikeSql, MAX_QUESTION } from './guard.ts';
import { allowedFns, factText, fixed, quote } from './replies.ts';
import { codes, plain, strip } from './text.ts';
import type { Facts, FnCall, Hit, Lang, Passage, Ports, Reply, Role, Step } from './types.ts';

const TOP = 3;
const K = 60; // constante usual do Reciprocal Rank Fusion

/** Junta as duas listas pela posição. Não compara notas, que têm escalas diferentes. */
export function fuse(lists: Hit[][], k = TOP): Hit[] {
  const all = new Map<string, Hit>();
  for (const list of lists) list.forEach((h, i) => {
    const seen = all.get(h.id);
    all.set(h.id, { ...h, score: (seen?.score ?? 0) + 1 / (K + i + 1) });
  });
  return [...all.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, k);
}

const REASON = /\b(por que|porque|posso|devo|troc\w+|devolv\w+|cancel\w+|atras\w+|o que faco|why|can i|should|return|refund|late|overdue|what do i|puedo|debo|cambi\w+|retras\w+|que hago)\b/;

/** Reconhece pedidos de dados por formato. Só o código validado segue adiante; o resto da frase é descartado. */
export function route(question: string): { call: FnCall | null; docs: boolean } {
  const q = plain(question);
  const order = /\bped[- ]?(\d{4})\b/.exec(q);
  if (order) return { call: { fn: 'order_status', arg: `PED-${order[1]}` }, docs: REASON.test(q) };
  const sku = codes(question)[0];
  if (sku && /estoque|stock|dispon|avail|unidad|units/.test(q)) return { call: { fn: 'product_stock', arg: sku.toUpperCase() }, docs: false };
  if (/ferias|vacac|vacation|holiday/.test(q) && /saldo|balance|quant|how many|cuant|tenho|me quedan|do i have/.test(q) && !/pedir|request|divid|split|regra|rule|regla/.test(q)) return { call: { fn: 'vacation_balance', arg: null }, docs: false };
  return { call: null, docs: true };
}

export async function ask(question: string, who: { role: Role; lang: Lang }, ports: Ports, now: () => number = () => performance.now()): Promise<Reply> {
  const { role, lang } = who;
  const steps: Step[] = [];
  let aiCalls = 0;
  const step = async <T>(id: Step['id'], by: Step['by'], run: () => Promise<{ value: T } & Pick<Step, 'outcome' | 'call' | 'hits'>>): Promise<T> => {
    const t = now();
    const { value, ...rest } = await run();
    steps.push({ id, by, ...rest, ms: Math.round(now() - t) });
    return value;
  };
  const end = (outcome: Reply['outcome'], answer: string, sources: Passage[] = []): Reply => ({ outcome, answer, sources: sources.map(({ id, title, text }) => ({ id, title, text })), steps, aiCalls });

  const q = strip(question).trim(); // a IA recebe só o que o filtro viu
  const input = await step('input', 'code', async () => {
    const value = !q || q.length > MAX_QUESTION ? 'too_long' : looksLikeInjection(q) ? 'injection' : looksLikeSql(q) ? 'sql' : 'ok';
    return { value, outcome: value };
  });
  if (input === 'too_long') return end('blocked', fixed.too_long[lang]);
  if (input === 'injection') return end('blocked', fixed.blocked[lang]);

  const plan = await step('route', 'code', async () => { const r = route(q); return { value: r, outcome: r.call ? (r.docs ? 'both' : 'function') : 'docs' }; });

  let facts: string | null = null;
  if (plan.call) {
    const c = plan.call;
    const shown = `${c.fn}(${c.arg ? `'${c.arg}'` : ''})`;
    const got = await step<Facts | 'denied' | 'not_found'>('function', 'code', async () => {
      if (!allowedFns[role].includes(c.fn)) return { value: 'denied' as const, outcome: 'denied', call: shown };
      const row = await ports.call(c);
      return { value: row ?? ('not_found' as const), outcome: row ? 'ok' : 'not_found', call: shown };
    });
    if (got === 'denied' || got === 'not_found') return end(got, fixed[got][lang]);
    facts = factText(got, lang);
    if (!plan.docs) return end('answered', facts);
  }

  const brief = (hits: Hit[]) => hits.map(({ id, title }) => ({ id, title }));
  const [byWord, byMeaning] = await Promise.all([
    step('keyword', 'code', async () => { const h = await ports.keyword(q, 5); return { value: h, outcome: h.length ? 'ok' : 'empty', hits: brief(h.slice(0, TOP)) }; }),
    step('vector', 'embedding', async () => { const h = (await ports.vector(q, 5)).filter((x) => x.score >= ports.minVector); return { value: h, outcome: h.length ? 'ok' : 'empty', hits: brief(h.slice(0, TOP)) }; }),
  ]);
  steps.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const passages = await step('fusion', 'code', async () => {
    // Palavra solta não prova que o documento responde: exige semelhança de sentido ou um código exato.
    const asked = codes(q);
    const exact = byWord.some((h) => asked.some((c) => plain(h.text).includes(c)));
    const h = byMeaning.length || exact ? fuse([byWord, byMeaning]) : [];
    return { value: h, outcome: h.length ? 'ok' : 'empty', hits: brief(h) };
  });
  const top = passages[0];
  if (!top) return facts ? end('answered', facts) : end('unknown', fixed.unknown[lang]);

  const draft = await step('ai', 'ai', async () => {
    aiCalls++;
    try {
      const d = await ports.compose({ lang, role, question: q, passages, facts });
      return { value: d, outcome: d.answered ? 'ok' : 'unanswered' };
    } catch { return { value: null, outcome: 'failed' }; }
  });
  if (draft && !draft.answered) return facts ? end('answered', facts) : end('unknown', fixed.unknown[lang]);

  const problem = await step('output', 'code', async () => {
    const value = draft ? checkDraft(draft, passages, facts) : ('no_ai' as const);
    return { value, outcome: value ?? 'ok' };
  });
  // Resposta reprovada não vai para a tela: sai a citação literal do trecho.
  if (problem || !draft) return end('answered', quote(top, facts, lang), [top]);
  return end('answered', draft.answer.trim(), passages.filter((p) => draft.sources.includes(p.id)));
}
const order: Step['id'][] = ['input', 'route', 'function', 'keyword', 'vector', 'fusion', 'ai', 'output'];
