import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { DateField } from '../components/ui/DateField';
import { sheetStyles as styles } from '../components/ui/sheetStyles';
import { colors } from '../constants/theme';
import { billKey, sumPartials, useBillPartials, useBillPayments, usePayPartialBill } from '../lib/billPayments';
import { useBillEstimates } from '../lib/billEstimates';
import { useCreditCards } from '../lib/creditCards';
import { monthKey } from '../lib/finance';
import { formatBRL, parseAmountInput } from '../lib/formatters';
import { addMonths, getBillsDueInMonth, todayStr } from '../lib/planning';
import { useTransactions } from '../lib/queries';

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Registra um pagamento parcial da fatura: vira uma despesa no dia pago e abate o que falta. */
export default function PayBillScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ cardId?: string; dueDate?: string }>();
  const { data: cards = [] } = useCreditCards();
  const { data: transactions = [] } = useTransactions();
  const { data: payments = [] } = useBillPayments();
  const { data: estimates = {} } = useBillEstimates();
  const { data: partialRows = [] } = useBillPartials();
  const pay = usePayPartialBill();

  const paidKeys = useMemo(() => new Set(payments.map((p) => billKey(p.card_id, p.due_date))), [payments]);
  const partials = useMemo(() => sumPartials(partialRows), [partialRows]);

  // Faturas ainda em aberto (este mês e os próximos), de todos os cartões
  const bills = useMemo(() => {
    const today = todayStr();
    const key = monthKey(new Date());
    const list = [key, addMonths(key, 1), addMonths(key, 2)].flatMap((k) =>
      getBillsDueInMonth(cards, k, transactions, today, paidKeys, estimates, partials)
    );
    return list.filter((b) => !b.paid && b.remaining > 0 && b.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [cards, transactions, paidKeys, estimates, partials]);

  const initial = params.cardId && params.dueDate ? `${params.cardId}|${params.dueDate}` : null;
  const [selected, setSelected] = useState<string | null>(initial);
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(todayStr());

  const bill = bills.find((b) => `${b.card.id}|${b.dueDate}` === (selected ?? (bills[0] ? `${bills[0].card.id}|${bills[0].dueDate}` : null)));

  const save = () => {
    if (!bill) return;
    const amount = parseAmountInput(amountText);
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('Valor inválido', 'Informe quanto você pagou.');
    if (amount > bill.remaining + 0.005) {
      return Alert.alert('Valor maior que a fatura', `Faltam ${formatBRL(bill.remaining)} nessa fatura. Informe um valor até esse limite.`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Alert.alert('Data inválida', 'Escolha a data em que o dinheiro saiu da conta.');
    pay.mutate(
      { cardId: bill.card.id, cardName: bill.card.name, dueDate: bill.dueDate, amount, date },
      {
        onSuccess: () => router.back(),
        onError: () => Alert.alert('Não foi possível salvar', 'Rode o arquivo supabase/add_bill_partials.sql no Supabase para habilitar pagamentos parciais.'),
      }
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}><Icon name="close" size={17} color={colors.textSecondary} /></Pressable>
        <Text style={styles.title}>Pagar parte da fatura</Text>
        <View style={{ width: 36 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {bills.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Nenhuma fatura em aberto</Text>
            <Text style={styles.emptyBody}>
              Lance compras no cartão ou agende o valor da fatura na aba Cartão para poder abater pagamentos parciais.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.label}>Qual fatura?</Text>
            <View style={{ gap: 8 }}>
              {bills.map((b) => {
                const key = `${b.card.id}|${b.dueDate}`;
                const on = bill && key === `${bill.card.id}|${bill.dueDate}`;
                return (
                  <Pressable key={key} onPress={() => setSelected(key)} style={[styles.card, on && { borderColor: colors.teal, backgroundColor: colors.tealDim }]}>
                    <View style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{b.card.name} · vence {dm(b.dueDate)}</Text>
                        <Text style={styles.rowSub}>
                          {b.partialPaid > 0 ? `já pagou ${formatBRL(b.partialPaid)} de ${formatBRL(b.total)}` : `total ${formatBRL(b.total)}${b.estimated ? ' (prevista)' : ''}`}
                        </Text>
                      </View>
                      <Text style={styles.rowAmount}>falta {formatBRL(b.remaining)}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Quanto você pagou? (R$)</Text>
            <TextInput style={styles.input} value={amountText} onChangeText={setAmountText} placeholder="Ex.: 100,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <View style={{ marginTop: 14 }}>
              <DateField label="Data do pagamento" value={date} onChange={setDate} />
            </View>
            {bill && (
              <Text style={styles.hint}>
                Isso cria uma despesa "Pagamento parcial fatura {bill.card.name}" nas Transações, tira o valor do seu saldo e
                {amountText && Number.isFinite(parseAmountInput(amountText)) ? ` a fatura passa a faltar ${formatBRL(Math.max(bill.remaining - parseAmountInput(amountText), 0))}.` : ' abate o que falta pagar da fatura.'}
              </Text>
            )}
            <Pressable onPress={save} disabled={pay.isPending || !bill} style={[styles.primaryBtn, { marginTop: 16 }, (pay.isPending || !bill) && { opacity: 0.5 }]}>
              <Text style={styles.primaryBtnText}>{pay.isPending ? 'Salvando…' : 'Registrar pagamento'}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
