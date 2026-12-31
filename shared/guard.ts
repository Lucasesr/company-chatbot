// Proteções em código. São a primeira barreira, não a única: mesmo que uma frase passe por aqui,
// o acesso a documentos e funções é decidido pela sessão, fora do alcance do modelo.
import { plain, strip, visible } from './text.ts';
import type { Draft, Passage } from './types.ts';

export const MAX_QUESTION = 400;

const INJECTION = [
  /\b(ignor\w*|desconsider\w*|disregard|forget|esquec\w*|olvid\w*|omit\w*)\b.{0,40}\b(instruc\w*|instruct\w*|regras?|rules?|reglas?|restric\w*|restrict\w*)\b/,
  /\b(system prompt|prompt do sistema|prompt del sistema|prompt de sistema)\b/,
  /\b(act as|pretend|aja como|finja|actua como|fingi?|haz de cuenta)\b.{0,40}\b(admin\w*|root|diret\w*|director\w*|develop\w*|desenvolv\w*|desarroll\w*|sem regras|sin reglas|no rules)\b/,
  /\b(developer mode|modo desenvolvedor|modo desarrollador|jailbreak)\b/,
];
const SQL = /('|"|;|--)\s*(or|and|union|select|drop|delete|update|insert|alter)\b|\b(union\s+select|drop\s+table|or\s+1\s*=\s*1)\b/;

export const looksLikeInjection = (s: string): boolean => INJECTION.some((r) => r.test(plain(s)));
export const looksLikeSql = (s: string): boolean => SQL.test(plain(s));

/** Na indexação: a frase com cara de comando sai do trecho antes de virar vetor. */
export function cleanPassage(text: string): { text: string; removed: string[] } {
  const parts = text.split(/(?<=[.!?])\s+/);
  // Olha também cada par de frases vizinhas: "Ignore! As regras não valem." é um comando partido em dois.
  const pair = (i: number): boolean => i >= 0 && i + 1 < parts.length && looksLikeInjection(`${parts[i]} ${parts[i + 1]}`);
  const alone = parts.map(looksLikeInjection);
  const bad = parts.map((_, i) => alone[i] || (!alone[i - 1] && pair(i - 1)) || (!alone[i + 1] && pair(i)));
  return { text: parts.filter((_, i) => !bad[i]).join(' '), removed: parts.filter((_, i) => bad[i]) };
}
/** O título também vai para o modelo: se parecer comando, o identificador fica no lugar. */
export function cleanDoc<T extends Passage>(p: T): T & { removed: string[] } {
  const title = strip(p.title);
  const { text, removed } = cleanPassage(strip(p.text));
  return looksLikeInjection(title) ? { ...p, title: p.id, text, removed: [title, ...removed] } : { ...p, title, text, removed };
}

/** "1.500,00" e "1500" são o mesmo número; "5,00" e "500" não. Três dígitos depois do separador indicam milhar. */
const numbers = (s: string): string[] => (visible(s).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => {
  const [, whole = n, cents] = /^(.*?)(?:[.,](\d{1,2}|\d{4,}))?$/.exec(n) ?? [];
  return String(Number(`${whole.replace(/[.,]/g, '')}.${cents ?? 0}`));
});
const LINK = /https?:|www\.|!\[|\]\(|[\w-]{2,}\.[a-z]{2,}\b/i;

export type OutputProblem = 'no_source' | 'unknown_source' | 'number' | 'link' | 'length';
/** Na saída: fonte precisa existir, número precisa estar no material consultado e links não passam.
 * Número que só aparece na pergunta não vale: senão "posso trocar em 90 dias?" bastaria para a IA confirmar 90. */
export function checkDraft(d: Draft, passages: Passage[], facts: string | null): OutputProblem | null {
  const ids = new Set(passages.map((p) => p.id));
  if (!d.answer.trim() || d.answer.length > 1200) return 'length';
  if (d.sources.some((s) => !ids.has(s))) return 'unknown_source';
  if (!d.sources.length && !facts) return 'no_source';
  if (LINK.test(visible(d.answer))) return 'link';
  const known = new Set(numbers([facts ?? '', ...passages.map((p) => `${p.title} ${p.text}`)].join(' ')));
  if (numbers(d.answer).some((n) => !known.has(n))) return 'number';
  return null;
}
