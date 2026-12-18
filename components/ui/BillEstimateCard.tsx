import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, shadows } from '../../constants/theme';
import { DateField } from './DateField';
import { useRouter } from 'expo-router';
import { billKey, sumPartials, useBillPartials, useBillPayments } from '../../lib/billPayments';
import { useBillEstimates, useSetBillEstimate } from '../../lib/billEstimates';
import type { DbCreditCard } from '../../lib/creditCards';
import { monthKey } from '../../lib/finance';
import { formatBRL, parseAmountInput } from '../../lib/formatters';
import { addMonths, getBillDueInMonth, makeCustomBill, todayStr, type CardBill } from '../../lib/planning';
import type { DbTransaction } from '../../lib/queries';

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function BillRow({ bill }: { bill: CardBill }) {
  const router = useRouter();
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
      <Text style={styles.billTitle}>Vence em {dm(bill.dueDate)}{bill.custom ? ` de ${bill.dueDate.slice(0, 4)}` : ''}</Text>
      {bill.custom ? (
        <Text style={styles.sub}>Fatura agendada em data própria (fora do vencimento padrão do cartão).</Text>
      ) : (
        <Text style={styles.sub}>Compra até {dm(bill.closeDate)} · lançado no app: {formatBRL(bill.computed)}</Text>
      )}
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
            ✓ Agendada: {formatBRL(bill.remaining)} saem da conta em {dm(bill.dueDate)} (entra no Planejamento e no saldo nessa data).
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
      {bill.partialPaid > 0 && (
        <Text style={styles.status}>
          Já pagou {formatBRL(bill.partialPaid)} · falta {formatBRL(bill.remaining)} de {formatBRL(bill.total)}
        </Text>
      )}
      {bill.total > 0 && (
        <Pressable
          onPress={() => router.push({ pathname: '/pay-bill', params: { cardId: bill.card.id, dueDate: bill.dueDate } })}
          style={styles.addBtn}
        >
          <Text style={styles.addText}>Paguei uma parte da fatura</Text>
        </Pressable>
      )}
    </View>
  );
}

export function BillEstimateCard({ card, transactions }: { card: DbCreditCard; transactions: DbTransaction[] }) {
  const { data: payments = [] } = useBillPayments();
  const { data: estimates = {} } = useBillEstimates();
  const { data: partialRows = [] } = useBillPartials();
  const partials = useMemo(() => sumPartials(partialRows), [partialRows]);
  const set = useSetBillEstimate();
  const paidKeys = useMemo(() => new Set(payments.map((p) => billKey(p.card_id, p.due_date))), [payments]);
  const [adding, setAdding] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newAmount, setNewAmount] = useState('');

  const bills = useMemo(() => {
    const today = todayStr();
    const key = monthKey(new Date());
    const list = [key, addMonths(key, 1)].map((k) => getBillDueInMonth(card, k, transactions, today, paidKeys, estimates, partials));
    const seen = new Set(list.map((b) => b.dueDate));
    // Faturas já agendadas em outras datas/meses
    for (const [k, amount] of Object.entries(estimates)) {
      const [cardId, dueDate] = k.split('|');
      if (cardId !== card.id || seen.has(dueDate) || !(amount > 0) || dueDate < today) continue;
      const std = getBillDueInMonth(card, dueDate.slice(0, 7), transactions, today, paidKeys, estimates, partials);
      list.push(std.dueDate === dueDate ? std : makeCustomBill(card, dueDate, amount, today, paidKeys, partials));
      seen.add(dueDate);
    }
    return list.filter((b) => !b.paid && b.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [card, transactions, paidKeys, estimates, partials]);

  const openAdd = () => {
    setNewDate(addMonths(monthKey(new Date()), 1) + '-' + String(card.due_day).padStart(2, '0'));
    setNewAmount('');
    setAdding(true);
  };

  const saveNew = () => {
    const value = parseAmountInput(newAmount);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate) || Number.isNaN(new Date(`${newDate}T00:00:00`).getTime())) {
      return Alert.alert('Data inválida', 'Escolha a data em que a fatura será descontada.');
    }
    if (newDate < todayStr()) return Alert.alert('Data no passado', 'Escolha uma data de hoje em diante.');
    if (!Number.isFinite(value) || value <= 0) return Alert.alert('Valor inválido', 'Informe o valor da fatura.');
    set.mutate(
      { cardId: card.id, dueDate: newDate, amount: value },
      {
        onSuccess: () => setAdding(false),
        onError: () => Alert.alert('Não foi possível salvar', 'Rode o arquivo supabase/add_bill_estimates.sql no Supabase para habilitar a fatura prevista.'),
      }
    );
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Faturas a pagar · {card.name}</Text>
      {bills.map((b) => <BillRow key={b.dueDate + String(b.total) + String(b.estimated)} bill={b} />)}

      {adding ? (
        <View style={styles.bill}>
          <Text style={styles.billTitle}>Agendar fatura em outra data</Text>
          <Text style={styles.sub}>Escolha o dia em que ela será descontada da conta (pode ser em qualquer mês) e o valor.</Text>
          <View style={{ marginTop: 6 }}>
            <DateField label="Data do desconto" value={newDate} onChange={setNewDate} />
          </View>
          <Text style={styles.label}>Valor da fatura (R$)</Text>
          <TextInput style={styles.input} value={newAmount} onChangeText={setNewAmount} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
          <View style={[styles.inputRow, { marginTop: 8 }]}>
            <Pressable onPress={() => setAdding(false)} style={[styles.saveBtn, { backgroundColor: colors.bgElevated }]}>
              <Text style={[styles.saveText, { color: colors.textSecondary }]}>Cancelar</Text>
            </Pressable>
            <Pressable onPress={saveNew} disabled={set.isPending} style={[styles.saveBtn, { flex: 1, alignItems: 'center' }, set.isPending && { opacity: 0.5 }]}>
              <Text style={styles.saveText}>Agendar fatura</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable onPress={openAdd} style={styles.addBtn}>
          <Text style={styles.addText}>+ Agendar fatura em outra data ou mês</Text>
        </Pressable>
      )}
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
  addBtn: { borderWidth: 1, borderColor: colors.teal, backgroundColor: colors.tealDim, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  addText: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  remove: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.red },
});
