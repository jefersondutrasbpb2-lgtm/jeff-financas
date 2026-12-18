import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../icons/Icon';
import { colors, shadows } from '../../constants/theme';
import { billKey, sumPartials, useBillPartials, useBillPayments, usePaymentTxIds } from '../../lib/billPayments';
import { useCreditCards } from '../../lib/creditCards';
import { useBillEstimates } from '../../lib/billEstimates';
import { buildAlerts, buildHealth, type AlertLevel } from '../../lib/insights';
import { todayStr } from '../../lib/planning';
import { useCategories, useSavingsPots, useTransactions } from '../../lib/queries';
import { useRecurringItems } from '../../lib/recurringData';

const LEVEL_COLOR: Record<AlertLevel, string> = { danger: colors.red, warn: colors.amber, info: colors.savings };

function Tile({ label, value, hint, color }: { label: string; value: string; hint: string; color: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, { color }]}>{value}</Text>
      <Text style={styles.tileHint}>{hint}</Text>
    </View>
  );
}

export function SaudeFinanceira({ selectedKey, isCurrentMonth }: { selectedKey: string; isCurrentMonth: boolean }) {
  const router = useRouter();
  const { data: transactions = [] } = useTransactions();
  const { data: categories = [] } = useCategories();
  const { data: cards = [] } = useCreditCards();
  const { data: billPayments = [] } = useBillPayments();
  const { data: pots = [] } = useSavingsPots();
  const { data: recurring = [] } = useRecurringItems();
  const { data: billEstimates = {} } = useBillEstimates();

  const billTxIds = usePaymentTxIds();
  const { data: partialRows = [] } = useBillPartials();
  const billPartials = useMemo(() => sumPartials(partialRows), [partialRows]);
  const paidBills = useMemo(() => new Set(billPayments.map((p) => billKey(p.card_id, p.due_date))), [billPayments]);
  const reserve = useMemo(() => pots.reduce((s, p) => s + p.amount, 0), [pots]);

  const health = useMemo(() => buildHealth(transactions, selectedKey, billTxIds, reserve), [transactions, selectedKey, billTxIds, reserve]);
  const alerts = useMemo(
    () => (isCurrentMonth ? buildAlerts({ transactions, categories, cards, recurring, billPaymentTxIds: billTxIds, paidBills, billEstimates, billPartials, todayIso: todayStr() }) : []),
    [isCurrentMonth, transactions, categories, cards, recurring, billTxIds, paidBills, billEstimates, billPartials]
  );

  const rate = health.savingsRate;
  const rateColor = rate === null ? colors.textDim : rate >= 20 ? colors.teal : rate >= 5 ? colors.amber : colors.red;
  const months = health.reserveMonths;
  const monthsColor = months === null ? colors.textDim : months >= 6 ? colors.teal : months >= 3 ? colors.amber : colors.red;

  if (health.income === 0 && health.expenses === 0 && alerts.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Saúde financeira</Text>
      <View style={styles.tiles}>
        <Tile
          label="Taxa de poupança"
          value={rate === null ? '—' : `${Math.round(rate)}%`}
          hint={rate === null ? 'sem receita no mês' : rate >= 20 ? 'ótimo: meta é 20%+' : rate >= 5 ? 'dá para melhorar' : 'quase nada sobrou'}
          color={rateColor}
        />
        <Tile
          label="Reserva de emergência"
          value={months === null ? '—' : `${months.toFixed(1).replace('.', ',')} meses`}
          hint={months === null ? 'faltam dados' : months >= 6 ? 'protegido (meta: 6 meses)' : 'meta: 6 meses de gastos'}
          color={monthsColor}
        />
      </View>
      {alerts.slice(0, 5).map((a) => (
        <Pressable key={a.id} onPress={() => a.route && router.push(a.route as never)} style={[styles.alert, { borderLeftColor: LEVEL_COLOR[a.level] }]}>
          <Icon name="info" size={15} color={LEVEL_COLOR[a.level]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.alertTitle}>{a.title}</Text>
            <Text style={styles.alertText}>{a.text}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginBottom: 20, paddingHorizontal: 18 },
  title: { fontSize: 15, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, backgroundColor: colors.bgCard, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 3, ...shadows.card },
  tileLabel: { fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary },
  tileValue: { fontSize: 20, fontFamily: 'PlusJakartaSans_800ExtraBold' },
  tileHint: { fontSize: 10.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textDim },
  alert: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1,
    borderColor: colors.border, borderLeftWidth: 4, padding: 12,
  },
  alertTitle: { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  alertText: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary, marginTop: 2 },
});
