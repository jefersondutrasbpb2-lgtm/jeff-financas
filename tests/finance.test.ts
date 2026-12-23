import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCommitment, buildGoalProgress, parseDeadline } from '../lib/goalMath';
import { buildHealth, buildAlerts } from '../lib/insights';
import { buildMonthPlan, getBillDueInMonth, getBillsDueInMonth } from '../lib/planning';
import { appliesToMonth, dueDateInMonth, monthsToPost, pendingForMonth, upcomingDue, type RecurringItem } from '../lib/recurring';
import { buildTransactionsCsv } from '../lib/exportData';
import { getHoldingBreakdown } from '../lib/finance';
import { parseAmountInput } from '../lib/formatters';

const U = 'u';
const tx = (id: string, type: 'income' | 'expense' | 'investment', amount: number, date: string, category_id: string | null = null, card_id: string | null = null) =>
  ({ id, user_id: U, category_id, type, title: id, amount, date, created_at: `${date}T10:00:00Z`, card_id, installment_group_id: null, installment_number: null, installment_total: null });
const cat = (id: string, type: 'expense' | 'investment', limit: number) =>
  ({ id, user_id: U, type, group_label: null, is_business: false, label: id, icon: 'tag', color: '#000', monthly_limit: limit, sort_order: 0 }) as any;
const rec = (over: Partial<RecurringItem>): RecurringItem => ({
  id: 'r1', user_id: U, title: 'Aluguel', amount: 1000, type: 'expense', category_id: null, card_id: null,
  day_of_month: 5, start_month: '2026-01', end_month: null, active: true, last_posted_month: null, ...over,
});

test('parseAmountInput aceita formato brasileiro', () => {
  assert.equal(parseAmountInput('1.234,56'), 1234.56);
  assert.equal(parseAmountInput('50'), 50);
});

test('recorrente: dia 31 vira último dia do mês', () => {
  assert.equal(dueDateInMonth({ day_of_month: 31 }, '2026-02'), '2026-02-28');
  assert.equal(dueDateInMonth({ day_of_month: 5 }, '2026-02'), '2026-02-05');
});

test('recorrente: respeita início, fim e pausa', () => {
  assert.equal(appliesToMonth(rec({ start_month: '2026-03' }), '2026-02'), false);
  assert.equal(appliesToMonth(rec({ end_month: '2026-03' }), '2026-04'), false);
  assert.equal(appliesToMonth(rec({ active: false }), '2026-02'), false);
  assert.equal(appliesToMonth(rec({}), '2026-06'), true);
});

test('recorrente: lança só o que já venceu e recupera meses atrasados', () => {
  // hoje 18/12: dia 5 já passou
  assert.deepEqual(monthsToPost(rec({ start_month: '2026-12' }), '2026-12-18'), ['2026-12']);
  // dia 25 ainda não chegou
  assert.deepEqual(monthsToPost(rec({ start_month: '2026-12', day_of_month: 25 }), '2026-12-18'), []);
  // ficou 3 meses sem abrir
  assert.deepEqual(monthsToPost(rec({ last_posted_month: '2026-09' }), '2026-12-18'), ['2026-10', '2026-11', '2026-12']);
  // já lançado este mês
  assert.deepEqual(monthsToPost(rec({ last_posted_month: '2026-12' }), '2026-12-18'), []);
});

test('recorrente: pendente e próximos vencimentos', () => {
  const r = rec({ day_of_month: 25, last_posted_month: '2026-11' });
  assert.equal(pendingForMonth([r], '2026-12', '2026-12-18').length, 1);
  assert.equal(pendingForMonth([rec({ last_posted_month: '2026-12' })], '2026-12', '2026-12-18').length, 0);
  const up = upcomingDue([r], '2026-12-18', 7);
  assert.equal(up.length, 1);
  assert.equal(up[0].daysAway, 7);
  assert.equal(upcomingDue([r], '2026-12-10', 7).length, 0);
});

test('planejamento: saldo − fatura − verba restante = sobra', () => {
  const plan = buildMonthPlan({
    transactions: [tx('i', 'income', 5200, '2026-11-05'), tx('e', 'expense', 500, '2026-11-10', 'c1')],
    categories: [cat('c1', 'expense', 1000)],
    cards: [{ id: 'k', user_id: U, name: 'N', last_digits: null, credit_limit: null, closing_day: 20, due_day: 27, color: '#000', created_at: '' }],
    openingBalances: { '2026-11': 1000 },
    plannedIncomes: { '2026-11': 5200 },
    now: new Date(2026, 10, 15),
  }, '2026-11');
  // saldo 1000+5200−500 = 5700; verba restante 500; sem fatura → 5200
  assert.equal(Math.round(plan.free), 5200);
});

test('planejamento: recorrente pendente só pesa o que passa da verba', () => {
  const base = {
    transactions: [tx('i', 'income', 3000, '2026-11-05')],
    cards: [], openingBalances: { '2026-11': 0 }, plannedIncomes: { '2026-11': 3000 }, now: new Date(2026, 10, 15),
  };
  // categoria com verba 1000 e recorrente de 800 pendente: já coberto pela verba
  const covered = buildMonthPlan({ ...base, categories: [cat('c1', 'expense', 1000)], recurring: [rec({ category_id: 'c1', amount: 800, day_of_month: 25 })] }, '2026-11');
  assert.equal(Math.round(covered.free), 3000 - 1000);
  // categoria sem verba: o recorrente entra inteiro
  const none = buildMonthPlan({ ...base, categories: [cat('c1', 'expense', 0)], recurring: [rec({ category_id: 'c1', amount: 800, day_of_month: 25 })] }, '2026-11');
  assert.equal(Math.round(none.free), 3000 - 800);
});

test('saúde financeira: taxa de poupança e meses de reserva', () => {
  const t = [
    tx('a', 'income', 5000, '2026-12-05'), tx('b', 'expense', 4000, '2026-12-06'),
    tx('c', 'expense', 3000, '2026-11-06'), tx('d', 'expense', 3000, '2026-10-06'),
  ];
  const h = buildHealth(t, '2026-12', new Set(), 9000);
  assert.equal(Math.round(h.savingsRate ?? 0), 20);
  assert.equal(h.avgMonthlyExpense, 3000);
  assert.equal(h.reserveMonths, 3);
});

test('avisos: orçamento estourado e conta a vencer', () => {
  const alerts = buildAlerts({
    transactions: [tx('e', 'expense', 1200, '2026-12-03', 'c1')],
    categories: [cat('c1', 'expense', 1000)], cards: [],
    recurring: [rec({ day_of_month: 21, last_posted_month: '2026-11' })],
    billPaymentTxIds: new Set(), paidBills: new Set(), todayIso: '2026-12-18',
  });
  assert.ok(alerts.some((a) => a.level === 'danger' && a.title.includes('estourado')));
  assert.ok(alerts.some((a) => a.title.includes('Aluguel vence')));
});

test('metas: valor mensal necessário', () => {
  const goal = { id: 'g', user_id: U, name: 'Viagem', target_amount: 10000, initial_amount: 1500, deadline: '2027-07-01', color: '#0f0', created_at: '' };
  const p = buildGoalProgress(goal, [], new Date(2026, 11, 18));
  assert.ok(p.requiredThisMonth > 0);
  assert.equal(buildCommitment([p]).required, p.requiredThisMonth);
  assert.equal(parseDeadline('12/2027')?.slice(0, 7), '2027-12');
});

test('CSV: separador ; e aspas escapadas', () => {
  const csv = buildTransactionsCsv([tx('x', 'expense', 10.5, '2026-12-01')].map((t) => ({ ...t, title: 'Pão; "bom"' })), [], []);
  assert.ok(csv.includes('"Pão; ""bom"""'));
  assert.ok(csv.includes('10,50'));
});

test('posição: aplicado, valorização, bruto, impostos e líquido', () => {
  const b = getHoldingBreakdown({ quantity: 0.5, avg_price: 10000, current_price: 11000, taxes_fees: 80 });
  assert.equal(b.invested, 5000);
  assert.equal(b.gross, 5500);
  assert.equal(b.gain, 500);
  assert.equal(Math.round(b.gainPct * 10) / 10, 10);
  assert.equal(b.net, 5420);
  assert.equal(b.netGain, 420);
  assert.equal(getHoldingBreakdown({ quantity: 1, avg_price: 0, current_price: 5 }).gainPct, 0);
});

test('fatura prevista substitui a soma dos lançamentos e vence no dia certo', () => {
  const card = { id: 'k', user_id: U, name: 'N', last_digits: null, credit_limit: null, closing_day: 20, due_day: 28, color: '#000', created_at: '' };
  const txs = [tx('a', 'expense', 300, '2026-12-05', null, 'k'), tx('b', 'expense', 200, '2026-11-25', null, 'k'), tx('c', 'expense', 999, '2026-12-22', null, 'k')];
  const plain = getBillDueInMonth(card, '2026-12', txs, '2026-12-18');
  assert.equal(plain.dueDate, '2026-12-28');
  assert.equal(plain.closeDate, '2026-12-20');
  assert.equal(plain.total, 500); // 25/11 e 05/12 estão no ciclo; 22/12 é da próxima fatura
  assert.equal(plain.estimated, false);
  const est = getBillDueInMonth(card, '2026-12', txs, '2026-12-18', new Set(), { 'k|2026-12-28': 1234.5 });
  assert.equal(est.total, 1234.5);
  assert.equal(est.computed, 500);
  assert.equal(est.estimated, true);
  assert.equal(est.pending, true);
});

test('várias faturas no mesmo mês: 2 cartões e uma data personalizada', () => {
  const mk = (id: string, due: number) => ({ id, user_id: U, name: id, last_digits: null, credit_limit: null, closing_day: 20, due_day: due, color: '#000', created_at: '' });
  const cards = [mk('A', 28), mk('B', 10)];
  const bills = getBillsDueInMonth(cards, '2026-12', [], '2026-12-18', new Set(), {
    'A|2026-12-28': 1000, 'B|2026-12-10': 500, 'A|2026-12-22': 300, 'A|2027-01-28': 999,
  });
  assert.deepEqual(bills.map((b) => `${b.card.id}|${b.dueDate}`), ['B|2026-12-10', 'A|2026-12-22', 'A|2026-12-28']);
  assert.equal(bills.find((b) => b.custom)?.total, 300);
  assert.equal(bills.reduce((s, b) => s + b.total, 0), 1800);
});

test('pagamento parcial abate a fatura e o planejamento', () => {
  const card = { id: 'k', user_id: U, name: 'N', last_digits: null, credit_limit: null, closing_day: 20, due_day: 28, color: '#000', created_at: '' };
  const est = { 'k|2026-12-28': 1000 };
  const b = getBillDueInMonth(card, '2026-12', [], '2026-12-18', new Set(), est, { 'k|2026-12-28': 100 });
  assert.equal(b.total, 1000);
  assert.equal(b.partialPaid, 100);
  assert.equal(b.remaining, 900);
  assert.equal(b.paid, false);
  // quitada pelos parciais
  const done = getBillDueInMonth(card, '2026-12', [], '2026-12-18', new Set(), est, { 'k|2026-12-28': 1000 });
  assert.equal(done.paid, true);
  // planejamento desconta só o que falta
  const input = {
    transactions: [tx('i', 'income', 3000, '2026-12-05')], categories: [], cards: [card],
    openingBalances: { '2026-12': 0 }, plannedIncomes: { '2026-12': 3000 }, now: new Date(2026, 11, 18), billEstimates: est,
  };
  const full = buildMonthPlan(input, '2026-12');
  const part = buildMonthPlan({ ...input, billPartials: { 'k|2026-12-28': 100 } }, '2026-12');
  assert.equal(Math.round(full.billsPending), 1000);
  assert.equal(Math.round(part.billsPending), 900);
});

test('salários cadastrados: só o pendente conta como "a receber"', async () => {
  const { summarizeIncomeItems, mergePlannedIncomes } = await import('../lib/incomeItems');
  const items = [
    { id: 'a', user_id: U, month_key: '2026-12', title: 'Salário', amount: 5000, day_of_month: 5, received_tx_id: 't1' },
    { id: 'b', user_id: U, month_key: '2026-12', title: 'Freela', amount: 800, day_of_month: 20, received_tx_id: null },
  ];
  const sums = summarizeIncomeItems(items);
  assert.deepEqual(sums['2026-12'], { total: 5800, pending: 800, received: 5000 });
  assert.equal(mergePlannedIncomes({ '2026-12': 1 }, sums)['2026-12'], 5800);
  const plan = buildMonthPlan(
    { transactions: [tx('t1', 'income', 5000, '2026-12-05')], categories: [], cards: [], openingBalances: {}, plannedIncomes: {}, incomeItems: sums, now: new Date(2026, 11, 10) },
    '2026-12'
  );
  assert.equal(plan.toReceive, 800);
  assert.equal(plan.expectedIncome, 5800);
  assert.equal(plan.incomeIsEstimate, false);
});

test('50/30/20 separa necessidades, desejos e poupança', async () => {
  const { build503020, bucketOf } = await import('../lib/coach');
  assert.equal(bucketOf({ label: 'Aluguel', group_label: null }), 'needs');
  assert.equal(bucketOf({ label: 'Cinema e jantar', group_label: 'Lazer' }), 'wants');
  const cats = [{ ...cat('m', 'expense', 0), label: 'Mercado' }, { ...cat('l', 'expense', 0), label: 'Lazer' }];
  const r = build503020(
    [tx('i', 'income', 1000, '2026-11-05'), tx('a', 'expense', 500, '2026-11-06', 'm'), tx('b', 'expense', 300, '2026-11-07', 'l'), tx('c', 'investment', 200, '2026-11-08')],
    cats, '2026-11', new Set()
  );
  assert.deepEqual([r.pct.needs, r.pct.wants, r.pct.savings], [50, 30, 20]);
});

test('dívidas: avalanche paga menos juros que o mínimo e a ordem segue o juro', async () => {
  const { simulatePayoff } = await import('../lib/coach');
  const debts = [
    { id: '1', name: 'Cartão', balance: 2000, monthly_payment: 100, monthly_rate: 12 },
    { id: '2', name: 'Carro', balance: 5000, monthly_payment: 300, monthly_rate: 1.5 },
  ];
  const min = simulatePayoff(debts, 0, 'minimum');
  const av = simulatePayoff(debts, 300, 'avalanche');
  assert.ok(av.totalInterest < min.totalInterest);
  assert.ok(av.months < min.months);
  assert.equal(av.order[0], 'Cartão');
  assert.equal(simulatePayoff([{ id: '1', name: 'X', balance: 1000, monthly_payment: 5, monthly_rate: 10 }], 0, 'minimum').finishes, false);
});

test('trilha: o primeiro passo incompleto é o atual', async () => {
  const { buildJourney } = await import('../lib/coach');
  const steps = buildJourney({ txCountLast30: 20, monthlyExpense: 3000, reserve: 1000, totalDebt: 0, hasDebtData: false, savingsRatePct: 10, investedTotal: 0 });
  assert.deepEqual(steps.map((s) => s.status), ['done', 'current', 'done', 'todo', 'todo']);
});

test('revisão do mês aponta categoria estourada', async () => {
  const { buildMonthReview } = await import('../lib/coach');
  const r = buildMonthReview(
    [tx('i', 'income', 3000, '2026-11-05'), tx('a', 'expense', 700, '2026-11-06', 'l'), tx('b', 'expense', 300, '2026-10-06', 'l')],
    [{ ...cat('l', 'expense', 500), label: 'Lazer' }], '2026-11', new Set()
  );
  assert.equal(r.overBudget[0].label, 'Lazer');
  assert.equal(r.biggestRise?.delta, 400);
});

test('extrato: marca transferência entre contas do titular e aplicações', async () => {
  const { parseStatement } = await import('../lib/statementParser');
  const W = 1000;
  const it = (str: string, x: number, y: number) => ({ str, x, y });
  const page = {
    width: W, height: 1400,
    items: [
      it('Jeferson Dutra Bezerra', 700, 10), it('CPF •••.676.834-••', 560, 30),
      it('Movimentações', 90, 60),
      it('01 DEZ 2026', 50, 100), it('Total de saídas', 250, 100), it('- 100,00', 900, 100),
      it('Aplicação RDB', 250, 120), it('100,00', 900, 120),
      it('05 DEZ 2026', 50, 160), it('Total de entradas', 250, 160), it('+ 854,21', 900, 160),
      it('Transferência recebida pelo Pix', 250, 180), it('JEFERSON DUTRA BEZERRA - •••.676.834-•• - BCO', 500, 180), it('854,21', 900, 180),
      it('06 DEZ 2026', 50, 220), it('Total de entradas', 250, 220), it('+ 50,00', 900, 220),
      it('Transferência recebida pelo Pix', 250, 240), it('MARIA SILVA - •••.111.222-•• - BCO', 500, 240), it('50,00', 900, 240),
    ],
  };
  const flags = parseStatement([page]).transactions.map((t) => t.flag);
  assert.deepEqual(flags, ['application', 'self_transfer', undefined]);
});
