// Regras de lançamentos recorrentes (puro, sem Supabase — testável).
function addMonths(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export interface RecurringItem {
  id: string;
  user_id: string;
  title: string;
  amount: number;
  type: 'expense' | 'income' | 'investment';
  category_id: string | null;
  card_id: string | null;
  day_of_month: number;
  start_month: string; // YYYY-MM
  end_month: string | null;
  active: boolean;
  last_posted_month: string | null;
}

export function daysInMonthKey(key: string): number {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Data de vencimento no mês (dia 31 em fevereiro vira o último dia do mês). */
export function dueDateInMonth(item: Pick<RecurringItem, 'day_of_month'>, key: string): string {
  const day = Math.min(item.day_of_month, daysInMonthKey(key));
  return `${key}-${String(day).padStart(2, '0')}`;
}

export function appliesToMonth(item: RecurringItem, key: string): boolean {
  if (!item.active) return false;
  if (key < item.start_month) return false;
  if (item.end_month && key > item.end_month) return false;
  return true;
}

/**
 * Meses que ainda precisam ser lançados automaticamente até hoje (inclusive o mês atual,
 * se o dia de vencimento já chegou). Recupera até 12 meses de atraso.
 */
export function monthsToPost(item: RecurringItem, todayIso: string): string[] {
  const currentKey = todayIso.slice(0, 7);
  const out: string[] = [];
  const first = item.last_posted_month ? addMonths(item.last_posted_month, 1) : item.start_month;
  const from = first < addMonths(currentKey, -11) ? addMonths(currentKey, -11) : first;
  for (let k = from; k <= currentKey; k = addMonths(k, 1)) {
    if (!appliesToMonth(item, k)) continue;
    if (dueDateInMonth(item, k) <= todayIso) out.push(k);
  }
  return out;
}

/** Recorrentes de um mês que ainda não foram lançados (para previsão/avisos). */
export function pendingForMonth(items: RecurringItem[], key: string, todayIso: string): RecurringItem[] {
  return items.filter((i) => {
    if (!appliesToMonth(i, key)) return false;
    if (i.last_posted_month && i.last_posted_month >= key) return false;
    // No mês atual, o que já venceu será lançado automaticamente pelo app.
    return key > todayIso.slice(0, 7) || dueDateInMonth(i, key) > todayIso;
  });
}

export interface UpcomingDue {
  item: RecurringItem;
  date: string;
  daysAway: number;
}

export function upcomingDue(items: RecurringItem[], todayIso: string, withinDays = 7): UpcomingDue[] {
  const today = new Date(`${todayIso}T00:00:00`);
  const out: UpcomingDue[] = [];
  for (const item of items) {
    if (item.type === 'income') continue;
    for (const key of [todayIso.slice(0, 7), addMonths(todayIso.slice(0, 7), 1)]) {
      if (!appliesToMonth(item, key)) continue;
      if (item.last_posted_month && item.last_posted_month >= key) continue;
      const date = dueDateInMonth(item, key);
      if (date <= todayIso) continue;
      const daysAway = Math.round((new Date(`${date}T00:00:00`).getTime() - today.getTime()) / 86400000);
      if (daysAway <= withinDays) out.push({ item, date, daysAway });
      break;
    }
  }
  return out.sort((a, b) => a.daysAway - b.daysAway);
}
