// Entradas previstas do mês (puro, sem Supabase — testável).
import { dueDateInMonth } from './recurring';

export interface IncomeItem {
  id: string;
  user_id: string;
  month_key: string; // YYYY-MM
  title: string;
  amount: number;
  day_of_month: number;
  /** Lançamento de receita criado ao marcar como recebido. */
  received_tx_id: string | null;
}

export interface IncomeSummary {
  total: number;
  pending: number;
  received: number;
}

export const isReceived = (i: IncomeItem) => !!i.received_tx_id;

export function incomeItemDate(i: Pick<IncomeItem, 'month_key' | 'day_of_month'>): string {
  return dueDateInMonth({ day_of_month: i.day_of_month }, i.month_key);
}

export function summarizeIncomeItems(items: IncomeItem[]): Record<string, IncomeSummary> {
  const out: Record<string, IncomeSummary> = {};
  for (const i of items) {
    const s = (out[i.month_key] ??= { total: 0, pending: 0, received: 0 });
    s.total += Number(i.amount);
    if (isReceived(i)) s.received += Number(i.amount);
    else s.pending += Number(i.amount);
  }
  return out;
}

/** Renda prevista por mês: a soma das entradas cadastradas vale mais que o total digitado à mão. */
export function mergePlannedIncomes(
  planned: Record<string, number>,
  summaries: Record<string, IncomeSummary>
): Record<string, number> {
  const out = { ...planned };
  for (const [k, s] of Object.entries(summaries)) if (s.total > 0) out[k] = s.total;
  return out;
}
