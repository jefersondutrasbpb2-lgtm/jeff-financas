import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, shadows } from '../../constants/theme';
import { billKey, useBillPayments } from '../../lib/billPayments';
import { useBillEstimates, useSetBillEstimate } from '../../lib/billEstimates';
import type { DbCreditCard } from '../../lib/creditCards';
import { monthKey } from '../../lib/finance';
import { formatBRL, parseAmountInput } from '../../lib/formatters';
import { addMonths, getBillDueInMonth, todayStr, type CardBill } from '../../lib/planning';
import type { DbTransaction } from '../../lib/queries';

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function BillRow({ bill }: { bill: CardBill }) {
  const set = useSetBillEstimate();
  const saved = bill.estimated ? bill.total : 0;
  const [text, setText] = useState(saved ? String(saved).replace('.', ',') : '');

  const save = (amount: number) =>
    set.mutate(
      { cardId: bill.card.id, dueDate: bill.dueDate, amount },
      { onError: () => Alert.alert('Não foi possível salvar', 'Rode o arquivo supabase/add_bill_estimates.sql no Supabase para habilitar a fatura prevista.') }
    );

  const onSave = () => {
    const value = parseAmountInput(text);
    if (!Number.isFinite(value) || value <= 0) return Alert.alert('Valor inválido', 'Informe o valor da fatura que aparece no app do banco.');
    save(value);
  };

  return (
    <View style={styles.bill}>
      <Text style={styles.billTitle}>Vence em {dm(bill.dueDate)}</Text>
      <Text style={styles.sub}>Compra até {dm(bill.closeDate)} · lançado no app: {formatBRL(bill.computed)}</Text>
      <Text style={styles.label}>Fatura prevista (valor do banco)</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="0,00"
          keyboardType="decimal-pad"
          placeholderTextColor={colors.textDim}
        />
        <Pressable onPress={onSave} disabled={set.isPending} style={[styles.saveBtn, set.isPending && { opacity: 0.5 }]}>
          <Text style={styles.saveText}>{bill.estimated ? 'Atualizar' : 'Agendar'}</Text>
        </Pressable>
      </View>
      {bill.estimated ? (
        <View style={styles.statusRow}>
          <Text style={[styles.status, { flex: 1 }]}>
            ✓ Agendada: {formatBRL(bill.total)} saem da conta em {dm(bill.dueDate)} (entra no Planejamento e no saldo nessa data).
          </Text>
          <Pressable onPress={() => { setText(''); save(0); }} hitSlop={8}>
            <Text style={styles.remove}>Remover</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.sub}>
          Sem previsão, o app usa só o que você lançou ({formatBRL(bill.computed)}). Informe o valor do banco para agendar a saída no dia do vencimento.
        </Text>
      )}
    </View>
  );
}

export function BillEstimateCard({ card, transactions }: { card: DbCreditCard; transactions: DbTransaction[] }) {
  const { data: payments = [] } = useBillPayments();
  const { data: estimates = {} } = useBillEstimates();
  const paidKeys = useMemo(() => new Set(payments.map((p) => billKey(p.card_id, p.due_date))), [payments]);

  const bills = useMemo(() => {
    const today = todayStr();
    const key = monthKey(new Date());
    return [key, addMonths(key, 1)]
      .map((k) => getBillDueInMonth(card, k, transactions, today, paidKeys, estimates))
      .filter((b) => !b.paid && b.dueDate >= today);
  }, [card, transactions, paidKeys, estimates]);

  if (bills.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Faturas a pagar</Text>
      {bills.slice(0, 2).map((b) => <BillRow key={b.dueDate + String(b.total) + String(b.estimated)} bill={b} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 14, backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, gap: 14, ...shadows.card },
  title: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  bill: { gap: 5, paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border },
  billTitle: { fontSize: 14, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, marginTop: 8 },
  sub: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary, lineHeight: 16 },
  label: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary, marginTop: 6 },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 11, fontSize: 14.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary,
  },
  saveBtn: { backgroundColor: colors.teal, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  saveText: { color: '#fff', fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold' },
  statusRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  status: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.teal, lineHeight: 16 },
  remove: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.red },
});
