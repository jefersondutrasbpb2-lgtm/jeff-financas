import type { DbCreditCard } from './creditCards';
import { pendingForMonth, type RecurringItem } from './recurring';
import { getClosingBalance, getMonthTransactions, monthKey, sumByType } from './finance';
import type { DbCategory, DbTransaction } from './queries';

// ---- Datas (sempre strings locais 'YYYY-MM-DD', sem passar por UTC) ----

const pad = (n: number) => String(n).padStart(2, '0');

export function addMonths(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

function daysInMonth(key: string): number {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function dayOf(key: string, day: number): string {
  return `${key}-${pad(Math.min(Math.max(day, 1), daysInMonth(key)))}`;
}

function nextDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const n = new Date(y, m - 1, d + 1);
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

export function todayStr(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// ---- Faturas ----

export interface CardBill {
  card: DbCreditCard;
  openDate: string;
  closeDate: string;
  dueDate: string;
  /** Valor considerado: a fatura prevista informada (se houver) ou a soma dos lançamentos. */
  total: number;
  /** Soma dos lançamentos no cartão dentro do ciclo. */
  computed: number;
  /** Já pago por pagamentos parciais antes do vencimento. */
  partialPaid: number;
  /** O que falta pagar: total − pagamentos parciais (nunca negativo). */
  remaining: number;
  /** true quando `total` vem da fatura prevista informada pelo usuário. */
  estimated: boolean;
  paid: boolean;
  /** Ainda vai sair da conta: não paga e vencimento hoje ou depois. */
  pending: boolean;
  /** Fatura agendada numa data diferente do vencimento padrão do cartão. */
  custom?: boolean;
}

/**
 * Fatura de um cartão que VENCE no mês `dueKey`.
 * Se o dia de vencimento é maior que o de fechamento, a fatura fecha no mesmo
 * mês em que vence; senão, fecha no mês anterior.
 */
export function getBillDueInMonth(
  card: DbCreditCard,
  dueKey: string,
  transactions: DbTransaction[],
  today: string,
  paidKeys: Set<string> = new Set(),
  estimates: Record<string, number> = {},
  partials: Record<string, number> = {}
): CardBill {
  const closeKey = card.due_day > card.closing_day ? dueKey : addMonths(dueKey, -1);
  const closeDate = dayOf(closeKey, card.closing_day);
  const openDate = nextDay(dayOf(addMonths(closeKey, -1), card.closing_day));
  const dueDate = dayOf(dueKey, card.due_day);
  const computed = transactions
    .filter((t) => t.type === 'expense' && t.card_id === card.id && t.date >= openDate && t.date <= closeDate)
    .reduce((sum, t) => sum + Number(t.amount), 0);
  const estimate = estimates[`${card.id}|${dueDate}`];
  const estimated = estimate !== undefined && estimate > 0;
  const total = estimated ? estimate : computed;
  const partialPaid = partials[`${card.id}|${dueDate}`] ?? 0;
  const remaining = Math.max(Math.round((total - partialPaid) * 100) / 100, 0);
  const paid = paidKeys.has(`${card.id}|${dueDate}`) || (partialPaid > 0 && remaining <= 0);
  return { card, openDate, closeDate, dueDate, total, computed, partialPaid, remaining, estimated, paid, pending: !paid && dueDate >= today };
}

/** Fatura agendada em data própria (diferente do vencimento padrão do cartão). */
export function makeCustomBill(
  card: DbCreditCard, dueDate: string, amount: number, today: string, paidKeys: Set<string>, partials: Record<string, number> = {}
): CardBill {
  const partialPaid = partials[`${card.id}|${dueDate}`] ?? 0;
  const remaining = Math.max(Math.round((amount - partialPaid) * 100) / 100, 0);
  const paid = paidKeys.has(`${card.id}|${dueDate}`) || (partialPaid > 0 && remaining <= 0);
  return { card, openDate: dueDate, closeDate: dueDate, dueDate, total: amount, computed: 0, partialPaid, remaining, estimated: true, paid, pending: !paid && dueDate >= today, custom: true };
}

/**
 * Todas as faturas que vencem no mês `key`: a padrão de cada cartão (pelo ciclo)
 * mais as agendadas pelo usuário em outras datas do mês (várias por mês, de qualquer cartão).
 */
export function getBillsDueInMonth(
  cards: DbCreditCard[],
  key: string,
  transactions: DbTransaction[],
  today: string,
  paidKeys: Set<string> = new Set(),
  estimates: Record<string, number> = {},
  partials: Record<string, number> = {}
): CardBill[] {
  const bills = cards.map((c) => getBillDueInMonth(c, key, transactions, today, paidKeys, estimates, partials));
  const standard = new Set(bills.map((b) => `${b.card.id}|${b.dueDate}`));
  for (const [k, amount] of Object.entries(estimates)) {
    const [cardId, dueDate] = k.split('|');
    if (!(amount > 0) || dueDate.slice(0, 7) !== key || standard.has(k)) continue;
    const card = cards.find((c) => c.id === cardId);
    if (card) bills.push(makeCustomBill(card, dueDate, amount, today, paidKeys, partials));
  }
  return bills.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

// ---- Planejamento do mês ----

export interface PlanInput {
  transactions: DbTransaction[];
  categories: DbCategory[];
  cards: DbCreditCard[];
  openingBalances: Record<string, number>;
  /** Renda prevista por mês (opcional), 'YYYY-MM' -> valor. */
  plannedIncomes: Record<string, number>;
  /** Entradas previstas cadastradas (salários etc.), por mês: quando existem, valem mais que a renda prevista digitada. */
  incomeItems?: Record<string, { total: number; pending: number; received: number }>;
  /** Faturas já pagas, no formato 'cardId|YYYY-MM-DD' (data de vencimento). */
  paidBills?: Set<string>;
  /** Faturas previstas informadas, 'cardId|YYYY-MM-DD' (vencimento) -> valor. */
  billEstimates?: Record<string, number>;
  /** Pagamentos parciais já feitos, 'cardId|YYYY-MM-DD' -> soma. */
  billPartials?: Record<string, number>;
  /** Recorrentes cadastrados (opcional): o que ainda vai ser lançado no mês entra na previsão. */
  recurring?: RecurringItem[];
  now?: Date;
}

export interface MonthPlan {
  key: string;
  isCurrent: boolean;
  isPast: boolean;
  /** Dinheiro em conta no começo da projeção (hoje, no mês atual). */
  startBalance: number;
  expectedIncome: number;
  receivedIncome: number;
  toReceive: number;
  incomeIsEstimate: boolean;
  bills: CardBill[];
  billsPending: number;
  plannedSpendRemaining: number;
  plannedSavingsRemaining: number;
  /** Sobra livre = o que dá para gastar sem furar nada do planejado. */
  free: number;
  daysLeft: number;
  freePerDay: number;
}

function averageIncome(transactions: DbTransaction[], key: string): number {
  const values = [1, 2, 3]
    .map((i) => sumByType(getMonthTransactions(transactions, addMonths(key, -i)), 'income'))
    .filter((v) => v > 0);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function computeMonth(input: PlanInput, key: string, startBalance: number): MonthPlan {
  const now = input.now ?? new Date();
  const today = todayStr(now);
  const currentKey = monthKey(now);
  const isCurrent = key === currentKey;
  const isPast = key < currentKey;

  const monthTx = getMonthTransactions(input.transactions, key);
  const receivedIncome = sumByType(monthTx, 'income');

  const items = input.incomeItems?.[key];
  const hasItems = !!items && items.total > 0;
  const planned = input.plannedIncomes[key];
  const hasPlan = hasItems || (planned !== undefined && planned > 0);
  const fallback = receivedIncome > 0 && isCurrent ? receivedIncome : averageIncome(input.transactions, key);
  let expectedIncome: number;
  let toReceive: number;
  if (hasItems) {
    // Só o que ainda está pendente na lista de salários conta como "a receber".
    toReceive = isPast ? 0 : items!.pending;
    expectedIncome = isPast ? Math.max(items!.total, receivedIncome) : receivedIncome + toReceive;
  } else {
    expectedIncome = Math.max(hasPlan ? planned : fallback, receivedIncome);
    toReceive = isPast ? 0 : expectedIncome - receivedIncome;
  }

  const bills = getBillsDueInMonth(input.cards, key, input.transactions, today, input.paidBills, input.billEstimates, input.billPartials);
  const billsPending = isPast ? 0 : bills.filter((b) => b.pending).reduce((s, b) => s + b.remaining, 0);

  const pendingRecurring = isPast ? [] : pendingForMonth(input.recurring ?? [], key, today);

  const remaining = (type: 'expense' | 'investment', business: boolean) => {
    const cats = input.categories.filter((c) => c.type === type && !!c.is_business === business);
    const catIds = new Set(cats.map((c) => c.id));
    const fromBudget = cats
      .filter((c) => Number(c.monthly_limit) > 0)
      .reduce((sum, c) => {
        const spent = monthTx
          .filter((t) => t.type === type && t.category_id === c.id)
          .reduce((s, t) => s + Number(t.amount), 0);
        return sum + Math.max(Number(c.monthly_limit) - spent, 0);
      }, 0);
    // Recorrente ainda não lançado: se a categoria já tem verba sobrando, ela já está coberta;
    // só entra o que passar da verba (ou tudo, se a categoria não tem limite).
    let extra = 0;
    const byCat = new Map<string, number>();
    for (const r of pendingRecurring.filter((r) => r.type === type && !r.card_id)) {
      const k = r.category_id && catIds.has(r.category_id) ? r.category_id : '';
      if (!k && business) continue; // sem categoria conta como pessoal
      byCat.set(k, (byCat.get(k) ?? 0) + Number(r.amount));
    }
    for (const [catId, pending] of byCat) {
      const cat = cats.find((c) => c.id === catId);
      const left = cat && Number(cat.monthly_limit) > 0
        ? Math.max(Number(cat.monthly_limit) - monthTx.filter((t) => t.type === type && t.category_id === cat.id).reduce((s, t) => s + Number(t.amount), 0), 0)
        : 0;
      extra += Math.max(pending - left, 0);
    }
    return fromBudget + extra;
  };

  const plannedSpendRemaining = isPast ? 0 : remaining('expense', false);
  const plannedSavingsRemaining = isPast ? 0 : remaining('investment', false);

  const free = startBalance + toReceive - billsPending - plannedSpendRemaining - plannedSavingsRemaining;
  const daysLeft = isCurrent ? daysInMonth(key) - now.getDate() + 1 : isPast ? 0 : daysInMonth(key);

  return {
    key,
    isCurrent,
    isPast,
    startBalance,
    expectedIncome,
    receivedIncome,
    toReceive,
    incomeIsEstimate: !hasPlan,
    bills,
    billsPending,
    plannedSpendRemaining,
    plannedSavingsRemaining,
    free,
    daysLeft,
    freePerDay: daysLeft > 0 ? free / daysLeft : 0,
  };
}

/**
 * Projeta o mês `key`. Meses futuros partem da sobra projetada do mês anterior,
 * então parcelas e faturas futuras já aparecem encadeadas.
 */
export function buildMonthPlan(input: PlanInput, key: string): MonthPlan {
  const currentKey = monthKey(input.now ?? new Date());
  if (key <= currentKey) {
    return computeMonth(input, key, getClosingBalance(input.transactions, input.openingBalances, key));
  }
  let plan = computeMonth(
    input,
    currentKey,
    getClosingBalance(input.transactions, input.openingBalances, currentKey)
  );
  for (let k = addMonths(currentKey, 1); k <= key; k = addMonths(k, 1)) {
    plan = computeMonth(input, k, plan.free);
  }
  return plan;
}
