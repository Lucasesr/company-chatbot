/** Tira caracteres invisíveis (largura zero, direção do texto, "tags" Unicode), usados para esconder comandos e números. */
export const strip = (s: string): string => s.replace(/\p{Cf}/gu, '');
/** Forma de comparação. O strip vem antes dos espaços porque, em JavaScript, U+FEFF conta como espaço. */
export const visible = (s: string): string => strip(s.normalize('NFKC')).replace(/\s+/g, ' ').replace(/\p{Cc}/gu, '');
/** Texto visível em minúsculas e sem acento. Quebra de linha vira espaço, para não partir uma expressão ao meio. */
export const plain = (s: string): string => visible(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

const STOP = new Set(('a o as os um uma de da do das dos e em no na nos nas por para com que qual quais como quando onde meu minha seu sua eu voce voces ' +
  'the an of in on to for with what which how when where my your i you is are do does it and at be can ' +
  'el la los las un una del y en con por cual cuales cuando donde mi su yo es son al lo se hay ser tem ter ha foi esta este isso').split(' '));

export const words = (s: string): string[] => plain(s).match(/[a-z]{2}-\d{3}|[a-z]+|\d+/g) ?? [];
/** Radical grosseiro: bastam 5 letras para juntar "troca", "trocar" e "trocas". */
export const terms = (s: string): string[] => words(s).filter((w) => !STOP.has(w) && w.length > 1).map((w) => (/\d/.test(w) ? w : w.slice(0, 5)));
export const codes = (s: string): string[] => plain(s).match(/\b[a-z]{2}-\d{3}\b/g) ?? [];
