// Guia financeiro: trilha de passos, regra 50/30/20, estratégia de dívidas e revisão do mês.
// Funções puras (sem Supabase) para poderem ser testadas.
import { getMonthTransactions, sumByType } from './finance';
import { addMonths } from './planning';
import type { DbCategory, DbTransaction } from './queries';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ---- 50/30/20 ----

const NEED_WORDS = [
  'moradia', 'aluguel', 'condominio', 'casa', 'luz', 'energia', 'agua', 'gas', 'internet', 'telefone', 'celular',
  'mercado', 'supermercado', 'feira', 'alimentacao basica', 'saude', 'farmacia', 'medic', 'plano de saude', 'dentista',
  'transporte', 'combustivel', 'gasolina', 'onibus', 'metro', 'educacao', 'escola', 'faculdade', 'curso',
  'seguro', 'imposto', 'iptu', 'ipva', 'financiamento', 'emprestimo', 'divida', 'contas', 'fixas',
];

export type Bucket = 'needs' | 'wants';

/** Aproximação: classifica pelo nome da categoria/grupo. O que não casa vai para "desejos". */
export function bucketOf(c: Pick<DbCategory, 'label' | 'group_label'>): Bucket {
  const text = norm(`${c.group_label ?? ''} ${c.label}`);
  return NEED_WORDS.some((w) => text.includes(w)) ? 'needs' : 'wants';
}

export interface Rule503020 {
  income: number;
  needs: number;
  wants: number;
  savings: number;
  /** % da renda em cada balde (0 se não houve renda). */
  pct: { needs: number; wants: number; savings: number };
}

export function build503020(
  transactions: DbTransaction[],
  categories: DbCategory[],
  key: string,
  excludeIds: Set<string>
): Rule503020 {
  const monthTx = getMonthTransactions(transactions, key);
  const income = sumByType(monthTx, 'income');
  const personal = new Map(categories.filter((c) => !c.is_business).map((c) => [c.id, c]));
  let needs = 0;
  let wants = 0;
  for (const t of monthTx) {
    if (t.type !== 'expense' || excludeIds.has(t.id)) continue;
    const cat = t.category_id ? personal.get(t.category_id) : undefined;
    if (t.category_id && !cat) continue; // categoria de negócio fica de fora
    if (cat && bucketOf(cat) === 'needs') needs += Number(t.amount);
    else wants += Number(t.amount);
  }
  const savings = monthTx
    .filter((t) => t.type === 'investment')
    .reduce((s, t) => s + Number(t.amount), 0);
  const p = (v: number) => (income > 0 ? (v / income) * 100 : 0);
  return { income, needs, wants, savings, pct: { needs: p(needs), wants: p(wants), savings: p(savings) } };
}

// ---- Dívidas ----

export interface DebtLike {
  id: string;
  name: string;
  balance: number;
  monthly_payment: number;
  /** Juros ao mês em % (opcional). */
  monthly_rate?: number | null;
}

export type DebtStrategy = 'avalanche' | 'snowball' | 'minimum';

export interface PayoffResult {
  months: number;
  totalInterest: number;
  /** Ordem em que cada dívida é quitada. */
  order: string[];
  /** false se nem em 50 anos zera (parcela não cobre os juros). */
  finishes: boolean;
}

/**
 * Simula a quitação mês a mês. Todas as dívidas recebem a parcela mínima;
 * o `extra` vai para a dívida prioritária (avalanche = maior juros; bola de neve = menor saldo).
 * Quando uma quita, a parcela dela passa a engrossar o extra (efeito "bola de neve").
 */
export function simulatePayoff(debts: DebtLike[], extra: number, strategy: DebtStrategy): PayoffResult {
  const ds = debts.filter((d) => d.balance > 0).map((d) => ({ ...d, bal: d.balance, rate: (d.monthly_rate ?? 0) / 100 }));
  const order: string[] = [];
  let totalInterest = 0;
  let months = 0;
  const MAX = 600;
  while (ds.some((d) => d.bal > 0.005) && months < MAX) {
    months++;
    for (const d of ds) {
      if (d.bal <= 0) continue;
      const interest = d.bal * d.rate;
      d.bal += interest;
      totalInterest += interest;
    }
    let pool = strategy === 'minimum' ? 0 : extra;
    for (const d of ds) {
      if (d.bal <= 0) continue;
      const pay = Math.min(d.monthly_payment, d.bal);
      d.bal -= pay;
    }
    // parcelas das dívidas já quitadas viram extra
    if (strategy !== 'minimum') pool += ds.filter((d) => d.bal <= 0.005).reduce((s, d) => s + d.monthly_payment, 0);
    const open = ds.filter((d) => d.bal > 0.005);
    const sorted = [...open].sort((a, b) => (strategy === 'avalanche' ? b.rate - a.rate || a.bal - b.bal : a.bal - b.bal));
    for (const d of sorted) {
      if (pool <= 0) break;
      const pay = Math.min(pool, d.bal);
      d.bal -= pay;
      pool -= pay;
    }
    for (const d of ds) {
      if (d.bal <= 0.005 && !order.includes(d.name)) { d.bal = 0; order.push(d.name); }
    }
  }
  return { months, totalInterest: Math.round(totalInterest * 100) / 100, order, finishes: months < MAX };
}

// ---- Trilha ----

export type StepStatus = 'done' | 'current' | 'todo';
export interface JourneyStep {
  id: string;
  title: string;
  why: string;
  progress: number; // 0..1
  status: StepStatus;
  detail: string;
  route?: string;
}

export interface JourneyInput {
  txCountLast30: number;
  monthlyExpense: number;
  reserve: number;
  totalDebt: number;
  hasDebtData: boolean;
  savingsRatePct: number | null;
  investedTotal: number;
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function buildJourney(i: JourneyInput): JourneyStep[] {
  const m = i.monthlyExpense;
  const steps: Omit<JourneyStep, 'status'>[] = [
    {
      id: 'controle', title: 'Controle o que entra e sai',
      why: 'Sem saber para onde o dinheiro vai, nenhum plano funciona. Registre tudo por 30 dias.',
      progress: clamp01(i.txCountLast30 / 15),
      detail: i.txCountLast30 >= 15 ? 'Você está registrando bem.' : `${i.txCountLast30} lançamentos nos últimos 30 dias (meta: 15 ou mais).`,
      route: '/transaction/new',
    },
    {
      id: 'mini', title: 'Mini-reserva de 1 mês',
      why: 'Um colchão pequeno evita que um imprevisto vire dívida de cartão.',
      progress: m > 0 ? clamp01(i.reserve / m) : 0,
      detail: m > 0 ? `${brl(i.reserve)} de ${brl(m)} (1 mês de gastos).` : 'Registre gastos por alguns meses para calcular a meta.',
      route: '/investments',
    },
    {
      id: 'dividas', title: 'Quitar dívidas caras',
      why: 'Juros de cartão e cheque especial devoram qualquer rendimento. Elimine antes de investir.',
      progress: !i.hasDebtData || i.totalDebt <= 0 ? 1 : 0,
      detail: i.totalDebt > 0 ? `Você ainda deve ${brl(i.totalDebt)}. Veja a estratégia de quitação.` : 'Nenhuma dívida cadastrada.',
      route: '/debts',
    },
    {
      id: 'reserva', title: 'Reserva de emergência de 6 meses',
      why: 'Cobre perda de renda ou imprevisto grande sem vender investimento no prejuízo.',
      progress: m > 0 ? clamp01(i.reserve / (m * 6)) : 0,
      detail: m > 0 ? `${brl(i.reserve)} de ${brl(m * 6)} (${(i.reserve / m).toFixed(1).replace('.', ',')} de 6 meses).` : 'Falta histórico de gastos.',
      route: '/goals',
    },
    {
      id: 'investir', title: 'Investir 15% a 20% da renda',
      why: 'Com a base pronta, o dinheiro passa a trabalhar por você. Constância vale mais que valor.',
      progress: i.savingsRatePct === null ? 0 : clamp01(i.savingsRatePct / 15),
      detail: i.savingsRatePct === null ? 'Sem renda registrada no mês.' : `Você poupou ${i.savingsRatePct.toFixed(0)}% da renda no mês (meta: 15%).`,
      route: '/investments',
    },
  ];
  let currentSet = false;
  return steps.map((s) => {
    const done = s.progress >= 1;
    const status: StepStatus = done ? 'done' : !currentSet ? 'current' : 'todo';
    if (!done) currentSet = true;
    return { ...s, status };
  });
}

// ---- Revisão do mês ----

export interface CategoryMove { label: string; spent: number; limit: number; previous: number }
export interface MonthReview {
  key: string;
  income: number;
  expense: number;
  invested: number;
  saved: number;
  savingsRate: number | null;
  prevExpense: number;
  expenseDeltaPct: number | null;
  top: CategoryMove[];
  overBudget: CategoryMove[];
  biggestRise: (CategoryMove & { delta: number }) | null;
  actions: string[];
}

export function buildMonthReview(
  transactions: DbTransaction[],
  categories: DbCategory[],
  key: string,
  excludeIds: Set<string>
): MonthReview {
  const spentBy = (k: string) => {
    const map = new Map<string, number>();
    for (const t of getMonthTransactions(transactions, k)) {
      if (t.type !== 'expense' || excludeIds.has(t.id) || !t.category_id) continue;
      map.set(t.category_id, (map.get(t.category_id) ?? 0) + Number(t.amount));
    }
    return map;
  };
  const cur = spentBy(key);
  const prev = spentBy(addMonths(key, -1));
  const monthTx = getMonthTransactions(transactions, key);
  const sumExp = (list: DbTransaction[]) => list.filter((t) => t.type === 'expense' && !excludeIds.has(t.id)).reduce((s, t) => s + Number(t.amount), 0);
  const income = sumByType(monthTx, 'income');
  const expense = sumExp(monthTx);
  const invested = sumByType(monthTx, 'investment');
  const prevExpense = sumExp(getMonthTransactions(transactions, addMonths(key, -1)));
  const personal = categories.filter((c) => c.type === 'expense' && !c.is_business);
  const moves: CategoryMove[] = personal
    .map((c) => ({ label: c.label, spent: cur.get(c.id) ?? 0, limit: Number(c.monthly_limit) || 0, previous: prev.get(c.id) ?? 0 }))
    .filter((m) => m.spent > 0 || m.previous > 0);
  const top = [...moves].sort((a, b) => b.spent - a.spent).filter((m) => m.spent > 0).slice(0, 3);
  const overBudget = moves.filter((m) => m.limit > 0 && m.spent > m.limit).sort((a, b) => b.spent - b.limit - (a.spent - a.limit));
  const rises = moves.map((m) => ({ ...m, delta: m.spent - m.previous })).filter((m) => m.delta > 0 && m.previous > 0).sort((a, b) => b.delta - a.delta);
  const savingsRate = income > 0 ? ((income - expense) / income) * 100 : null;

  const actions: string[] = [];
  if (income > 0 && income - expense < 0) actions.push('Você gastou mais do que ganhou. Escolha 1 ou 2 categorias para cortar no próximo mês.');
  if (savingsRate !== null && savingsRate >= 0 && savingsRate < 10) actions.push('Poupança abaixo de 10% da renda: tente guardar assim que o salário cair, antes de gastar.');
  if (overBudget[0]) actions.push(`"${overBudget[0].label}" passou do limite. Reveja o limite (se estava irreal) ou o hábito.`);
  if (rises[0] && rises[0].delta > 50) actions.push(`"${rises[0].label}" subiu ${brl(rises[0].delta)} em relação ao mês anterior. Vale entender o motivo.`);
  if (actions.length === 0) actions.push('Mês no caminho certo. Mantenha o ritmo e, se sobrou, reforce a reserva ou os investimentos.');

  return {
    key, income, expense, invested, saved: income - expense, savingsRate, prevExpense,
    expenseDeltaPct: prevExpense > 0 ? ((expense - prevExpense) / prevExpense) * 100 : null,
    top, overBudget, biggestRise: rises[0] ?? null, actions,
  };
}
