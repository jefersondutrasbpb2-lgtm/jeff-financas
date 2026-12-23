import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { sheetStyles as styles } from '../components/ui/sheetStyles';
import { colors } from '../constants/theme';
import { confirmDialog } from '../lib/confirm';
import { useDebtMutations, useDebts, type DbDebt } from '../lib/debts';
import { formatBRL, parseAmountInput } from '../lib/formatters';
import { simulatePayoff } from '../lib/coach';

const SETUP_MSG = 'Rode o arquivo supabase/add_recurring_and_debts.sql no Supabase para habilitar as dívidas.';

export default function DebtsScreen() {
  const router = useRouter();
  const { data: debts = [] } = useDebts();
  const { add, update, remove } = useDebtMutations();
  const [editing, setEditing] = useState<DbDebt | 'new' | null>(null);
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const [payment, setPayment] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [rate, setRate] = useState('');
  const [extra, setExtra] = useState('');

  const open = (d: DbDebt | 'new') => {
    if (d === 'new') { setName(''); setBalance(''); setPayment(''); setDueDay(''); setRate(''); }
    else {
      setName(d.name); setBalance(String(d.balance).replace('.', ','));
      setPayment(d.monthly_payment ? String(d.monthly_payment).replace('.', ',') : ''); setDueDay(d.due_day ? String(d.due_day) : '');
      setRate(d.monthly_rate ? String(d.monthly_rate).replace('.', ',') : '');
    }
    setEditing(d);
  };

  const save = () => {
    const bal = parseAmountInput(balance);
    const pay = payment.trim() ? parseAmountInput(payment) : 0;
    const day = dueDay.trim() ? Number(dueDay) : null;
    if (!name.trim()) return Alert.alert('Falta o nome', 'Ex.: Financiamento do carro, Empréstimo.');
    if (!Number.isFinite(bal) || bal < 0) return Alert.alert('Valor inválido', 'Informe quanto ainda falta pagar.');
    if (!Number.isFinite(pay) || pay < 0) return Alert.alert('Valor inválido', 'Parcela mensal inválida.');
    if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) return Alert.alert('Dia inválido', 'Use um dia de 1 a 31.');
    const rateNum = rate.trim() ? parseAmountInput(rate) : 0;
    if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 50) return Alert.alert('Juros inválido', 'Informe os juros ao mês em %, ex.: 1,99.');
    const hasRateColumn = editing !== 'new' && editing?.monthly_rate !== undefined;
    const payload = {
      name: name.trim(), balance: bal, monthly_payment: pay, due_day: day,
      ...(rateNum > 0 || hasRateColumn ? { monthly_rate: rateNum } : {}),
    };
    const done = { onSuccess: () => setEditing(null), onError: () => Alert.alert('Não foi possível salvar', SETUP_MSG + ' Se você informou juros, rode também supabase/add_debt_rate.sql.') };
    if (editing && editing !== 'new') update.mutate({ id: editing.id, ...payload }, done);
    else add.mutate(payload, done);
  };

  const del = async () => {
    if (!editing || editing === 'new') return;
    if (await confirmDialog('Excluir dívida', `Excluir "${editing.name}"? Use quando ela estiver quitada.`)) {
      remove.mutate(editing.id, { onSuccess: () => setEditing(null) });
    }
  };

  const total = debts.reduce((s, d) => s + d.balance, 0);
  const monthly = debts.reduce((s, d) => s + d.monthly_payment, 0);
  const saving = add.isPending || update.isPending;
  const extraNum = extra.trim() ? parseAmountInput(extra) : 0;
  const extraValue = Number.isFinite(extraNum) && extraNum > 0 ? extraNum : 0;
  const plans = useMemo(() => {
    const open = debts.filter((d) => d.balance > 0);
    if (open.length === 0 || open.some((d) => !(d.monthly_payment > 0))) return null;
    return {
      minimum: simulatePayoff(open, 0, 'minimum'),
      snowball: simulatePayoff(open, extraValue, 'snowball'),
      avalanche: simulatePayoff(open, extraValue, 'avalanche'),
    };
  }, [debts, extraValue]);
  const monthsText = (m: number, ok: boolean) => (!ok ? 'nunca zera' : m >= 12 ? `${Math.floor(m / 12)}a ${m % 12}m` : `${m} meses`);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}><Icon name="close" size={17} color={colors.textSecondary} /></Pressable>
        <Text style={styles.title}>Dívidas</Text>
        <Pressable onPress={() => open('new')} style={[styles.iconBtn, { backgroundColor: colors.tealDim, borderColor: colors.teal }]}>
          <Icon name="plus" size={17} color={colors.teal} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {debts.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Sem dívidas cadastradas</Text>
            <Text style={styles.emptyBody}>
              Financiamentos e empréstimos entram aqui para o app calcular seu patrimônio líquido
              (o que você tem menos o que deve).
            </Text>
            <Pressable onPress={() => open('new')} style={styles.primaryBtn}><Text style={styles.primaryBtnText}>Cadastrar dívida</Text></Pressable>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Total devido</Text>
              <Text style={[styles.rowAmount, { fontSize: 26, color: colors.red }]}>{formatBRL(total)}</Text>
              {monthly > 0 && <Text style={styles.hint}>Parcelas somam {formatBRL(monthly)} por mês.</Text>}
            </View>
            {debts.map((d) => (
              <Pressable key={d.id} onPress={() => open(d)} style={styles.card}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{d.name}</Text>
                    <Text style={styles.rowSub}>
                      {d.monthly_payment ? `parcela ${formatBRL(d.monthly_payment)}` : 'sem parcela definida'}{d.due_day ? ` · vence dia ${d.due_day}` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.rowAmount, { color: colors.red }]}>{formatBRL(d.balance)}</Text>
                </View>
              </Pressable>
            ))}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Qual quitar primeiro?</Text>
              {!plans ? (
                <Text style={styles.hint}>Informe a parcela mensal de cada dívida para o app simular a quitação.</Text>
              ) : (
                <>
                  <Text style={styles.hint}>Quanto a mais você consegue pagar por mês, além das parcelas? (R$)</Text>
                  <TextInput style={styles.input} value={extra} onChangeText={setExtra} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
                  {([
                    ['Só as parcelas', plans.minimum, 'sem pagar nada a mais'],
                    ['Bola de neve', plans.snowball, 'menor saldo primeiro: vitórias rápidas, motiva'],
                    ['Avalanche', plans.avalanche, 'maior juros primeiro: gasta menos juros'],
                  ] as const).map(([label, r, sub]) => (
                    <View key={label} style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{label}</Text>
                        <Text style={styles.rowSub}>{sub}</Text>
                        {r.order.length > 0 && <Text style={styles.rowSub}>ordem: {r.order.join(' → ')}</Text>}
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.rowAmount}>{monthsText(r.months, r.finishes)}</Text>
                        <Text style={styles.rowSub}>juros {formatBRL(r.totalInterest)}</Text>
                      </View>
                    </View>
                  ))}
                  {debts.every((d) => !d.monthly_rate) && (
                    <Text style={styles.hint}>Sem os juros de cada dívida, bola de neve e avalanche dão quase o mesmo resultado. Toque numa dívida e informe os juros ao mês (rode supabase/add_debt_rate.sql antes).</Text>
                  )}
                </>
              )}
            </View>
            <Text style={styles.foot}>
              Quando pagar uma parcela, lance a despesa normalmente e atualize aqui o saldo devedor (toque na dívida).
              Dica: cadastre a parcela como lançamento recorrente para não esquecer.
            </Text>
          </>
        )}
      </ScrollView>

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <Pressable style={styles.overlay} onPress={() => setEditing(null)} />
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>{editing === 'new' ? 'Nova dívida' : 'Editar dívida'}</Text>
            <Text style={styles.label}>Nome</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Ex.: Financiamento do carro" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Quanto ainda falta pagar (R$)</Text>
            <TextInput style={styles.input} value={balance} onChangeText={setBalance} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Parcela mensal (R$) — opcional</Text>
            <TextInput style={styles.input} value={payment} onChangeText={setPayment} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Dia do vencimento — opcional</Text>
            <TextInput style={styles.input} value={dueDay} onChangeText={setDueDay} placeholder="Ex.: 10" keyboardType="number-pad" maxLength={2} placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Juros ao mês (%) — opcional</Text>
            <TextInput style={styles.input} value={rate} onChangeText={setRate} placeholder="Ex.: 1,99" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <Pressable onPress={save} disabled={saving} style={[styles.primaryBtn, { marginTop: 16 }, saving && { opacity: 0.5 }]}>
              <Text style={styles.primaryBtnText}>{saving ? 'Salvando…' : 'Salvar'}</Text>
            </Pressable>
            {editing && editing !== 'new' && <Pressable onPress={del} style={styles.deleteBtn}><Text style={styles.deleteBtnText}>Excluir</Text></Pressable>}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
