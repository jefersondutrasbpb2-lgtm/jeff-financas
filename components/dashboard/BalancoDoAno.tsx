import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LineChart } from '../charts/LineChart';
import { RingChart } from '../charts/RingChart';
import { CompactBar } from '../ui/CompactBar';
import { colors, shadows } from '../../constants/theme';
import type { DbBillPayment } from '../../lib/billPayments';
import { billKey, sumPartials, useBillPartials, usePaymentTxIds } from '../../lib/billPayments';
import type { DbCreditCard } from '../../lib/creditCards';
import { buildBudgetProgress, buildYearSeries, sumAllExpenses, usageColor } from '../../lib/dashboard';
import { getMonthTransactions, monthLabel, sumByType } from '../../lib/finance';
import { formatBRL } from '../../lib/formatters';
import { useBillEstimates } from '../../lib/billEstimates';
import { getBillsDueInMonth, todayStr } from '../../lib/planning';
import type { DbCategory, DbTransaction } from '../../lib/queries';

interface Props {
  transactions: DbTransaction[];
  categories: DbCategory[];
  cards: DbCreditCard[];
  billPayments: DbBillPayment[];
  selectedKey: string;
  onSelectMonth: (key: string) => void;
  masked: boolean;
}

export function BalancoDoAno({ transactions, categories, cards, billPayments, selectedKey, onSelectMonth, masked }: Props) {
  const router = useRouter();
  const year = Number(selectedKey.slice(0, 4));
  const selectedIndex = Number(selectedKey.slice(5, 7)) - 1;

  const paymentIds = usePaymentTxIds();
  const { data: partialRows = [] } = useBillPartials();
  const billPartials = useMemo(() => sumPartials(partialRows), [partialRows]);
  const paidKeys = useMemo(() => new Set(billPayments.map((p) => billKey(p.card_id, p.due_date))), [billPayments]);

  const series = useMemo(() => buildYearSeries(transactions, year, paymentIds), [transactions, year, paymentIds]);
  const monthTx = useMemo(() => getMonthTransactions(transactions, selectedKey), [transactions, selectedKey]);
  const income = sumByType(monthTx, 'income');
  const expense = sumAllExpenses(monthTx, paymentIds);
  const ratio = income > 0 ? (expense / income) * 100 : null;

  const progress = useMemo(() => buildBudgetProgress(monthTx, categories, paymentIds), [monthTx, categories, paymentIds]);
  const { data: billEstimates = {} } = useBillEstimates();
  const bills = useMemo(
    () => getBillsDueInMonth(cards, selectedKey, transactions, todayStr(), paidKeys, billEstimates, billPartials),
    [cards, selectedKey, transactions, paidKeys, billEstimates, billPartials]
  );
  const billsTotal = bills.reduce((s, b) => s + b.total, 0);

  const sel = series[selectedIndex];

  return (
    <View style={styles.wrap}>
      {/* Receitas × despesas no ano */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Receitas e despesas · {year}</Text>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: colors.teal }]} />
            <Text style={styles.legendText}>Receitas</Text>
            <View style={[styles.legendDot, { backgroundColor: colors.red }]} />
            <Text style={styles.legendText}>Despesas</Text>
          </View>
        </View>
        <LineChart
          data={series.map((m) => ({ label: m.label, a: m.income, b: m.expense }))}
          selectedIndex={selectedIndex}
          onSelect={(i) => onSelectMonth(series[i].key)}
        />
        {sel && (
          <Text style={styles.chartFoot}>
            {monthLabel(sel.key)}: receitas {formatBRL(sel.income, masked)} · despesas {formatBRL(sel.expense, masked)}
          </Text>
        )}
      </View>

      {/* % das despesas em relação às receitas */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Despesas em relação às receitas</Text>
        <View style={styles.ringRow}>
          <RingChart
            pct={ratio ?? 0}
            color={ratio === null ? colors.textInactive : usageColor(ratio, colors)}
            centerLabel={ratio === null ? '—' : `${Math.round(ratio)}%`}
          />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.ringLine}>Receitas {formatBRL(income, masked)}</Text>
            <Text style={styles.ringLine}>Despesas {formatBRL(expense, masked)}</Text>
            <Text style={styles.ringHint}>
              {ratio === null
                ? 'Sem receitas lançadas neste mês.'
                : ratio > 100
                  ? 'Você gastou mais do que recebeu.'
                  : `Sobraram ${formatBRL(income - expense, masked)} (${Math.round(100 - ratio)}% da receita).`}
            </Text>
          </View>
        </View>
      </View>

      {/* Realizado vs planejado */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Realizado vs planejado</Text>
          <Text style={styles.link} onPress={() => router.push('/budget')}>Orçamento →</Text>
        </View>
        {progress.length === 0 ? (
          <Text style={styles.empty}>Defina limites nas categorias (aba Orçamento) para comparar aqui.</Text>
        ) : (
          <View style={{ gap: 10 }}>
            {progress.slice(0, 8).map((c) => (
              <CompactBar
                key={c.id}
                label={c.label}
                dotColor={c.color}
                pct={c.limit > 0 ? c.pct : 100}
                color={c.limit > 0 ? usageColor(c.pct, colors) : colors.textInactive}
                pctText={c.limit > 0 ? `${c.pct.toFixed(0)}%` : 'sem limite'}
                valueText={formatBRL(c.spent, masked)}
              />
            ))}
          </View>
        )}
      </View>

      {/* Cartões */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Faturas dos cartões</Text>
          <Text style={styles.cardTotal}>{formatBRL(billsTotal, masked)}</Text>
        </View>
        {cards.length === 0 ? (
          <Text style={styles.empty}>Cadastre um cartão na aba Cartão para ver as faturas aqui.</Text>
        ) : (
          <View style={{ gap: 10 }}>
            {bills.map((b) => {
              const limit = Number(b.card.credit_limit) || 0;
              const pct = limit > 0 ? (b.total / limit) * 100 : 0;
              return (
                <CompactBar
                  key={`${b.card.id}|${b.dueDate}`}
                  label={b.custom ? `${b.card.name} · ${b.dueDate.slice(8, 10)}/${b.dueDate.slice(5, 7)}` : b.card.name}
                  dotColor={b.card.color}
                  pct={limit > 0 ? pct : 0}
                  color={usageColor(pct, colors)}
                  pctText={b.paid ? 'paga ✓' : limit > 0 ? `${pct.toFixed(0)}% do limite` : undefined}
                  valueText={formatBRL(b.total, masked)}
                />
              );
            })}
            <Text style={styles.hint}>Faturas que vencem em {monthLabel(selectedKey)}.</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 18, marginBottom: 20, gap: 14 },
  card: {
    backgroundColor: colors.bgCard, borderRadius: 18, borderWidth: 1, borderColor: colors.border,
    padding: 16, gap: 12, ...shadows.card,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary, flexShrink: 1 },
  cardTotal: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary, marginRight: 6 },
  chartFoot: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary },
  ringRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  ringLine: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary },
  ringHint: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, lineHeight: 16 },
  link: { fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  empty: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim, lineHeight: 18 },
  hint: { fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim },
});
