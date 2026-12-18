import type { DbCategory, DbTransaction } from './queries';
import { getMonthTransactions, sumByType } from './finance';

const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export interface MonthPoint {
  key: string; // YYYY-MM
  label: string;
  income: number;
  expense: number;
}

/** Soma das despesas (dinheiro + cartão), sem os lançamentos de pagamento de fatura (já contados nas compras). */
export function sumAllExpenses(transactions: DbTransaction[], excludeIds: Set<string>): number {
  return transactions
    .filter((t) => t.type === 'expense' && !excludeIds.has(t.id))
    .reduce((sum, t) => sum + Number(t.amount), 0);
}

export function buildYearSeries(transactions: DbTransaction[], year: number, excludeIds: Set<string>): MonthPoint[] {
  return MONTH_SHORT.map((label, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    const monthTx = getMonthTransactions(transactions, key);
    return { key, label, income: sumByType(monthTx, 'income'), expense: sumAllExpenses(monthTx, excludeIds) };
  });
}

export interface CategoryProgress {
  id: string;
  label: string;
  color: string;
  spent: number;
  limit: number;
  pct: number;
}

/** Realizado vs planejado das categorias pessoais de despesa. */
export function buildBudgetProgress(
  monthTx: DbTransaction[],
  categories: DbCategory[],
  excludeIds: Set<string>
): CategoryProgress[] {
  return categories
    .filter((c) => c.type === 'expense' && !c.is_business)
    .map((c) => {
      const spent = monthTx
        .filter((t) => t.type === 'expense' && t.category_id === c.id && !excludeIds.has(t.id))
        .reduce((s, t) => s + Number(t.amount), 0);
      const limit = Number(c.monthly_limit) || 0;
      return { id: c.id, label: c.label, color: c.color, spent, limit, pct: limit > 0 ? (spent / limit) * 100 : 0 };
    })
    .filter((c) => c.limit > 0 || c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
}

/** Cor pelo nível de uso: verde, âmbar, vermelho. */
export function usageColor(pct: number, colors: { teal: string; amber: string; red: string }): string {
  return pct >= 90 ? colors.red : pct >= 70 ? colors.amber : colors.teal;
}
