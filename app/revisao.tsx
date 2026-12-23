import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { MonthSelector } from '../components/ui/MonthSelector';
import { sheetStyles as styles } from '../components/ui/sheetStyles';
import { colors } from '../constants/theme';
import { usePaymentTxIds } from '../lib/billPayments';
import { buildMonthReview } from '../lib/coach';
import { monthKey, monthLabel, previousMonthKey } from '../lib/finance';
import { formatBRL } from '../lib/formatters';
import { addMonths } from '../lib/planning';
import { useCategories, useTransactions } from '../lib/queries';

const QUESTIONS = [
  'O que mais me surpreendeu neste mês?',
  'Qual gasto eu faria de novo? E qual não?',
  'Uma mudança que vou testar no próximo mês:',
];

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={local.statLabel}>{label}</Text>
      <Text style={[local.statValue, { color }]}>{value}</Text>
    </View>
  );
}

export default function RevisaoScreen() {
  const router = useRouter();
  const currentKey = monthKey(new Date());
  const [key, setKey] = useState(previousMonthKey(currentKey));
  const { data: transactions = [] } = useTransactions();
  const { data: categories = [] } = useCategories();
  const billTxIds = usePaymentTxIds();
  const r = useMemo(() => buildMonthReview(transactions, categories, key, billTxIds), [transactions, categories, key, billTxIds]);
  const empty = r.income === 0 && r.expense === 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}><Icon name="close" size={17} color={colors.textSecondary} /></Pressable>
        <Text style={styles.title}>Revisão do mês</Text>
        <View style={{ width: 36 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <MonthSelector label={monthLabel(key)} onPrev={() => setKey((k) => previousMonthKey(k))} onNext={() => setKey((k) => addMonths(k, 1))} nextDisabled={key >= currentKey} />
        {empty ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Sem movimentação neste mês</Text>
            <Text style={styles.emptyBody}>Escolha outro mês, ou registre suas transações para ver a revisão.</Text>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>1. O que aconteceu</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Stat label="Entrou" value={formatBRL(r.income)} color={colors.teal} />
                <Stat label="Saiu" value={formatBRL(r.expense)} color={colors.red} />
                <Stat label="Sobrou" value={formatBRL(r.saved)} color={r.saved >= 0 ? colors.teal : colors.red} />
              </View>
              <Text style={styles.hint}>
                {r.savingsRate === null ? 'Sem renda registrada.' : `Você poupou ${r.savingsRate.toFixed(0)}% da renda.`}
                {r.invested > 0 ? ` Investiu ${formatBRL(r.invested)}.` : ''}
                {r.expenseDeltaPct !== null ? ` Gastos ${r.expenseDeltaPct >= 0 ? 'subiram' : 'caíram'} ${Math.abs(r.expenseDeltaPct).toFixed(0)}% frente ao mês anterior.` : ''}
              </Text>
            </View>

            {r.top.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>2. Onde foi o dinheiro</Text>
                {r.top.map((m) => (
                  <View key={m.label} style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{m.label}</Text>
                      <Text style={styles.rowSub}>
                        {m.limit > 0 ? `limite ${formatBRL(m.limit)}` : 'sem limite definido'}{m.previous > 0 ? ` · mês anterior ${formatBRL(m.previous)}` : ''}
                      </Text>
                    </View>
                    <Text style={[styles.rowAmount, m.limit > 0 && m.spent > m.limit ? { color: colors.red } : null]}>{formatBRL(m.spent)}</Text>
                  </View>
                ))}
                {r.overBudget.length > 0 && (
                  <Text style={styles.hint}>Estourou o limite: {r.overBudget.map((m) => m.label).join(', ')}.</Text>
                )}
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>3. O que ajustar</Text>
              {r.actions.map((a) => (
                <View key={a} style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={{ color: colors.teal, fontFamily: 'PlusJakartaSans_800ExtraBold' }}>•</Text>
                  <Text style={[styles.hint, { flex: 1, color: colors.textPrimary }]}>{a}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>4. Para pensar (na cabeça ou no papel)</Text>
              {QUESTIONS.map((q) => <Text key={q} style={styles.hint}>• {q}</Text>)}
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={() => router.push('/budget')} style={[styles.primaryBtn, { flex: 1, alignItems: 'center' }]}><Text style={styles.primaryBtnText}>Ajustar limites</Text></Pressable>
              <Pressable onPress={() => router.push('/guia')} style={[styles.primaryBtn, { flex: 1, alignItems: 'center', backgroundColor: colors.savings }]}><Text style={styles.primaryBtnText}>Ver o guia</Text></Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  statLabel: { fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textDim, letterSpacing: 0.6, textTransform: 'uppercase' },
  statValue: { fontSize: 15, fontFamily: 'PlusJakartaSans_800ExtraBold', marginTop: 4 },
});
