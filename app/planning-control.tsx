import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../components/icons/Icon';
import { MonthSelector } from '../components/ui/MonthSelector';
import { colors } from '../constants/theme';
import { billKey, sumPartials, useBillPartials, useBillPayments, usePaymentTxIds } from '../lib/billPayments';
import { useBillEstimates } from '../lib/billEstimates';
import { useCreditCards } from '../lib/creditCards';
import { getClosingBalance, monthKey, monthLabel, previousMonthKey } from '../lib/finance';
import { formatBRL, parseAmountInput } from '../lib/formatters';
import { addMonths, getBillsDueInMonth, todayStr } from '../lib/planning';
import { buildControlTable, rowStats, type ControlRow, type ControlSection } from '../lib/planningControl';
import { mergePlannedIncomes, useIncomeSummaries } from '../lib/incomePlans';
import { useCategories, useCategoryMutations, useOpeningBalances, usePlannedIncomes, useTransactions } from '../lib/queries';

const NAME_W = 136;
const ROW_H = 42;
const COLS = [
  { key: 'planned', label: 'Planejado', w: 108 },
  { key: 'pct', label: '%', w: 54 },
  { key: 'min', label: 'Mín', w: 80 },
  { key: 'avg', label: 'Média', w: 80 },
  { key: 'max', label: 'Máx', w: 80 },
] as const;
const MONTH_W = 88;

const SECTION_COLOR: Record<string, string> = {
  income: colors.teal, expense: '#F97316', savings: colors.savings, business: colors.textSecondary, cards: colors.purple,
};

const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const shortMonth = (key: string) => `${MONTH_SHORT[Number(key.slice(5, 7)) - 1]}/${key.slice(2, 4)}`;
const cell = (v: number | null | undefined) => (v === null || v === undefined || Math.round(v * 100) === 0 ? '—' : formatBRL(v));

export default function PlanningControlScreen() {
  const router = useRouter();
  const { data: transactions = [] } = useTransactions();
  const { data: categories = [] } = useCategories();
  const excludeIds = usePaymentTxIds();
  const { data: plannedBase = {} } = usePlannedIncomes();
  const incomeSummaries = useIncomeSummaries();
  const plannedIncomes = React.useMemo(() => mergePlannedIncomes(plannedBase, incomeSummaries), [plannedBase, incomeSummaries]);
  const { updateCategory } = useCategoryMutations();
  const { data: openingBalances = {} } = useOpeningBalances();
  const { data: cards = [] } = useCreditCards();
  const { data: billPayments = [] } = useBillPayments();
  const { data: billEstimates = {} } = useBillEstimates();
  const { data: partialRows = [] } = useBillPartials();

  const currentKey = monthKey(new Date());
  const [viewedKey, setViewedKey] = useState(currentKey);
  const [editing, setEditing] = useState<ControlRow | null>(null);
  const [input, setInput] = useState('');

  const table = useMemo(
    () => buildControlTable({ transactions, categories, excludeIds, viewedKey, plannedIncome: plannedIncomes[viewedKey] ?? null }),
    [transactions, categories, excludeIds, viewedKey, plannedIncomes]
  );

  // Faturas dos cartões por mês de vencimento (informativo: já estão nas despesas pelas compras).
  const sections = useMemo<ControlSection[]>(() => {
    if (cards.length === 0) return table.sections;
    const paid = new Set(billPayments.map((p) => billKey(p.card_id, p.due_date)));
    const partials = sumPartials(partialRows);
    const today = todayStr();
    const perMonth = table.monthKeys.map((k) => getBillsDueInMonth(cards, k, transactions, today, paid, billEstimates, partials));
    const rows: ControlRow[] = cards.map((c) => {
      const months = perMonth.map((bills) => bills.filter((b) => b.card.id === c.id).reduce((s, b) => s + b.total, 0));
      return { id: `card-${c.id}`, kind: 'item', label: c.name, color: c.color, planned: months[3] > 0 ? months[3] : null, months };
    });
    const total: ControlRow = {
      id: 'cards-total', kind: 'total', label: 'Total de faturas',
      planned: rows.some((r) => r.planned) ? rows.reduce((s, r) => s + (r.planned ?? 0), 0) : null,
      months: [0, 1, 2, 3].map((i) => rows.reduce((s, r) => s + r.months[i], 0)),
    };
    return [...table.sections, { id: 'cards', title: 'Cartões de crédito (faturas)', rows: [...rows, total] }];
  }, [table, cards, billPayments, billEstimates, partialRows, transactions]);

  const accumulated = getClosingBalance(transactions, openingBalances, viewedKey);
  const monthBalance = table.balance.months[3];
  const expenseTotalPlanned = table.sections.find((s) => s.id === 'expense')?.rows.find((r) => r.kind === 'total')?.planned ?? 0;
  const tableWidth = COLS.reduce((s, c) => s + c.w, 0) + MONTH_W * 4;
  const lastIdx = 3;

  const startEdit = (row: ControlRow) => {
    if (!row.categoryId) return;
    setEditing(row);
    setInput(row.planned ? String(row.planned).replace('.', ',') : '');
  };

  const save = () => {
    if (!editing?.categoryId) return;
    const value = input.trim() === '' ? 0 : parseAmountInput(input);
    if (!Number.isFinite(value) || value < 0) return;
    updateCategory.mutate(
      { id: editing.categoryId, monthly_limit: value },
      { onSuccess: () => setEditing(null), onError: (e) => Alert.alert('Erro', e.message) }
    );
  };

  const editingStats = editing ? rowStats(editing.months) : null;

  const renderRowCells = (row: ControlRow, sectionId: string) => {
    const stats = rowStats(row.months);
    const over = row.planned !== null && row.planned > 0 && row.months[lastIdx] > row.planned && sectionId !== 'income';
    const bold = row.kind !== 'item';
    const real = row.months[lastIdx];
    const done = row.kind === 'item' && sectionId !== 'cards' && row.planned !== null && row.planned > 0 && real >= row.planned && !over;
    const pct = row.planned && expenseTotalPlanned > 0 && sectionId === 'expense' ? (row.planned / expenseTotalPlanned) * 100 : null;
    const txt = [styles.cellText, bold && styles.cellBold];
    return (
      <View style={[styles.row, bold && styles.rowStrong]}>
        <Pressable
          disabled={!row.categoryId}
          onPress={() => startEdit(row)}
          style={[styles.cell, { width: COLS[0].w }]}
        >
          <Text numberOfLines={1} style={[...txt, row.categoryId && styles.editable]}>
            {done ? <Text style={{ color: colors.teal }}>✓ </Text> : null}{cell(row.planned)}
          </Text>
        </Pressable>
        <View style={[styles.cell, { width: COLS[1].w }]}>
          <Text style={txt}>{pct === null ? '—' : `${pct.toFixed(0)}%`}</Text>
        </View>
        <View style={[styles.cell, { width: COLS[2].w }]}><Text style={txt}>{cell(stats?.min)}</Text></View>
        <View style={[styles.cell, { width: COLS[3].w }]}><Text style={txt}>{cell(stats?.avg)}</Text></View>
        <View style={[styles.cell, { width: COLS[4].w }]}><Text style={txt}>{cell(stats?.max)}</Text></View>
        {row.months.map((v, i) => (
          <View key={i} style={[styles.cell, { width: MONTH_W }, i === lastIdx && styles.cellCurrent]}>
            <Text style={[...txt, i === lastIdx && over && { color: colors.red }]}>{cell(v)}</Text>
          </View>
        ))}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.closeBtn}>
          <Icon name="close" size={17} color={colors.textSecondary} />
        </Pressable>
        <Text style={styles.title}>Planejamento e Controle</Text>
        <View style={{ width: 36 }} />
      </View>

      <MonthSelector
        label={monthLabel(viewedKey)}
        onPrev={() => setViewedKey((k) => previousMonthKey(k))}
        onNext={() => setViewedKey((k) => addMonths(k, 1))}
        nextDisabled={viewedKey >= addMonths(currentKey, 12)}
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.sumRow}>
          <View style={styles.sumCard}>
            <Text style={styles.sumLabel}>Saldo mensal</Text>
            <Text style={[styles.sumValue, { color: monthBalance < 0 ? colors.red : colors.teal }]}>{formatBRL(monthBalance)}</Text>
          </View>
          <View style={styles.sumCard}>
            <Text style={styles.sumLabel}>Saldo acumulado</Text>
            <Text style={[styles.sumValue, { color: accumulated < 0 ? colors.red : colors.textPrimary }]}>{formatBRL(accumulated)}</Text>
          </View>
        </View>
        <Text style={styles.intro}>
          Toque num valor planejado para ajustar o limite da categoria. ✓ = planejado atingido sem estourar. Mín, média e máx são dos 3 meses antes de{' '}
          {monthLabel(viewedKey)}.
        </Text>
        <View style={styles.tableWrap}>
          {/* Coluna fixa com os nomes */}
          <View style={{ width: NAME_W }}>
            <View style={[styles.row, styles.headRow]}>
              <View style={[styles.cell, { width: NAME_W, alignItems: 'flex-start' }]}>
                <Text style={styles.headText}>Categoria</Text>
              </View>
            </View>
            {sections.map((s) => (
              <View key={s.id}>
                <View style={[styles.row, styles.sectionRow, { backgroundColor: SECTION_COLOR[s.id] }]}>
                  <View style={[styles.cell, { width: NAME_W, alignItems: 'flex-start' }]}>
                    <Text style={styles.sectionText} numberOfLines={1}>{s.title}</Text>
                  </View>
                </View>
                {s.rows.map((r) => (
                  <View key={r.id} style={[styles.row, r.kind !== 'item' && styles.rowStrong]}>
                    <View style={[styles.cell, { width: NAME_W, alignItems: 'center', flexDirection: 'row', gap: 6 }]}>
                      {r.color && r.kind === 'item' ? <View style={[styles.dot, { backgroundColor: r.color }]} /> : null}
                      <Text style={[styles.nameText, r.kind !== 'item' && styles.cellBold, r.kind === 'item' && { marginLeft: r.color ? 0 : 14 }]} numberOfLines={2}>
                        {r.label}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ))}
            <View style={[styles.row, styles.balanceRow]}>
              <View style={[styles.cell, { width: NAME_W, alignItems: 'flex-start' }]}>
                <Text style={[styles.nameText, styles.cellBold]}>Saldo mensal</Text>
              </View>
            </View>
          </View>

          {/* Colunas de valores, com rolagem horizontal */}
          <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
            <View style={{ width: tableWidth }}>
              <View style={[styles.row, styles.headRow]}>
                {COLS.map((c) => (
                  <View key={c.key} style={[styles.cell, { width: c.w }]}><Text style={styles.headText}>{c.label}</Text></View>
                ))}
                {table.monthKeys.map((k, i) => (
                  <View key={k} style={[styles.cell, { width: MONTH_W }, i === lastIdx && styles.cellCurrent]}>
                    <Text style={[styles.headText, i === lastIdx && { color: colors.teal }]}>{shortMonth(k)}</Text>
                  </View>
                ))}
              </View>
              {sections.map((s) => (
                <View key={s.id}>
                  <View style={[styles.row, styles.sectionRow, { backgroundColor: SECTION_COLOR[s.id] }]}>
                    {(() => {
                      const t = s.rows.find((r) => r.kind === 'total');
                      return (
                        <>
                          <View style={[styles.cell, { width: COLS[0].w }]}><Text style={styles.bandText}>{cell(t?.planned)}</Text></View>
                          {COLS.slice(1).map((c) => <View key={c.key} style={{ width: c.w }} />)}
                          {(t?.months ?? [0, 0, 0, 0]).map((v, i) => (
                            <View key={i} style={[styles.cell, { width: MONTH_W }]}><Text style={styles.bandText}>{cell(v)}</Text></View>
                          ))}
                        </>
                      );
                    })()}
                  </View>
                  {s.rows.map((r) => (
                    <React.Fragment key={r.id}>{renderRowCells(r, s.id)}</React.Fragment>
                  ))}
                </View>
              ))}
              <View style={[styles.row, styles.balanceRow]}>
                <View style={[styles.cell, { width: COLS[0].w }]}>
                  <Text style={[styles.cellText, styles.cellBold]}>{cell(table.balance.planned)}</Text>
                </View>
                {COLS.slice(1).map((c) => <View key={c.key} style={{ width: c.w }} />)}
                {table.balance.months.map((v, i) => (
                  <View key={i} style={[styles.cell, { width: MONTH_W }, i === lastIdx && styles.cellCurrent]}>
                    <Text style={[styles.cellText, styles.cellBold, { color: v < 0 ? colors.red : colors.textPrimary }]}>
                      {Math.round(v * 100) === 0 ? '—' : formatBRL(v)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </ScrollView>
        </View>
        <Text style={styles.foot}>
          Saldo mensal = receitas − despesas pessoais − reservas. Trabalho e negócios ficam fora. Pagamentos de fatura não
          entram (as compras do cartão já estão nas categorias). A renda planejada vem da aba Planejamento.
        </Text>
      </ScrollView>

      <Modal visible={!!editing} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <Pressable style={styles.overlay} onPress={() => setEditing(null)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Planejado para {editing?.label}</Text>
          <Text style={styles.sheetHint}>Valor mensal que você quer gastar nesta categoria.</Text>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="0,00"
            placeholderTextColor={colors.textDim}
            keyboardType="decimal-pad"
            autoFocus
          />
          {editingStats && (
            <View style={styles.suggestRow}>
              {[
                { label: 'Média', v: editingStats.avg },
                { label: 'Máx', v: editingStats.max },
              ].map((s) => (
                <Pressable key={s.label} onPress={() => setInput(String(Math.round(s.v)))} style={styles.suggestChip}>
                  <Text style={styles.suggestText}>Usar {s.label.toLowerCase()} · {formatBRL(Math.round(s.v))}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Pressable onPress={save} disabled={updateCategory.isPending} style={[styles.saveBtn, updateCategory.isPending && { opacity: 0.5 }]}>
            <Text style={styles.saveBtnText}>{updateCategory.isPending ? 'Salvando…' : 'Salvar'}</Text>
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12 },
  closeBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1,
    borderColor: colors.border, alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 16, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  intro: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, lineHeight: 17, paddingHorizontal: 18, marginBottom: 10 },
  tableWrap: {
    flexDirection: 'row', marginHorizontal: 12, alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: colors.bgCard, borderRadius: 14,
    borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
  },
  row: { height: ROW_H, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  rowStrong: { backgroundColor: colors.bgElevated },
  headRow: { backgroundColor: colors.bgElevated },
  sectionRow: { height: 30, backgroundColor: colors.tealDim },
  balanceRow: { backgroundColor: colors.bgElevated, borderBottomWidth: 0 },
  cell: { height: '100%', paddingHorizontal: 8, justifyContent: 'center', alignItems: 'flex-end' },
  cellCurrent: { backgroundColor: 'rgba(0,184,148,0.05)' },
  cellText: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textPrimary },
  cellBold: { fontFamily: 'PlusJakartaSans_800ExtraBold' },
  editable: { color: colors.teal, textDecorationLine: 'underline' },
  nameText: { flex: 1, fontSize: 11.5, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary },
  headText: { fontSize: 10.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textDim, textTransform: 'uppercase' },
  sectionText: { fontSize: 11, fontFamily: 'PlusJakartaSans_800ExtraBold', color: '#fff', textTransform: 'uppercase' },
  bandText: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_800ExtraBold', color: '#fff' },
  sumRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, marginBottom: 12 },
  sumCard: { flex: 1, backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 4 },
  sumLabel: { fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textDim, letterSpacing: 0.6, textTransform: 'uppercase' },
  sumValue: { fontSize: 15, fontFamily: 'PlusJakartaSans_800ExtraBold' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  foot: { fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim, lineHeight: 16, paddingHorizontal: 18, marginTop: 12 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: colors.bgCard, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    paddingHorizontal: 18, paddingTop: 18, paddingBottom: 28, gap: 10,
  },
  sheetTitle: { fontSize: 15, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  sheetHint: { fontSize: 12, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary },
  input: {
    backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary,
  },
  suggestRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  suggestChip: { backgroundColor: colors.tealDim, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 7 },
  suggestText: { fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.teal },
  saveBtn: { backgroundColor: colors.teal, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  saveBtnText: { color: '#fff', fontSize: 14, fontFamily: 'PlusJakartaSans_700Bold' },
});
