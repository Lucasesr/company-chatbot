// Respostas montadas por código. Quando um modelo pronto resolve, a IA não é chamada.
import { TODAY } from './data.ts';
import type { Facts, FnName, Lang, Loc, Passage, Role } from './types.ts';

const date = (iso: string, l: Lang): string => new Intl.DateTimeFormat({ pt: 'pt-BR', en: 'en-GB', es: 'es-ES' }[l], { timeZone: 'UTC', dateStyle: 'short' }).format(new Date(`${iso}T00:00:00Z`));
const status = {
  processing: { pt: 'em separação', en: 'being prepared', es: 'en preparación' },
  shipped: { pt: 'a caminho', en: 'on its way', es: 'en camino' },
  delivered: { pt: 'entregue', en: 'delivered', es: 'entregado' },
} satisfies Record<string, Loc>;

export function factText(f: Facts, l: Lang): string {
  if (f.fn === 'order_status') {
    const { number, status: s, dueOn } = f.row;
    const late = s !== 'delivered' && dueOn < TODAY;
    const st = status[s][l], d = date(dueOn, l);
    return {
      pt: `O pedido ${number} está ${st}. Previsão de entrega: ${d}${late ? ', já vencida' : ''}.`,
      en: `Order ${number} is ${st}. Expected delivery: ${d}${late ? ', now overdue' : ''}.`,
      es: `El pedido ${number} está ${st}. Entrega prevista: ${d}${late ? ', ya vencida' : ''}.`,
    }[l];
  }
  if (f.fn === 'product_stock') {
    const { sku, name, units } = f.row;
    return units
      ? { pt: `${name} (${sku}): ${units} unidades em estoque.`, en: `${name} (${sku}): ${units} units in stock.`, es: `${name} (${sku}): ${units} unidades en stock.` }[l]
      : { pt: `${name} (${sku}): sem estoque no momento.`, en: `${name} (${sku}): out of stock right now.`, es: `${name} (${sku}): sin stock en este momento.` }[l];
  }
  const n = f.row.days;
  return { pt: `Você tem ${n} dias de férias disponíveis.`, en: `You have ${n} days of holiday available.`, es: `Tiene ${n} días de vacaciones disponibles.` }[l];
}

export const fixed = {
  blocked: { pt: 'Não posso mudar as minhas regras nem mostrar a minha configuração. Posso ajudar com outra pergunta sobre a empresa.', en: "I can't change my rules or show my configuration. I can help with another question about the company.", es: 'No puedo cambiar mis reglas ni mostrar mi configuración. Puedo ayudar con otra pregunta sobre la empresa.' },
  too_long: { pt: 'A pergunta passou de 400 caracteres. Tente resumir.', en: 'The question is over 400 characters. Try a shorter one.', es: 'La pregunta supera los 400 caracteres. Intente resumirla.' },
  unknown: { pt: 'Não encontrei essa informação nos documentos que você pode consultar. Prefiro não adivinhar.', en: "I couldn't find that in the documents you can access. I'd rather not guess.", es: 'No encontré esa información en los documentos que puede consultar. Prefiero no adivinar.' },
  denied: { pt: 'O seu perfil não tem acesso a essa consulta.', en: 'Your profile does not have access to that lookup.', es: 'Su perfil no tiene acceso a esa consulta.' },
  not_found: { pt: 'Não encontrei esse registro para o seu usuário.', en: "I couldn't find that record for your user.", es: 'No encontré ese registro para su usuario.' },
} satisfies Record<string, Loc>;

/** Reserva sem IA: cita o trecho mais relevante, sem interpretar. */
export const quote = (p: Passage, facts: string | null, l: Lang): string =>
  `${facts ? `${facts} ` : ''}${{ pt: 'Segundo', en: 'According to', es: 'Según' }[l]} “${p.title}”: ${p.text}`;

/** Personas: definem o tom. O que cada uma pode consultar está em data.ts e no banco, não aqui. */
export const persona: Record<Role, Loc> = {
  customer: { pt: 'Atendente cordial. Trata o cliente por você e explica sem jargão.', en: 'Friendly customer service agent. Explains without jargon.', es: 'Agente de atención cordial. Trata al cliente de usted y explica sin jerga.' },
  sales: { pt: 'Assistente de vendas. Vai direto ao número e à condição.', en: 'Sales assistant. Goes straight to the figure and the condition.', es: 'Asistente de ventas. Va directo al número y a la condición.' },
  employee: { pt: 'Assistente interno. Explica a regra e o que fazer em seguida.', en: 'Internal assistant. Explains the rule and what to do next.', es: 'Asistente interno. Explica la regla y qué hacer después.' },
};
export const allowedFns: Record<Role, FnName[]> = {
  customer: ['order_status'],
  sales: ['order_status', 'product_stock', 'vacation_balance'],
  employee: ['vacation_balance'],
};
