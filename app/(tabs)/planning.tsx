import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../../components/icons/Icon';
import { MonthSelector } from '../../components/ui/MonthSelector';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { colors } from '../../constants/theme';
import { billKey, sumPartials, useBillPartials, useBillPayments, usePayBill } from '../../lib/billPayments';
import { confirmDialog } from '../../lib/confirm';
import { useCreditCards } from '../../lib/creditCards';
import { formatBRL, parseAmountInput } from '../../lib/formatters';
import { monthKey, monthLabel, previousMonthKey } from '../../lib/finance';
import { addMonths, buildMonthPlan } from '../../lib/planning';
import { useBillEstimates } from '../../lib/billEstimates';
import { useRecurringItems } from '../../lib/recurringData';
import { useIncomeSummaries } from '../../lib/incomePlans';
import {
  useCategories,
  useOpeningBalances,
  usePlannedIncomes,
  useSetPlannedIncome,
  useTransactions,
} from '../../lib/queries';

const MAX_MONTHS_AHEAD = 12;

function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function Row({
  label, value, sign, hint, color,
}: { label: string; value: number; sign?: '+' | '−'; hint?: string; color?: string }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Text style={[styles.rowValue, color ? { color } : null]}>
        {sign ? `${sign} ` : ''}{formatBRL(value)}
      </Text>
    </View>
  );
}

export default function PlanningScreen() {
  const router = useRouter();
  const { data: transactions = [] } = useTransactions();
  const { data: categories = [] } = useCategories();
  const { data: cards = [] } = useCreditCards();
  const { data: openingBalances = {} } = useOpeningBalances();
  const { data: plannedIncomes = {} } = usePlannedIncomes();
  const incomeItems = useIncomeSummaries();
  const setPlannedIncome = useSetPlannedIncome();
  const { data: billPayments = [] } = useBillPayments();
  const payBill = usePayBill();
  const { data: recurring = [] } = useRecurringItems();
  const { data: billEstimates = {} } = useBillEstimates();
  const { data: partialRows = [] } = useBillPartials();
  const billPartials = useMemo(() => sumPartials(partialRows), [partialRows]);
  const paidBills = useMemo(
    () => new Set(billPayments.map((p) => billKey(p.card_id, p.due_date))),
    [billPayments]
  );

  const currentKey = monthKey(new Date());
  const [viewedKey, setViewedKey] = useState(currentKey);
  const hasItems = (incomeItems[viewedKey]?.total ?? 0) > 0;
  const [editingIncome, setEditingIncome] = useState(false);
  const [incomeInput, setIncomeInput] = useState('');
  const [purchaseInput, setPurchaseInput] = useState('');

  const plan = useMemo(
    () => buildMonthPlan({ transactions, categories, cards, openingBalances, plannedIncomes, incomeItems, paidBills, recurring, billEstimates, billPartials }, viewedKey),
    [transactions, categories, cards, openingBalances, plannedIncomes, incomeItems, paidBills, recurring, billEstimates, billPartials, viewedKey]
  );

  const purchase = parseAmountInput(purchaseInput);
  const hasPurchase = Number.isFinite(purchase) && purchase > 0;
  const freeAfter = plan.free - (hasPurchase ? purchase : 0);

  const heroColor = plan.free < 0 ? colors.red : plan.free < plan.expectedIncome * 0.1 ? colors.amber : colors.teal;

  const handlePayBill = async (b: (typeof plan.bills)[number]) => {
    const ok = await confirmDialog(
      'Pagar fatura',
      `Registrar o pagamento de ${formatBRL(b.remaining)} da fatura ${b.card.name} (vence ${formatShortDate(b.dueDate)})? O valor sai do seu saldo hoje.`,
      'Pagar'
    );
    if (!ok) return;
    payBill.mutate(
      { cardId: b.card.id, cardName: b.card.name, dueDate: b.dueDate, amount: b.remaining },
      {
        onError: () =>
          Alert.alert(
            'Não foi possível registrar',
            'Rode o arquivo supabase/add_bill_payments.sql no Supabase para habilitar o pagamento de faturas.'
          ),
      }
    );
  };

  const startEditIncome = () => {
    setIncomeInput(plan.expectedIncome > 0 ? String(plan.expectedIncome).replace('.', ',') : '');
    setEditingIncome(true);
  };

  const saveIncome = () => {
    const amount = parseAmountInput(incomeInput);
    if (!Number.isFinite(amount) || amount < 0) return;
    setPlannedIncome.mutate(
      { monthKey: viewedKey, amount },
      {
        onSuccess: () => setEditingIncome(false),
        onError: () =>
          Alert.alert(
            'Não foi possível salvar',
            'Rode o arquivo supabase/add_monthly_plans.sql no Supabase para habilitar a renda prevista.'
          ),
      }
    );
  };

  return (
    <ScreenContainer>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Planejamento</Text>
        </View>

        <MonthSelector
          label={monthLabel(viewedKey)}
          onPrev={() => setViewedKey((k) => previousMonthKey(k))}
          onNext={() => setViewedKey((k) => addMonths(k, 1))}
          nextDisabled={viewedKey >= addMonths(currentKey, MAX_MONTHS_AHEAD)}
        />

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Hero: quanto ainda posso gastar */}
          <View style={styles.heroCard}>
            <Text style={styles.heroLabel}>{plan.isPast ? 'RESULTADO DO MÊS' : 'AINDA POSSO GASTAR'}</Text>
            <Text style={[styles.heroValue, { color: heroColor }]}>{formatBRL(plan.free)}</Text>
            <Text style={styles.heroSub}>
              {plan.isPast
                ? 'Mês encerrado.'
                : plan.free < 0
                  ? 'Você já comprometeu mais do que ganha neste mês.'
                  : plan.isCurrent
                    ? `≈ ${formatBRL(plan.freePerDay)} por dia pelos próximos ${plan.daysLeft} dias`
                    : `Sobra projetada para ${monthLabel(viewedKey)}`}
            </Text>
            {!plan.isPast && (
              <Text style={styles.heroNote}>
                Já descontando faturas a vencer, gastos planejados e reservas que ainda faltam.
              </Text>
            )}
          </View>

          {/* Simulador de compra */}
          {!plan.isPast && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Simular uma compra</Text>
              <TextInput
                style={styles.input}
                value={purchaseInput}
                onChangeText={setPurchaseInput}
                placeholder="Valor (R$)"
                placeholderTextColor={colors.textDim}
                keyboardType="decimal-pad"
              />
              {hasPurchase && (
                <Text style={[styles.simResult, { color: freeAfter < 0 ? colors.red : colors.teal }]}>
                  {freeAfter < 0
                    ? `Passa ${formatBRL(-freeAfter)} do que sobra no mês.`
                    : `Depois dessa compra ainda sobram ${formatBRL(freeAfter)}.`}
                </Text>
              )}
            </View>
          )}

          {/* Entradas */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Quanto entra</Text>
              {!plan.isPast && (
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  {!hasItems && (
                    <Pressable onPress={startEditIncome} style={styles.editBtn}>
                      <Icon name="pencil" size={12} color={colors.teal} />
                      <Text style={styles.editBtnText}>Renda prevista</Text>
                    </Pressable>
                  )}
                  <Pressable onPress={() => router.push({ pathname: '/pendencias', params: { tab: 'income', month: viewedKey } })} style={styles.editBtn}>
                    <Icon name="plus" size={12} color={colors.teal} />
                    <Text style={styles.editBtnText}>Salários</Text>
                  </Pressable>
                </View>
              )}
            </View>

            {editingIncome && (
              <View style={styles.editRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  value={incomeInput}
                  onChangeText={setIncomeInput}
                  placeholder="Renda total do mês"
                  placeholderTextColor={colors.textDim}
                  keyboardType="decimal-pad"
                  autoFocus
                />
                <Pressable onPress={saveIncome} style={styles.saveBtn} disabled={setPlannedIncome.isPending}>
                  <Text style={styles.saveBtnText}>{setPlannedIncome.isPending ? '…' : 'Salvar'}</Text>
                </Pressable>
              </View>
            )}

            <Row label="Saldo em conta" value={plan.startBalance} hint={plan.isCurrent ? 'hoje' : 'início do mês'} />
            <Row
              label="Ainda a receber"
              value={plan.toReceive}
              sign="+"
              color={colors.teal}
              hint={
                plan.incomeIsEstimate && !plan.isPast
                  ? `estimativa pela média dos últimos meses (${formatBRL(plan.expectedIncome)}) — cadastre seus salários`
                  : `previsto ${formatBRL(plan.expectedIncome)} · recebido ${formatBRL(plan.receivedIncome)}`
              }
            />
          </View>

          {/* Faturas */}
          {!plan.isPast && (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Faturas a pagar</Text>
                <Text style={[styles.cardTotal, { color: colors.red }]}>− {formatBRL(plan.billsPending)}</Text>
              </View>
              {plan.bills.length === 0 ? (
                <Text style={styles.emptyText}>Nenhum cartão cadastrado.</Text>
              ) : (
                plan.bills.map((b) => (
                  <View key={`${b.card.id}|${b.dueDate}`} style={styles.billBlock}>
                    <View style={styles.billRow}>
                      <View style={[styles.billDot, { backgroundColor: b.card.color }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowLabel}>{b.card.name}</Text>
                        <Text style={styles.rowHint}>
                          {b.custom ? 'agendada' : `fecha ${formatShortDate(b.closeDate)}`} · vence {formatShortDate(b.dueDate)}
                          {b.paid ? ' · paga ✓' : b.pending ? (b.estimated ? ' · prevista, sai da conta no vencimento' : '') : ' · já venceu'}
                        </Text>
                      </View>
                      <Text style={[styles.rowValue, !b.pending && { color: colors.textDim }]}>
                        {formatBRL(b.paid ? b.total : b.remaining)}
                      </Text>
                    </View>
                    {b.partialPaid > 0 && !b.paid && (
                      <Text style={styles.rowHint}>
                        já pagou {formatBRL(b.partialPaid)} de {formatBRL(b.total)} · falta {formatBRL(b.remaining)}
                      </Text>
                    )}
                    {!b.paid && b.remaining > 0 && (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Pressable
                          onPress={() => handlePayBill(b)}
                          disabled={payBill.isPending}
                          style={[styles.payBtn, { flex: 1 }, payBill.isPending && { opacity: 0.5 }]}
                        >
                          <Icon name="check" size={13} color={colors.teal} />
                          <Text style={styles.payBtnText}>Pagar o que falta</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => router.push({ pathname: '/pay-bill', params: { cardId: b.card.id, dueDate: b.dueDate } })}
                          style={[styles.payBtn, { flex: 1 }]}
                        >
                          <Text style={styles.payBtnText}>Pagar uma parte</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                ))
              )}
            </View>
          )}

          {/* Gastos planejados */}
          {!plan.isPast && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ainda planejado para o mês</Text>
              <Row
                label="Gastos do orçamento"
                value={plan.plannedSpendRemaining}
                sign="−"
                hint="o que falta gastar dos limites das categorias"
              />
              <Row
                label="Reservas e objetivos"
                value={plan.plannedSavingsRemaining}
                sign="−"
                hint="o que falta guardar/investir"
              />
            </View>
          )}

          <Pressable onPress={() => router.push({ pathname: '/pendencias', params: { month: viewedKey } })} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Pendências do mês</Text>
              <Icon name="chevronRight" size={14} color={colors.textSecondary} />
            </View>
            <Text style={styles.rowHint}>
              Salários e entradas, faturas e contas fixas com status Pendente ou Concluído. Marque "Recebi" quando o dinheiro cair.
            </Text>
          </Pressable>

          <Pressable onPress={() => router.push('/recurring')} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Lançamentos recorrentes</Text>
              <Icon name="chevronRight" size={14} color={colors.textSecondary} />
            </View>
            <Text style={styles.rowHint}>
              {recurring.filter((r) => r.active).length > 0
                ? `${recurring.filter((r) => r.active).length} ativos: aluguel, assinaturas e contas fixas lançados sozinhos no dia do vencimento.`
                : 'Aluguel, assinaturas e contas fixas: cadastre uma vez e o app lança todo mês e avisa antes de vencer.'}
            </Text>
          </Pressable>

          <Pressable onPress={() => router.push('/reconcile')} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Conferir saldo com o banco</Text>
              <Icon name="chevronRight" size={14} color={colors.textSecondary} />
            </View>
            <Text style={styles.rowHint}>Compare o saldo do app com o do seu banco e corrija a diferença.</Text>
          </Pressable>

          <Pressable onPress={() => router.push('/goals')} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Planos e Metas</Text>
              <Icon name="chevronRight" size={14} color={colors.textSecondary} />
            </View>
            <Text style={styles.rowHint}>Viagem, carro, reserva de emergência: quanto guardar por mês para chegar lá.</Text>
          </Pressable>

          <Pressable onPress={() => router.push('/planning-control')} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Planejamento e Controle</Text>
              <Icon name="chevronRight" size={14} color={colors.textSecondary} />
            </View>
            <Text style={styles.rowHint}>Tabela por categoria com planejado, mínimo, média e máximo dos últimos 3 meses.</Text>
          </Pressable>

          <Text style={styles.footnote}>
            Sobra = saldo + ainda a receber − faturas a vencer − gastos e reservas que faltam. Trabalho e negócios ficam
            de fora, como no Orçamento. Use o botão "Pagar fatura" para dar baixa: ele lança a saída no saldo e tira a fatura do que está pendente.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  headerRow: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 14 },
  title: {
    fontSize: 22,
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  scrollContent: { paddingHorizontal: 18, paddingBottom: 32, gap: 14 },
  heroCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  heroLabel: {
    fontSize: 10,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: colors.textDim,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  heroValue: { fontSize: 32, fontFamily: 'PlusJakartaSans_800ExtraBold', letterSpacing: -0.8 },
  heroSub: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary, marginTop: 6 },
  heroNote: { fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim, marginTop: 8, lineHeight: 16 },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 10,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  cardTotal: { fontSize: 13, fontFamily: 'PlusJakartaSans_800ExtraBold' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  rowLabel: { fontSize: 13, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary },
  rowHint: { fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim, marginTop: 2, lineHeight: 15 },
  rowValue: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  billBlock: { gap: 8 },
  payBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: colors.teal, borderRadius: 10, paddingVertical: 9,
    backgroundColor: colors.tealDim,
  },
  payBtnText: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  billDot: { width: 10, height: 10, borderRadius: 5 },
  emptyText: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim },
  input: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: 'PlusJakartaSans_500Medium',
    color: colors.textPrimary,
  },
  simResult: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold' },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  editBtnText: { fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  editRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  saveBtn: { backgroundColor: colors.teal, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12 },
  saveBtnText: { color: '#fff', fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold' },
  footnote: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans_400Regular',
    color: colors.textDim,
    lineHeight: 16,
    paddingHorizontal: 4,
  },
});
