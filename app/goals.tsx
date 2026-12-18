import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GaugeChart } from '../components/charts/GaugeChart';
import { RingChart } from '../components/charts/RingChart';
import { Icon } from '../components/icons/Icon';
import { CATEGORY_COLOR_CHOICES } from '../lib/finance';
import { colors, shadows } from '../constants/theme';
import { confirmDialog } from '../lib/confirm';
import { formatBRL, parseAmountInput } from '../lib/formatters';
import {
  buildCommitment, buildGoalProgress, formatDeadline, parseDeadline,
  useGoalContributions, useGoalMutations, useGoals, type GoalProgress,
} from '../lib/goals';
import { addMonths, todayStr } from '../lib/planning';
import { monthKey } from '../lib/finance';

const SETUP_MSG = 'Rode o arquivo supabase/add_goals.sql no Supabase para habilitar Planos e Metas.';

function deadlineText(monthsAhead: number): string {
  const key = addMonths(monthKey(new Date()), monthsAhead);
  return `${key.slice(5, 7)}/${key.slice(0, 4)}`;
}

export default function GoalsScreen() {
  const router = useRouter();
  const { data: goals = [] } = useGoals();
  const { data: contributions = [] } = useGoalContributions();
  const { addGoal, updateGoal, deleteGoal, addContribution, deleteContribution } = useGoalMutations();

  const items = useMemo(() => goals.map((g) => buildGoalProgress(g, contributions)), [goals, contributions]);
  const commitment = useMemo(() => buildCommitment(items), [items]);
  const gaugeColor = commitment.pct === null ? colors.textInactive : commitment.pct >= 80 ? colors.teal : commitment.pct >= 40 ? colors.amber : colors.red;

  const [formFor, setFormFor] = useState<GoalProgress | 'new' | null>(null);
  const [contribFor, setContribFor] = useState<GoalProgress | null>(null);

  // Formulário da meta
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [initial, setInitial] = useState('');
  const [deadline, setDeadline] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_CHOICES[1]);
  const [amount, setAmount] = useState('');

  const openForm = (g: GoalProgress | 'new') => {
    if (g === 'new') {
      setName(''); setTarget(''); setInitial(''); setDeadline(deadlineText(12)); setColor(CATEGORY_COLOR_CHOICES[1]);
    } else {
      setName(g.goal.name);
      setTarget(String(g.goal.target_amount).replace('.', ','));
      setInitial(g.goal.initial_amount ? String(g.goal.initial_amount).replace('.', ',') : '');
      setDeadline(formatDeadline(g.goal.deadline));
      setColor(g.goal.color);
    }
    setFormFor(g);
  };

  const saveGoal = () => {
    const targetValue = parseAmountInput(target);
    const initialValue = initial.trim() ? parseAmountInput(initial) : 0;
    const deadlineIso = parseDeadline(deadline);
    if (!name.trim()) return Alert.alert('Falta o nome', 'Dê um nome para a meta (ex.: Viagem).');
    if (!Number.isFinite(targetValue) || targetValue <= 0) return Alert.alert('Valor inválido', 'Informe o valor total da meta.');
    if (!Number.isFinite(initialValue) || initialValue < 0) return Alert.alert('Valor inválido', 'O valor já guardado não pode ser negativo.');
    if (!deadlineIso) return Alert.alert('Prazo inválido', 'Use o formato MM/AAAA, por exemplo 12/2027.');
    const payload = { name: name.trim(), target_amount: targetValue, initial_amount: initialValue, deadline: deadlineIso, color };
    const done = { onSuccess: () => setFormFor(null), onError: () => Alert.alert('Não foi possível salvar', SETUP_MSG) };
    if (formFor && formFor !== 'new') updateGoal.mutate({ id: formFor.goal.id, ...payload }, done);
    else addGoal.mutate(payload, done);
  };

  const removeGoal = async () => {
    if (!formFor || formFor === 'new') return;
    const ok = await confirmDialog('Excluir meta', `Excluir "${formFor.goal.name}" e todos os aportes dela?`);
    if (ok) deleteGoal.mutate(formFor.goal.id, { onSuccess: () => setFormFor(null) });
  };

  const saveContribution = () => {
    const value = parseAmountInput(amount);
    if (!contribFor || !Number.isFinite(value) || value <= 0) return;
    addContribution.mutate(
      { goal_id: contribFor.goal.id, amount: value, date: todayStr() },
      { onSuccess: () => { setContribFor(null); setAmount(''); }, onError: () => Alert.alert('Não foi possível salvar', SETUP_MSG) }
    );
  };

  const editingItem = formFor && formFor !== 'new' ? formFor : null;
  const editingContribs = editingItem ? contributions.filter((c) => c.goal_id === editingItem.goal.id).slice(0, 5) : [];
  const isSaving = addGoal.isPending || updateGoal.isPending;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <Icon name="close" size={17} color={colors.textSecondary} />
        </Pressable>
        <Text style={styles.title}>Planos e Metas</Text>
        <Pressable onPress={() => openForm('new')} style={[styles.iconBtn, { backgroundColor: colors.tealDim, borderColor: colors.teal }]}>
          <Icon name="plus" size={17} color={colors.teal} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {items.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Grau de compromisso deste mês</Text>
            <View style={{ alignItems: 'center' }}>
              <GaugeChart
                pct={commitment.pct ?? 0}
                color={gaugeColor}
                centerLabel={commitment.pct === null ? '—' : `${Math.round(commitment.pct)}%`}
                caption="do que precisava guardar"
              />
            </View>
            <Text style={styles.gaugeFoot}>
              {commitment.pct === null
                ? 'Nenhuma meta precisa de aporte neste mês.'
                : `Guardado ${formatBRL(commitment.contributed)} de ${formatBRL(commitment.required)} necessários.`}
            </Text>
          </View>
        )}

        {items.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Icon name="trendUp" size={28} color={colors.teal} /></View>
            <Text style={styles.emptyTitle}>Seus sonhos com prazo e progresso</Text>
            <Text style={styles.emptyBody}>
              Cadastre uma meta (viagem, carro, reserva de emergência), informe o valor e o prazo e veja quanto precisa guardar por mês.
            </Text>
            <Pressable onPress={() => openForm('new')} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Criar primeira meta</Text>
            </Pressable>
          </View>
        ) : (
          items.map((p) => (
            <Pressable key={p.goal.id} onPress={() => openForm(p)} style={styles.card}>
              <View style={styles.goalRow}>
                <RingChart pct={p.pct} color={p.goal.color} size={76} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.goalName} numberOfLines={1}>{p.goal.name}</Text>
                  <Text style={styles.goalAmounts}>{formatBRL(p.saved)} de {formatBRL(p.goal.target_amount)}</Text>
                  <Text style={styles.goalMeta}>
                    Prazo {formatDeadline(p.goal.deadline)}
                    {p.done ? '' : p.overdue ? ' · prazo vencido' : ` · ${p.monthsLeft} ${p.monthsLeft === 1 ? 'mês' : 'meses'}`}
                  </Text>
                  <Text style={[styles.goalNeed, { color: p.done ? colors.teal : p.overdue ? colors.red : colors.textPrimary }]}>
                    {p.done ? 'Meta concluída 🎉' : `Guardar ${formatBRL(p.neededPerMonth)}/mês`}
                  </Text>
                </View>
              </View>
              {!p.done && (
                <Pressable onPress={() => { setAmount(''); setContribFor(p); }} style={styles.saveGoalBtn}>
                  <Icon name="plus" size={13} color={colors.teal} />
                  <Text style={styles.saveGoalBtnText}>Guardar</Text>
                </Pressable>
              )}
            </Pressable>
          ))
        )}
        <Text style={styles.foot}>
          Os aportes aqui são um acompanhamento: eles não mexem no saldo em conta. Se o dinheiro sai da conta para uma
          reserva, lance também como investimento.
        </Text>
      </ScrollView>

      {/* Criar / editar meta */}
      <Modal visible={!!formFor} transparent animationType="slide" onRequestClose={() => setFormFor(null)}>
        <Pressable style={styles.overlay} onPress={() => setFormFor(null)} />
        <View style={styles.sheet}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.sheetTitle}>{editingItem ? 'Editar meta' : 'Nova meta'}</Text>
            <Text style={styles.label}>Nome</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Ex.: Viagem" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Valor total da meta (R$)</Text>
            <TextInput style={styles.input} value={target} onChangeText={setTarget} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Já tenho guardado (R$)</Text>
            <TextInput style={styles.input} value={initial} onChangeText={setInitial} placeholder="0,00" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
            <Text style={styles.label}>Prazo (MM/AAAA)</Text>
            <TextInput style={styles.input} value={deadline} onChangeText={setDeadline} placeholder="12/2027" placeholderTextColor={colors.textDim} />
            <View style={styles.chipRow}>
              {[6, 12, 24, 36].map((m) => (
                <Pressable key={m} onPress={() => setDeadline(deadlineText(m))} style={styles.chip}>
                  <Text style={styles.chipText}>{m < 12 ? `${m} meses` : `${m / 12} ${m === 12 ? 'ano' : 'anos'}`}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Cor</Text>
            <View style={styles.chipRow}>
              {CATEGORY_COLOR_CHOICES.map((c) => (
                <Pressable key={c} onPress={() => setColor(c)} style={[styles.colorDot, { backgroundColor: c }, color === c && styles.colorDotOn]} />
              ))}
            </View>

            {editingContribs.length > 0 && (
              <>
                <Text style={styles.label}>Últimos aportes</Text>
                {editingContribs.map((c) => (
                  <View key={c.id} style={styles.contribRow}>
                    <Text style={styles.contribText}>{c.date.slice(8, 10)}/{c.date.slice(5, 7)} · {formatBRL(c.amount)}</Text>
                    <Pressable onPress={() => deleteContribution.mutate(c.id)} hitSlop={8}>
                      <Icon name="trash" size={15} color={colors.red} />
                    </Pressable>
                  </View>
                ))}
              </>
            )}

            <Pressable onPress={saveGoal} disabled={isSaving} style={[styles.primaryBtn, { marginTop: 16 }, isSaving && { opacity: 0.5 }]}>
              <Text style={styles.primaryBtnText}>{isSaving ? 'Salvando…' : 'Salvar'}</Text>
            </Pressable>
            {editingItem && (
              <Pressable onPress={removeGoal} style={styles.deleteBtn}>
                <Text style={styles.deleteBtnText}>Excluir meta</Text>
              </Pressable>
            )}
            <View style={{ height: 12 }} />
          </ScrollView>
        </View>
      </Modal>

      {/* Guardar dinheiro numa meta */}
      <Modal visible={!!contribFor} transparent animationType="slide" onRequestClose={() => setContribFor(null)}>
        <Pressable style={styles.overlay} onPress={() => setContribFor(null)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Guardar em {contribFor?.goal.name}</Text>
          {contribFor && (
            <Text style={styles.hint}>
              Sugestão para este mês: {formatBRL(Math.max(contribFor.requiredThisMonth - contribFor.contributedThisMonth, 0))}
            </Text>
          )}
          <TextInput style={styles.input} value={amount} onChangeText={setAmount} placeholder="Valor (R$)" keyboardType="decimal-pad" placeholderTextColor={colors.textDim} autoFocus />
          {contribFor && contribFor.requiredThisMonth - contribFor.contributedThisMonth > 0 && (
            <View style={styles.chipRow}>
              <Pressable
                onPress={() => setAmount(String(Math.round((contribFor.requiredThisMonth - contribFor.contributedThisMonth) * 100) / 100).replace('.', ','))}
                style={styles.chip}
              >
                <Text style={styles.chipText}>Usar sugestão</Text>
              </Pressable>
            </View>
          )}
          <Pressable onPress={saveContribution} disabled={addContribution.isPending} style={[styles.primaryBtn, addContribution.isPending && { opacity: 0.5 }]}>
            <Text style={styles.primaryBtnText}>{addContribution.isPending ? 'Salvando…' : 'Guardar'}</Text>
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12 },
  iconBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1,
    borderColor: colors.border, alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 16, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  content: { paddingHorizontal: 18, paddingBottom: 40, gap: 14 },
  card: { backgroundColor: colors.bgCard, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12, ...shadows.card },
  cardTitle: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  gaugeFoot: { fontSize: 12, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary, textAlign: 'center' },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  goalName: { fontSize: 15, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  goalAmounts: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary },
  goalMeta: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim },
  goalNeed: { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', marginTop: 2 },
  saveGoalBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1,
    borderColor: colors.teal, backgroundColor: colors.tealDim, borderRadius: 10, paddingVertical: 9,
  },
  saveGoalBtnText: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 40, paddingHorizontal: 12 },
  emptyIcon: { width: 60, height: 60, borderRadius: 20, backgroundColor: colors.tealDim, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  foot: { fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim, lineHeight: 16, paddingHorizontal: 4 },
  primaryBtn: { backgroundColor: colors.teal, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 22, alignItems: 'center', alignSelf: 'stretch' },
  primaryBtnText: { color: '#fff', fontSize: 14, fontFamily: 'PlusJakartaSans_700Bold' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    maxHeight: '88%', backgroundColor: colors.bgCard, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    paddingHorizontal: 18, paddingTop: 18, paddingBottom: 24, gap: 8,
  },
  sheetTitle: { fontSize: 16, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, marginBottom: 4 },
  hint: { fontSize: 12, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary },
  label: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary, marginTop: 10, marginBottom: 5 },
  input: {
    backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 14.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { backgroundColor: colors.tealDim, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 7 },
  chipText: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  colorDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: 'transparent' },
  colorDotOn: { borderColor: colors.textPrimary },
  contribRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 7 },
  contribText: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary },
  deleteBtn: { alignItems: 'center', paddingVertical: 14 },
  deleteBtnText: { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.red },
});
