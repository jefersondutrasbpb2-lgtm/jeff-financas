// Indicadores e avisos de decisão (funções puras, testáveis).
import type { DbCreditCard } from './creditCards';
import { getMonthTransactions, sumByType } from './finance';
import { getBillsDueInMonth, addMonths } from './planning';
import type { DbCategory, DbTransaction } from './queries';
import { upcomingDue, type RecurringItem } from './recurring';
import { buildBudgetProgress, sumAllExpenses } from './dashboard';

export interface Health {
  income: number;
  expenses: number;
  /** % da renda que sobrou no mês (pode ser negativa). null se não houve renda. */
  savingsRate: number | null;
  /** Média mensal de gastos dos 3 meses anteriores (0 se não houver histórico). */
  avgMonthlyExpense: number;
  /** Quantos meses de gasto a reserva cobre. null se não dá para calcular. */
  reserveMonths: number | null;
}

export function buildHealth(
  transactions: DbTransaction[],
  selectedKey: string,
  billPaymentTxIds: Set<string>,
  reserveTotal: number
): Health {
  const monthTx = getMonthTransactions(transactions, selectedKey);
  const income = sumByType(monthTx, 'income');
  const expenses = sumAllExpenses(monthTx, billPaymentTxIds);
  const history = [1, 2, 3]
    .map((i) => sumAllExpenses(getMonthTransactions(transactions, addMonths(selectedKey, -i)), billPaymentTxIds))
    .filter((v) => v > 0);
  const avgMonthlyExpense = history.length ? history.reduce((a, b) => a + b, 0) / history.length : 0;
  return {
    income,
    expenses,
    savingsRate: income > 0 ? ((income - expenses) / income) * 100 : null,
    avgMonthlyExpense,
    reserveMonths: avgMonthlyExpense > 0 ? reserveTotal / avgMonthlyExpense : null,
  };
}

export type AlertLevel = 'danger' | 'warn' | 'info';
export interface InsightAlert {
  id: string;
  level: AlertLevel;
  title: string;
  text: string;
  route?: string;
}

export interface AlertInput {
  transactions: DbTransaction[];
  categories: DbCategory[];
  cards: DbCreditCard[];
  recurring: RecurringItem[];
  billPaymentTxIds: Set<string>;
  paidBills: Set<string>;
  billEstimates?: Record<string, number>;
  billPartials?: Record<string, number>;
  todayIso: string;
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function buildAlerts(input: AlertInput): InsightAlert[] {
  const out: InsightAlert[] = [];
  const key = input.todayIso.slice(0, 7);
  const monthTx = getMonthTransactions(input.transactions, key);

  // Faturas de cartão que vencem em até 7 dias (inclusive as agendadas em outras datas)
  for (const k of [key, addMonths(key, 1)]) {
    for (const bill of getBillsDueInMonth(input.cards, k, input.transactions, input.todayIso, input.paidBills, input.billEstimates, input.billPartials)) {
      if (!bill.pending || bill.remaining <= 0) continue;
      const days = Math.round((new Date(`${bill.dueDate}T00:00:00`).getTime() - new Date(`${input.todayIso}T00:00:00`).getTime()) / 86400000);
      if (days <= 7) {
        out.push({
          id: `bill-${bill.card.id}-${bill.dueDate}`,
          level: days <= 2 ? 'danger' : 'warn',
          title: `Fatura ${bill.card.name} vence ${days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`}`,
          text: `${brl(bill.remaining)}${bill.partialPaid > 0 ? ` (já pagou ${brl(bill.partialPaid)})` : ''} até ${dm(bill.dueDate)}. Pague pela aba Planejamento.`,
          route: '/planning',
        });
      }
    }
  }

  // Contas fixas (recorrentes) que vencem em até 7 dias
  for (const u of upcomingDue(input.recurring, input.todayIso, 7)) {
    out.push({
      id: `rec-${u.item.id}-${u.date}`,
      level: u.daysAway <= 2 ? 'warn' : 'info',
      title: `${u.item.title} vence ${u.daysAway === 1 ? 'amanhã' : `em ${u.daysAway} dias`}`,
      text: `${brl(u.item.amount)} no dia ${dm(u.date)} (lançado sozinho no vencimento).`,
      route: '/recurring',
    });
  }

  // Orçamento por categoria
  for (const c of buildBudgetProgress(monthTx, input.categories, input.billPaymentTxIds)) {
    if (c.limit <= 0) continue;
    if (c.pct >= 100) {
      out.push({
        id: `budget-${c.id}`,
        level: 'danger',
        title: `${c.label}: orçamento estourado`,
        text: `Gastou ${brl(c.spent)} de ${brl(c.limit)} (${Math.round(c.pct)}%).`,
        route: '/budget',
      });
    } else if (c.pct >= 80) {
      out.push({
        id: `budget-${c.id}`,
        level: 'warn',
        title: `${c.label}: ${Math.round(c.pct)}% do orçamento`,
        text: `Restam ${brl(c.limit - c.spent)} neste mês.`,
        route: '/budget',
      });
    }
  }

  const order: Record<AlertLevel, number> = { danger: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
