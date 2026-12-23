import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { MonthSelector } from '../components/ui/MonthSelector';
import { Segmented } from '../components/ui/Segmented';
import { sheetStyles as styles } from '../components/ui/sheetStyles';
import { colors } from '../constants/theme';
import { billKey, sumPartials, useBillPartials, useBillPayments } from '../lib/billPayments';
import { useBillEstimates } from '../lib/billEstimates';
import { confirmDialog } from '../lib/confirm';
import { useCreditCards } from '../lib/creditCards';
import { monthKey, monthLabel, previousMonthKey } from '../lib/finance';
import { formatBRL, parseAmountInput } from '../lib/formatters';
import { incomeItemDate, isReceived, useIncomePlanMutations, useIncomePlans, type IncomeItem } from '../lib/incomePlans';
import { addMonths, getBillsDueInMonth, todayStr } from '../lib/planning';
import { useCategories, useTransactions } from '../lib/queries';
import { getMonthTransactions } from '../lib/finance';
import { usePaymentTxIds } from '../lib/billPayments';
import { appliesToMonth, dueDateInMonth, useRecurringItems } from '../lib/recurringData';

const SETUP_MSG = 'Rode o arquivo supabase/add_income_plans.sql no Supabase para habilitar a lista de salários e entradas.';
type Tab = 'income' | 'expense';
type Status = 'pending' | 'done' | 'late';

interface Entry {
  key: string;
  date: string;
  title: string;
  sub?: string;
  amount: number;
  status: Status;
  dot?: string;
  income?: IncomeItem;
  bill?: { cardId: string; dueDate: string; canPay: boolean };
}

const STATUS_UI: Record<Status, { label: string; fg: string; bg: string }> = {
  pending: { label: 'Pendente', fg: colors.amber, bg: colors.amberDim },
  done: { label: 'Concluído', fg: colors.teal, bg: colors.tealDim },
  late: { label: 'Vencida', fg: colors.red, bg: colors.redDim },
};

const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default function PendenciasScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; month?: string }>();
  const today = todayStr();
  const currentKey = monthKey(new Date());
  const [tab, setTab] = useState<Tab>(params.tab === 'expense' ? 'expense' : 'income');
  const [key, setKey] = useState(/^\d{4}-\d{2}$/.test(params.month ?? '') ? (params.month as string) : currentKey);

  const { data: incomeItems = [] } = useIncomePlans();
  const { add, update, remove, markReceived, undoReceived } = useIncomePlanMutations();
  const { data: transactions = [] } = useTransactions();
  const { data: cards = [] } = useCreditCards();
  const { data: payments = [] } = useBillPayments();
  const { data: estimates = {} } = useBillEstimates();
  const { data: partialRows = [] } = useBillPartials();
  const { data: recurring = [] } = useRecurringItems();
  const { data: categories = [] } = useCategories();
  const billTxIds = usePaymentTxIds();

  const [editing, setEditing] = useState<IncomeItem | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('');

  const entries = useMemo<Entry[]>(() => {
    if (tab === 'income') {
      return incomeItems
        .filter((i) => i.month_key === key)
        .map((i) => {
          const date = incomeItemDate(i);
          return {
            key: i.id, date, title: i.title, amount: i.amount, income: i,
            status: isReceived(i) ? 'done' : 'pending',
            sub: isReceived(i) ? 'recebido' : date < today ? 'o dia já passou · marque "Recebi" se caiu' : undefined,
          } as Entry;
        })
        .sort((a, b) => a.date.localeCompare(b.date));
    }
    const paidKeys = new Set(payments.map((p) => billKey(p.card_id, p.due_date)));
    const bills = getBillsDueInMonth(cards, key, transactions, today, paidKeys, estimates, sumPartials(partialRows))
      .filter((b) => b.total > 0 || b.paid)
      .map((b) => ({
        key: `bill-${b.card.id}-${b.dueDate}`, date: b.dueDate, title: `Fatura ${b.card.name}`, dot: b.card.color,
        amount: b.paid ? b.total : b.remaining,
        status: (b.paid ? 'done' : b.pending ? 'pending' : 'late') as Status,
        sub: b.paid ? 'paga' : b.partialPaid > 0 ? `já pagou ${formatBRL(b.partialPaid)} de ${formatBRL(b.total)}` : b.estimated ? 'prevista' : 'pelos lançamentos do cartão',
        bill: { cardId: b.card.id, dueDate: b.dueDate, canPay: !b.paid && b.remaining > 0 },
      }));
    const fixed = recurring
      .filter((r) => r.type === 'expense' && !r.card_id && appliesToMonth(r, key))
      .map((r) => {
        const posted = !!r.last_posted_month && r.last_posted_month >= key;
        return {
          key: `rec-${r.id}`, date: dueDateInMonth(r, key), title: r.title, amount: r.amount,
          status: (posted ? 'done' : 'pending') as Status, sub: posted ? 'conta fixa · lançada' : 'conta fixa · lança sozinha no dia',
        };
      });
    return [...bills, ...fixed].sort((a, b) => a.date.localeCompare(b.date));
  }, [tab, key, incomeItems, cards, transactions, payments, estimates, partialRows, recurring, today]);

  const total = entries.reduce((s, e) => s + e.amount, 0);
  const done = entries.filter((e) => e.status === 'done').reduce((s, e) => s + e.amount, 0);
  const pending = total - done;
  const color = tab === 'income' ? colors.teal : colors.red;

  const openForm = (item: IncomeItem | 'new') => {
    if (item === 'new') { setTitle(''); setAmount(''); setDay(''); }
    else { setTitle(item.title); setAmount(String(item.amount).replace('.', ',')); setDay(String(item.day_of_month)); }
    setEditing(item);
  };

  const save = () => {
    const value = parseAmountInput(amount);
    const dayNum = Number(day);
    if (!title.trim()) return Alert.alert('Falta o nome', 'Ex.: Salário, Freela A, Aluguel recebido.');
    if (!Number.isFinite(value) || value <= 0) return Alert.alert('Valor inválido', 'Informe quanto você vai receber.');
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) return Alert.alert('Dia inválido', 'Informe o dia do mês em que cai (1 a 31).');
    const payload = { title: title.trim(), amount: value, day_of_month: dayNum };
    const done = { onSuccess: () => setEditing(null), onError: () => Alert.alert('Não foi possível salvar', SETUP_MSG) };
    if (editing && editing !== 'new') update.mutate({ id: editing.id, ...payload }, done);
    else add.mutate({ ...payload, month_key: key }, done);
  };

  const del = async () => {
    if (!editing || editing === 'new') return;
    const ok = await confirmDialog('Excluir entrada', `Excluir "${editing.title}" deste mês? Se já foi recebida, a receita lançada continua nas Transações.`);
    if (ok) remove.mutate(editing.id, { onSuccess: () => setEditing(null) });
  };

  const onReceive = async (i: IncomeItem) => {
    const ok = await confirmDialog('Marcar como recebido', `Lançar ${formatBRL(i.amount)} de "${i.title}" como receita de hoje? O valor entra no seu saldo.`, 'Recebi');
    if (ok) markReceived.mutate(i, { onError: () => Alert.alert('Não foi possível registrar', SETUP_MSG) });
  };
  const onUndo = async (i: IncomeItem) => {
    const ok = await confirmDialog('Desfazer recebimento', `Voltar "${i.title}" para pendente e apagar a receita lançada?`, 'Desfazer');
    if (ok) undoReceived.mutate(i);
  };

  const copyPrevious = () => {
    const prev = incomeItems.filter((i) => i.month_key === previousMonthKey(key));
    if (prev.length === 0) return Alert.alert('Nada para copiar', 'O mês anterior não tem salários cadastrados.');
    prev.forEach((i) => add.mutate({ month_key: key, title: i.title, amount: i.amount, day_of_month: i.day_of_month }, { onError: () => Alert.alert('Não foi possível salvar', SETUP_MSG) }));
  };

  // Despesas por categoria (orçamento do mês): planejado x gasto, agrupado como no Planejamento e Controle.
  const budgetGroups = useMemo(() => {
    const monthTx = getMonthTransactions(transactions, key).filter((t) => t.type === 'expense' && !billTxIds.has(t.id));
    const map = new Map<string, { label: string; planned: number; spent: number }[]>();
    for (const c of categories.filter((c) => c.type === 'expense' && !c.is_business)) {
      const planned = Number(c.monthly_limit) || 0;
      const spent = monthTx.filter((t) => t.category_id === c.id).reduce((s, t) => s + Number(t.amount), 0);
      if (planned <= 0 && spent <= 0) continue;
      const g = c.group_label ?? c.label;
      map.set(g, [...(map.get(g) ?? []), { label: c.label, planned, spent }]);
    }
    return [...map.entries()].map(([group, rows]) => ({
      group, rows,
      planned: rows.reduce((s, r) => s + r.planned, 0),
      spent: rows.reduce((s, r) => s + r.spent, 0),
    }));
  }, [transactions, categories, billTxIds, key]);

  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>();
    entries.forEach((e) => map.set(e.date, [...(map.get(e.date) ?? []), e]));
    return [...map.entries()];
  }, [entries]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}><Icon name="close" size={17} color={colors.textSecondary} /></Pressable>
        <Text style={styles.title}>Pendências</Text>
        {tab === 'income' ? (
          <Pressable onPress={() => openForm('new')} style={[styles.iconBtn, { backgroundColor: colors.tealDim, borderColor: colors.teal }]}>
            <Icon name="plus" size={17} color={colors.teal} />
          </Pressable>
        ) : <View style={{ width: 36 }} />}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Segmented
          options={[{ value: 'income', label: 'Receitas', color: colors.teal }, { value: 'expense', label: 'Despesas', color: colors.red }]}
          value={tab}
          onChange={(t) => setTab(t as Tab)}
        />
        <MonthSelector
          label={monthLabel(key)}
          onPrev={() => setKey((k) => previousMonthKey(k))}
          onNext={() => setKey((k) => addMonths(k, 1))}
          nextDisabled={key >= addMonths(currentKey, 12)}
        />

        <View style={[styles.card, { flexDirection: 'row', gap: 8 }]}>
          {[['Total', total, colors.textPrimary], ['Pendente', pending, colors.amber], ['Concluído', done, colors.teal]].map(([label, v, c]) => (
            <View key={label as string} style={{ flex: 1 }}>
              <Text style={local.sumLabel}>{label as string}</Text>
              <Text style={[local.sumValue, { color: c as string }]}>{formatBRL(v as number)}</Text>
            </View>
          ))}
        </View>

        {entries.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{tab === 'income' ? 'Nenhuma entrada prevista' : 'Nenhuma despesa prevista'}</Text>
            <Text style={styles.emptyBody}>
              {tab === 'income'
                ? 'Cadastre os salários e entradas que você tem certeza de receber neste mês. O Planejamento passa a usar a soma deles como renda prevista, e você marca "Recebi" quando o dinheiro cair.'
                : 'Faturas de cartão e contas fixas do mês aparecem aqui. Cadastre cartões e recorrentes para preencher.'}
            </Text>
            {tab === 'income' && (
              <>
                <Pressable onPress={() => openForm('new')} style={styles.primaryBtn}><Text style={styles.primaryBtnText}>Adicionar salário ou entrada</Text></Pressable>
                {incomeItems.some((i) => i.month_key === previousMonthKey(key)) && (
                  <Pressable onPress={copyPrevious}><Text style={local.link}>Copiar do mês anterior</Text></Pressable>
                )}
              </>
            )}
          </View>
        ) : (
          groups.map(([date, list]) => (
            <View key={date} style={styles.card}>
              <Text style={local.dateHead}>{shortDate(date)}{date === today ? ' · hoje' : ''}</Text>
              {list.map((e) => {
                const ui = STATUS_UI[e.status];
                return (
                  <View key={e.key} style={local.entry}>
                    <Pressable style={styles.row} disabled={!e.income} onPress={() => e.income && openForm(e.income)}>
                      {e.dot ? <View style={[local.dot, { backgroundColor: e.dot }]} /> : null}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{e.title}</Text>
                        {e.sub ? <Text style={styles.rowSub}>{e.sub}</Text> : null}
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={[styles.rowAmount, { color }]}>{formatBRL(e.amount)}</Text>
                        <View style={[local.pill, { backgroundColor: ui.bg }]}><Text style={[local.pillText, { color: ui.fg }]}>{ui.label}</Text></View>
                      </View>
                    </Pressable>
                    {e.income && !isReceived(e.income) && (
                      <Pressable onPress={() => onReceive(e.income!)} disabled={markReceived.isPending} style={local.actionBtn}>
                        <Icon name="check" size={13} color={colors.teal} />
                        <Text style={local.actionText}>Recebi</Text>
                      </Pressable>
                    )}
                    {e.income && isReceived(e.income) && (
                      <Pressable onPress={() => onUndo(e.income!)}><Text style={local.undo}>Desfazer</Text></Pressable>
                    )}
                    {e.bill?.canPay && (
                      <Pressable
                        onPress={() => router.push({ pathname: '/pay-bill', params: { cardId: e.bill!.cardId, dueDate: e.bill!.dueDate } })}
                        style={local.actionBtn}
                      >
                        <Text style={local.actionText}>Pagar fatura</Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          ))
        )}

        {tab === 'expense' && budgetGroups.length > 0 && (
          <>
            <Text style={local.sectionHead}>ORÇAMENTO POR CATEGORIA</Text>
            {budgetGroups.map((g) => (
              <View key={g.group} style={styles.card}>
                <View style={styles.row}>
                  <Text style={[styles.cardTitle, { flex: 1 }]}>{g.group}</Text>
                  <Text style={styles.rowSub}>{formatBRL(g.spent)}{g.planned > 0 ? ` de ${formatBRL(g.planned)}` : ''}</Text>
                </View>
                {g.rows.map((r) => {
                  const status: Status = r.planned > 0 && r.spent > r.planned ? 'late' : r.planned > 0 && r.spent >= r.planned ? 'done' : 'pending';
                  const ui = status === 'late' ? { label: 'Estourou', fg: colors.red, bg: colors.redDim } : STATUS_UI[status];
                  const left = Math.max(r.planned - r.spent, 0);
                  return (
                    <View key={r.label} style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{r.label}</Text>
                        <Text style={styles.rowSub}>
                          gasto {formatBRL(r.spent)}{r.planned > 0 ? ` · ${status === 'late' ? `passou ${formatBRL(r.spent - r.planned)}` : `ainda pode ${formatBRL(left)}`}` : ' · sem limite'}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={styles.rowAmount}>{r.planned > 0 ? formatBRL(r.planned) : '—'}</Text>
                        {r.planned > 0 && <View style={[local.pill, { backgroundColor: ui.bg }]}><Text style={[local.pillText, { color: ui.fg }]}>{ui.label}</Text></View>}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </>
        )}

        <Text style={styles.foot}>
          {tab === 'income'
            ? 'A soma das entradas deste mês vira a "renda prevista" do Planejamento. Marque "Recebi" quando o dinheiro cair: ele entra no saldo e o que falta receber diminui. Toque numa entrada para editar.'
            : 'Mostra as faturas e contas fixas do mês. Despesas avulsas ficam nas Transações; o que ainda falta gastar do orçamento está no Planejamento.'}
        </Text>
      </ScrollView>

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <Pressable style={styles.overlay} onPress={() => setEditing(null)} />
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>{editing === 'new' ? `Nova entrada em ${monthLabel(key)}` : 'Editar entrada'}</Text>
            <Text style={styles.label}>Nome</Text>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Ex.: Salário, Freela A" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Valor (R$)</Text>
            <TextInput style={styles.input} value={amount} onChangeText={setAmount} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Dia do mês em que cai</Text>
            <TextInput style={styles.input} value={day} onChangeText={setDay} placeholder="Ex.: 5" keyboardType="number-pad" maxLength={2} placeholderTextColor={colors.textDim} />
            <Pressable onPress={save} disabled={add.isPending || update.isPending} style={[styles.primaryBtn, { marginTop: 16 }]}>
              <Text style={styles.primaryBtnText}>{add.isPending || update.isPending ? 'Salvando…' : 'Salvar'}</Text>
            </Pressable>
            {editing && editing !== 'new' && (
              <Pressable onPress={del} style={styles.deleteBtn}><Text style={styles.deleteBtnText}>Excluir</Text></Pressable>
            )}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  sumLabel: { fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textDim, letterSpacing: 0.6, textTransform: 'uppercase' },
  sumValue: { fontSize: 14, fontFamily: 'PlusJakartaSans_800ExtraBold', marginTop: 4 },
  sectionHead: { fontSize: 10.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textDim, letterSpacing: 0.8, marginTop: 6 },
  dateHead: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary },
  entry: { gap: 8, paddingTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  pill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 10.5, fontFamily: 'PlusJakartaSans_700Bold' },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1,
    borderColor: colors.teal, borderRadius: 10, paddingVertical: 8, backgroundColor: colors.tealDim,
  },
  actionText: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  undo: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary, textAlign: 'right' },
  link: { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal, paddingVertical: 6 },
});
