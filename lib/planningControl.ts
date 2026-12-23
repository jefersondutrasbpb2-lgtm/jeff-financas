import { getMonthTransactions } from './finance';
import { addMonths } from './planning';
import type { DbCategory, DbTransaction } from './queries';

export type RowKind = 'item' | 'group' | 'total';

export interface ControlRow {
  id: string;
  kind: RowKind;
  label: string;
  color?: string;
  /** Valor planejado do mês visto (limite da categoria). null = não se aplica. */
  planned: number | null;
  /** Realizado nos 3 meses anteriores + mês visto (4 valores). */
  months: number[];
  /** Só em linhas 'item' de categorias editáveis. */
  categoryId?: string;
}

export interface ControlSection {
  id: 'income' | 'expense' | 'savings' | 'business' | 'cards';
  title: string;
  rows: ControlRow[];
}

export interface ControlTable {
  monthKeys: string[]; // 3 anteriores + visto
  sections: ControlSection[];
  /** Saldo mensal = receitas − despesas pessoais − reservas, por mês. */
  balance: { planned: number | null; months: number[] };
}

export interface RowStats {
  min: number;
  avg: number;
  max: number;
}

/** Mín/média/máx sobre os 3 meses anteriores ao visto (zeros contam). */
export function rowStats(months: number[]): RowStats | null {
  const prev = months.slice(0, 3);
  if (prev.every((v) => v === 0)) return null;
  return { min: Math.min(...prev), avg: prev.reduce((a, b) => a + b, 0) / prev.length, max: Math.max(...prev) };
}

const sumArrays = (rows: { months: number[] }[], n: number) =>
  Array.from({ length: n }, (_, i) => rows.reduce((s, r) => s + r.months[i], 0));

export function buildControlTable(input: {
  transactions: DbTransaction[];
  categories: DbCategory[];
  excludeIds: Set<string>;
  viewedKey: string;
  plannedIncome?: number | null;
}): ControlTable {
  const { transactions, categories, excludeIds, viewedKey } = input;
  const monthKeys = [-3, -2, -1, 0].map((d) => addMonths(viewedKey, d));
  const byMonth = monthKeys.map((k) =>
    getMonthTransactions(transactions, k).filter((t) => !excludeIds.has(t.id))
  );

  const catMonths = (type: DbTransaction['type'], id: string | null) =>
    byMonth.map((tx) =>
      tx.filter((t) => t.type === type && (t.category_id ?? null) === id).reduce((s, t) => s + Number(t.amount), 0)
    );

  const allIds = new Set(categories.map((c) => c.id));

  const itemRows = (cats: DbCategory[], type: DbTransaction['type'], withOrphan = true): ControlRow[] => {
    const rows: ControlRow[] = cats.map((c) => ({
      id: c.id,
      kind: 'item',
      label: c.label,
      color: c.color,
      planned: Number(c.monthly_limit) > 0 ? Number(c.monthly_limit) : null,
      months: catMonths(type, c.id),
      categoryId: c.id,
    }));
    // Lançamentos sem categoria (ou de categoria apagada) não podem sumir da conta.
    const orphan = byMonth.map((tx) =>
      tx
        .filter((t) => t.type === type && !(t.category_id && allIds.has(t.category_id)))
        .reduce((s, t) => s + Number(t.amount), 0)
    );
    if (withOrphan && orphan.some((v) => v > 0)) {
      rows.push({ id: `${type}-none`, kind: 'item', label: 'Sem categoria', planned: null, months: orphan });
    }
    return rows;
  };

  const totalRow = (id: string, label: string, rows: ControlRow[]): ControlRow => ({
    id,
    kind: 'total',
    label,
    planned: rows.some((r) => r.planned !== null) ? rows.reduce((s, r) => s + (r.planned ?? 0), 0) : null,
    months: sumArrays(rows, 4),
  });

  // Receitas
  const incomeItems = itemRows(categories.filter((c) => c.type === 'income'), 'income');
  const incomeTotal = totalRow('income-total', 'Total de receitas', incomeItems);
  if (input.plannedIncome) incomeTotal.planned = input.plannedIncome;

  // Despesas pessoais, agrupadas
  const personal = categories.filter((c) => c.type === 'expense' && !c.is_business);
  const groups = new Map<string, DbCategory[]>();
  for (const c of personal) {
    const g = c.group_label ?? c.label;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(c);
  }
  const expenseRows: ControlRow[] = [];
  const itemsForTotal: ControlRow[] = [];
  for (const [g, cats] of groups) {
    const items = itemRows(cats, 'expense', false);
    const gTotal = totalRow(`group-${g}`, g, items);
    expenseRows.push({ ...gTotal, kind: 'group' }, ...items);
    itemsForTotal.push(...items);
  }
  const orphanExpense = itemRows([], 'expense'); // só a linha 'Sem categoria', se houver
  expenseRows.push(...orphanExpense);
  itemsForTotal.push(...orphanExpense);
  const expenseTotal = totalRow('expense-total', 'Total de despesas', itemsForTotal);

  // Reservas / investimentos
  const savingsItems = itemRows(categories.filter((c) => c.type === 'investment'), 'investment');
  const savingsTotal = totalRow('savings-total', 'Total de reservas', savingsItems);

  // Trabalho e negócios (fora do saldo pessoal)
  const business = categories.filter((c) => c.type === 'expense' && c.is_business);
  const businessItems = itemRows(business, 'expense', false);
  const businessTotal = totalRow('business-total', 'Total trabalho e negócios', businessItems);

  const sections: ControlSection[] = [
    { id: 'income', title: 'Receitas', rows: [...incomeItems, incomeTotal] },
    { id: 'expense', title: 'Despesas', rows: [...expenseRows, expenseTotal] },
  ];
  if (savingsItems.length) sections.push({ id: 'savings', title: 'Reservas', rows: [...savingsItems, savingsTotal] });
  if (businessItems.length) sections.push({ id: 'business', title: 'Negócios', rows: [...businessItems, businessTotal] });

  const balanceMonths = incomeTotal.months.map(
    (v, i) => v - expenseTotal.months[i] - (savingsItems.length ? savingsTotal.months[i] : 0)
  );
  const plannedBalance =
    incomeTotal.planned !== null && expenseTotal.planned !== null
      ? incomeTotal.planned - expenseTotal.planned - (savingsItems.length ? savingsTotal.planned ?? 0 : 0)
      : null;

  return { monthKeys, sections, balance: { planned: plannedBalance, months: balanceMonths } };
}
