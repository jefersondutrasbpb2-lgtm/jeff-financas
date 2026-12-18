// Exportação dos dados em CSV (abre no Excel/Google Planilhas). Funções puras + download no navegador.
import type { DbCreditCard } from './creditCards';
import type { DbCategory, DbHolding, DbSavingsPot, DbTransaction } from './queries';

const TYPE_PT = { expense: 'Despesa', income: 'Receita', investment: 'Investimento' } as const;

function cell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const num = (n: number) => String(Number(n).toFixed(2)).replace('.', ',');

export function buildTransactionsCsv(
  transactions: DbTransaction[],
  categories: DbCategory[],
  cards: DbCreditCard[]
): string {
  const catName = new Map(categories.map((c) => [c.id, c.label]));
  const cardName = new Map(cards.map((c) => [c.id, c.name]));
  const head = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Cartão', 'Parcela', 'Valor'];
  const rows = [...transactions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [
      t.date,
      TYPE_PT[t.type],
      t.title,
      t.category_id ? catName.get(t.category_id) ?? '' : '',
      t.card_id ? cardName.get(t.card_id) ?? '' : '',
      t.installment_number && t.installment_total ? `${t.installment_number}/${t.installment_total}` : '',
      num(t.amount),
    ]);
  return [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}

export function buildPatrimonyCsv(holdings: DbHolding[], pots: DbSavingsPot[]): string {
  const head = ['Tipo', 'Nome', 'Quantidade', 'Preço médio', 'Preço atual', 'Valor atual'];
  const rows = [
    ...holdings.map((h) => ['Investimento', `${h.ticker} ${h.name}`, h.quantity, num(h.avg_price), num(h.current_price), num(h.quantity * h.current_price)]),
    ...pots.map((p) => ['Reserva', p.name, '', '', '', num(p.amount)]),
  ];
  return [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}
