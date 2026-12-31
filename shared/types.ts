export type Lang = 'pt' | 'en' | 'es';
export type Loc = Record<Lang, string>;
export type UserId = 'marina' | 'rafael' | 'sofia';
export type Role = 'customer' | 'sales' | 'employee';
export type Access = 'public' | 'sales' | 'internal' | 'restricted';
export type FnName = 'order_status' | 'product_stock' | 'vacation_balance';

export type Passage = { id: string; title: string; text: string };
export type Hit = Passage & { score: number };

export type OrderFact = { number: string; status: 'processing' | 'shipped' | 'delivered'; placedOn: string; dueOn: string };
export type StockFact = { sku: string; name: string; units: number };
export type VacationFact = { days: number };
export type Facts = { fn: 'order_status'; row: OrderFact } | { fn: 'product_stock'; row: StockFact } | { fn: 'vacation_balance'; row: VacationFact };

export type FnCall = { fn: 'order_status'; arg: string } | { fn: 'product_stock'; arg: string } | { fn: 'vacation_balance'; arg: null };

/** Quem fez a etapa: código comum, modelo de vetores (pequeno) ou modelo de linguagem (o caro). */
export type Step = {
  id: 'input' | 'route' | 'function' | 'keyword' | 'vector' | 'fusion' | 'ai' | 'output';
  by: 'code' | 'embedding' | 'ai';
  outcome: string;
  call?: string;
  hits?: { id: string; title: string }[];
  ms: number;
};

export type Reply = {
  outcome: 'answered' | 'unknown' | 'blocked' | 'denied' | 'not_found';
  answer: string;
  sources: Passage[];
  steps: Step[];
  aiCalls: number;
};

export type Draft = { answered: boolean; answer: string; sources: string[] };
export type ComposeInput = { lang: Lang; role: Role; question: string; passages: Passage[]; facts: string | null };

/** O motor só conhece estas portas. Servidor: Postgres e IA. Versão pública: memória e IA simulada. */
export type Ports = {
  keyword(q: string, k: number): Promise<Hit[]>;
  vector(q: string, k: number): Promise<Hit[]>;
  /** Abaixo desta semelhança, o trecho não conta como evidência. Depende do modelo de vetores. */
  minVector: number;
  call(c: FnCall): Promise<Facts | null>;
  compose(input: ComposeInput): Promise<Draft>;
};
