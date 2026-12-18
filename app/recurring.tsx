import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { Segmented } from '../components/ui/Segmented';
import { sheetStyles as styles } from '../components/ui/sheetStyles';
import { colors } from '../constants/theme';
import { confirmDialog } from '../lib/confirm';
import { useCreditCards } from '../lib/creditCards';
import { monthKey } from '../lib/finance';
import { formatBRL, parseAmountInput } from '../lib/formatters';
import { addMonths, todayStr } from '../lib/planning';
import { useCategories, type TransactionType } from '../lib/queries';
import { dueDateInMonth, useRecurringItems, useRecurringMutations, type RecurringItem } from '../lib/recurringData';

const SETUP_MSG = 'Rode o arquivo supabase/add_recurring_and_debts.sql no Supabase para habilitar os lançamentos recorrentes.';
const TYPE_OPTIONS: { value: TransactionType; label: string; color: string }[] = [
  { value: 'expense', label: 'Despesa', color: colors.red },
  { value: 'income', label: 'Receita', color: colors.teal },
  { value: 'investment', label: 'Investimento', color: colors.savings },
];

export default function RecurringScreen() {
  const router = useRouter();
  const { data: items = [] } = useRecurringItems();
  const { data: categories = [] } = useCategories();
  const { data: cards = [] } = useCreditCards();
  const { add, update, remove } = useRecurringMutations();

  const [editing, setEditing] = useState<RecurringItem | 'new' | null>(null);
  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [startNext, setStartNext] = useState(false);

  const today = todayStr();
  const currentKey = monthKey(new Date());
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.label;
  const typeCats = useMemo(() => categories.filter((c) => c.type === type), [categories, type]);

  const openForm = (item: RecurringItem | 'new') => {
    if (item === 'new') {
      setType('expense'); setTitle(''); setAmount(''); setDay(''); setCategoryId(null); setCardId(null); setStartNext(false);
    } else {
      setType(item.type); setTitle(item.title); setAmount(String(item.amount).replace('.', ','));
      setDay(String(item.day_of_month)); setCategoryId(item.category_id); setCardId(item.card_id);
    }
    setEditing(item);
  };

  const dayNum = Number(day);
  const startKey = startNext ? addMonths(currentKey, 1) : currentKey;
  const dueAlreadyPassed = Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 31 && dueDateInMonth({ day_of_month: dayNum }, currentKey) <= today;

  const save = () => {
    const value = parseAmountInput(amount);
    if (!title.trim()) return Alert.alert('Falta o nome', 'Ex.: Aluguel, Netflix, Internet.');
    if (!Number.isFinite(value) || value <= 0) return Alert.alert('Valor inválido', 'Informe o valor mensal.');
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) return Alert.alert('Dia inválido', 'Informe o dia do mês (1 a 31).');
    const payload = {
      title: title.trim(), amount: value, type, category_id: categoryId,
      card_id: type === 'expense' ? cardId : null, day_of_month: dayNum,
    };
    const done = { onSuccess: () => setEditing(null), onError: () => Alert.alert('Não foi possível salvar', SETUP_MSG) };
    if (editing && editing !== 'new') update.mutate({ id: editing.id, ...payload }, done);
    else add.mutate({ ...payload, start_month: startKey, end_month: null, active: true }, done);
  };

  const del = async () => {
    if (!editing || editing === 'new') return;
    const ok = await confirmDialog('Excluir recorrente', `Excluir "${editing.title}"? Os lançamentos já feitos continuam nas Transações.`);
    if (ok) remove.mutate(editing.id, { onSuccess: () => setEditing(null) });
  };

  const monthlyOut = items.filter((i) => i.active && i.type === 'expense').reduce((s, i) => s + i.amount, 0);
  const monthlyIn = items.filter((i) => i.active && i.type === 'income').reduce((s, i) => s + i.amount, 0);
  const saving = add.isPending || update.isPending;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}><Icon name="close" size={17} color={colors.textSecondary} /></Pressable>
        <Text style={styles.title}>Lançamentos recorrentes</Text>
        <Pressable onPress={() => openForm('new')} style={[styles.iconBtn, { backgroundColor: colors.tealDim, borderColor: colors.teal }]}>
          <Icon name="plus" size={17} color={colors.teal} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Contas fixas no piloto automático</Text>
            <Text style={styles.emptyBody}>
              Cadastre aluguel, assinaturas, internet, salário... O app lança sozinho no dia do vencimento e avisa
              alguns dias antes. O Planejamento passa a prever esses valores nos próximos meses.
            </Text>
            <Pressable onPress={() => openForm('new')} style={styles.primaryBtn}><Text style={styles.primaryBtnText}>Cadastrar o primeiro</Text></Pressable>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Por mês (ativos)</Text>
              <View style={styles.row}>
                <Text style={[styles.rowSub, { flex: 1 }]}>Saídas fixas</Text>
                <Text style={[styles.rowAmount, { color: colors.red }]}>{formatBRL(monthlyOut)}</Text>
              </View>
              {monthlyIn > 0 && (
                <View style={styles.row}>
                  <Text style={[styles.rowSub, { flex: 1 }]}>Entradas fixas</Text>
                  <Text style={[styles.rowAmount, { color: colors.teal }]}>{formatBRL(monthlyIn)}</Text>
                </View>
              )}
            </View>
            {items.map((i) => (
              <Pressable key={i.id} onPress={() => openForm(i)} style={[styles.card, !i.active && { opacity: 0.55 }]}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{i.title}</Text>
                    <Text style={styles.rowSub}>
                      todo dia {i.day_of_month}{catName(i.category_id) ? ` · ${catName(i.category_id)}` : ''}{i.card_id ? ' · no cartão' : ''}
                    </Text>
                  </View>
                  <Text style={[styles.rowAmount, { color: i.type === 'income' ? colors.teal : colors.textPrimary }]}>
                    {i.type === 'income' ? '+' : '−'} {formatBRL(i.amount)}
                  </Text>
                  <Switch
                    value={i.active}
                    onValueChange={(v) => update.mutate({ id: i.id, active: v })}
                    trackColor={{ true: colors.teal, false: colors.border }}
                  />
                </View>
              </Pressable>
            ))}
            <Text style={styles.foot}>
              O app lança cada item no dia do vencimento sempre que você abre. Se ficar dias sem abrir, ele recupera o que passou.
              Desligue o botão para pausar, ou toque no item para editar.
            </Text>
          </>
        )}
      </ScrollView>

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <Pressable style={styles.overlay} onPress={() => setEditing(null)} />
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.sheetTitle}>{editing === 'new' ? 'Novo recorrente' : 'Editar recorrente'}</Text>
            <Segmented options={TYPE_OPTIONS} value={type} onChange={(t) => { setType(t); setCategoryId(null); setCardId(null); }} />
            <Text style={styles.label}>Nome</Text>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Ex.: Aluguel" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Valor mensal (R$)</Text>
            <TextInput style={styles.input} value={amount} onChangeText={setAmount} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Dia do mês</Text>
            <TextInput style={styles.input} value={day} onChangeText={setDay} placeholder="Ex.: 5" keyboardType="number-pad" maxLength={2} placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Categoria</Text>
            <View style={styles.chipRow}>
              {typeCats.map((c) => (
                <Pressable key={c.id} onPress={() => setCategoryId(categoryId === c.id ? null : c.id)} style={[styles.chip, categoryId === c.id && styles.chipOn]}>
                  <Text style={[styles.chipText, categoryId === c.id && styles.chipTextOn]}>{c.label}</Text>
                </Pressable>
              ))}
            </View>
            {type === 'expense' && cards.length > 0 && (
              <>
                <Text style={styles.label}>Paga no cartão?</Text>
                <View style={styles.chipRow}>
                  <Pressable onPress={() => setCardId(null)} style={[styles.chip, cardId === null && styles.chipOn]}>
                    <Text style={[styles.chipText, cardId === null && styles.chipTextOn]}>Débito / dinheiro</Text>
                  </Pressable>
                  {cards.map((c) => (
                    <Pressable key={c.id} onPress={() => setCardId(c.id)} style={[styles.chip, cardId === c.id && styles.chipOn]}>
                      <Text style={[styles.chipText, cardId === c.id && styles.chipTextOn]}>{c.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            {editing === 'new' && (
              <>
                <Text style={styles.label}>Começar em</Text>
                <View style={styles.chipRow}>
                  <Pressable onPress={() => setStartNext(false)} style={[styles.chip, !startNext && styles.chipOn]}>
                    <Text style={[styles.chipText, !startNext && styles.chipTextOn]}>Este mês</Text>
                  </Pressable>
                  <Pressable onPress={() => setStartNext(true)} style={[styles.chip, startNext && styles.chipOn]}>
                    <Text style={[styles.chipText, startNext && styles.chipTextOn]}>Mês que vem</Text>
                  </Pressable>
                </View>
                <Text style={[styles.hint, { marginTop: 8 }]}>
                  {!startNext && dueAlreadyPassed
                    ? 'Atenção: o dia deste mês já passou, então o app vai lançar agora. Se você já lançou este mês à mão, escolha "Mês que vem" para não duplicar.'
                    : startNext
                      ? 'O primeiro lançamento automático será no mês que vem.'
                      : 'Será lançado no dia do vencimento.'}
                </Text>
              </>
            )}
            <Pressable onPress={save} disabled={saving} style={[styles.primaryBtn, { marginTop: 16 }, saving && { opacity: 0.5 }]}>
              <Text style={styles.primaryBtnText}>{saving ? 'Salvando…' : 'Salvar'}</Text>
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
