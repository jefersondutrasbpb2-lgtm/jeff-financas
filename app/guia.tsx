import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { sheetStyles as styles } from '../components/ui/sheetStyles';
import { colors } from '../constants/theme';
import { usePaymentTxIds } from '../lib/billPayments';
import { build503020, buildJourney, type StepStatus } from '../lib/coach';
import { useDebts } from '../lib/debts';
import { getMonthTransactions, monthKey, monthLabel } from '../lib/finance';
import { formatBRL } from '../lib/formatters';
import { buildHealth } from '../lib/insights';
import { addMonths, todayStr } from '../lib/planning';
import { useCategories, useSavingsPots, useTransactions } from '../lib/queries';

const STATUS_COLOR: Record<StepStatus, string> = { done: colors.teal, current: colors.amber, todo: colors.textInactive };

function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <View style={local.track}>
      <View style={[local.fill, { width: `${Math.min(Math.max(pct, 0), 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

export default function GuiaScreen() {
  const router = useRouter();
  const { data: transactions = [] } = useTransactions();
  const { data: categories = [] } = useCategories();
  const { data: pots = [] } = useSavingsPots();
  const { data: debts = [] } = useDebts();
  const billTxIds = usePaymentTxIds();
  const key = monthKey(new Date());
  // Mês de referência da regra 50/30/20: o atual, ou o anterior se o atual ainda não tem renda.
  const ruleKey = useMemo(() => {
    const cur = getMonthTransactions(transactions, key).some((t) => t.type === 'income');
    return cur ? key : addMonths(key, -1);
  }, [transactions, key]);

  const reserve = pots.reduce((s, p) => s + p.amount, 0);
  const health = useMemo(() => buildHealth(transactions, key, billTxIds, reserve), [transactions, key, billTxIds, reserve]);
  const totalDebt = debts.reduce((s, d) => s + d.balance, 0);
  const cutoff = todayStr(new Date(Date.now() - 30 * 86400000));
  const steps = useMemo(
    () =>
      buildJourney({
        txCountLast30: transactions.filter((t) => t.date >= cutoff).length,
        monthlyExpense: health.avgMonthlyExpense || health.expenses,
        reserve,
        totalDebt,
        hasDebtData: debts.length > 0,
        savingsRatePct: health.savingsRate,
        investedTotal: 0,
      }),
    [transactions, health, reserve, totalDebt, debts.length, cutoff]
  );
  const rule = useMemo(() => build503020(transactions, categories, ruleKey, billTxIds), [transactions, categories, ruleKey, billTxIds]);
  const current = steps.find((s) => s.status === 'current');

  const buckets = [
    { label: 'Necessidades', goal: 50, value: rule.needs, pct: rule.pct.needs, color: colors.savings, hint: 'moradia, mercado, saúde, transporte, contas', over: rule.pct.needs > 50 },
    { label: 'Desejos', goal: 30, value: rule.wants, pct: rule.pct.wants, color: colors.amber, hint: 'lazer, restaurantes, compras, assinaturas', over: rule.pct.wants > 30 },
    { label: 'Poupança e investimentos', goal: 20, value: rule.savings, pct: rule.pct.savings, color: colors.teal, hint: 'reserva e investimentos', over: false, under: rule.pct.savings < 20 },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}><Icon name="close" size={17} color={colors.textSecondary} /></Pressable>
        <Text style={styles.title}>Guia financeiro</Text>
        <View style={{ width: 36 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Seu próximo passo</Text>
          <Text style={[styles.rowTitle, { fontSize: 17 }]}>{current ? current.title : 'Tudo em dia! 🎉'}</Text>
          <Text style={styles.hint}>
            {current ? current.why : 'Você completou todos os passos da trilha. Agora é manter o hábito e revisar o mês.'}
          </Text>
        </View>

        <Text style={local.section}>A TRILHA, PASSO A PASSO</Text>
        {steps.map((s, i) => (
          <Pressable key={s.id} onPress={() => s.route && router.push(s.route as any)} style={[styles.card, s.status === 'current' && { borderColor: colors.amber }]}>
            <View style={styles.row}>
              <View style={[local.badge, { backgroundColor: STATUS_COLOR[s.status] }]}>
                {s.status === 'done' ? <Icon name="check" size={13} color="#fff" /> : <Text style={local.badgeText}>{i + 1}</Text>}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{s.title}</Text>
                <Text style={styles.rowSub}>{s.detail}</Text>
              </View>
              <Icon name="chevronRight" size={14} color={colors.textSecondary} />
            </View>
            <Bar pct={s.progress * 100} color={STATUS_COLOR[s.status]} />
            {s.status !== 'todo' && <Text style={styles.hint}>{s.why}</Text>}
          </Pressable>
        ))}

        <Text style={local.section}>REGRA 50/30/20 · {monthLabel(ruleKey).toUpperCase()}</Text>
        <View style={styles.card}>
          {rule.income <= 0 ? (
            <Text style={styles.hint}>Registre a sua renda do mês para ver como ela se divide.</Text>
          ) : (
            <>
              <Text style={styles.hint}>
                Ideia simples: até 50% da renda em necessidades, até 30% em desejos e pelo menos 20% para o seu futuro.
                Renda do mês: {formatBRL(rule.income)}.
              </Text>
              {buckets.map((b) => (
                <View key={b.label} style={{ gap: 6 }}>
                  <View style={styles.row}>
                    <Text style={[styles.rowTitle, { flex: 1 }]}>{b.label}</Text>
                    <Text style={[styles.rowAmount, { color: b.over ? colors.red : b.under ? colors.amber : colors.teal }]}>
                      {b.pct.toFixed(0)}% <Text style={styles.rowSub}>da meta {b.goal}%</Text>
                    </Text>
                  </View>
                  <Bar pct={(b.pct / b.goal) * 100} color={b.over ? colors.red : b.color} />
                  <Text style={styles.rowSub}>{formatBRL(b.value)} · {b.hint}</Text>
                </View>
              ))}
              <Text style={styles.hint}>
                {rule.pct.needs > 50
                  ? 'Suas necessidades passam de 50%: olhe moradia, mercado e contas fixas primeiro.'
                  : rule.pct.wants > 30
                    ? 'Os desejos passaram de 30%: é aqui que o corte dói menos.'
                    : rule.pct.savings < 20
                      ? 'Dá para guardar mais: tente separar o dinheiro do futuro assim que a renda cair.'
                      : 'Você está dentro da regra. Parabéns!'}
              </Text>
            </>
          )}
        </View>
        <Text style={styles.foot}>
          A classificação em necessidades e desejos é uma aproximação pelo nome da categoria. Gastos de trabalho/negócio ficam de fora.
        </Text>

        <Pressable onPress={() => router.push('/revisao')} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>Fazer a revisão do mês</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  section: { fontSize: 10.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textDim, letterSpacing: 0.8, marginTop: 6 },
  badge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  badgeText: { color: '#fff', fontSize: 12, fontFamily: 'PlusJakartaSans_800ExtraBold' },
  track: { height: 7, borderRadius: 4, backgroundColor: colors.bgElevated, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4 },
});
