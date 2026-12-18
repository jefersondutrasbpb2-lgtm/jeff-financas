import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/theme';
import { getHoldingBreakdown } from '../../lib/finance';
import { parseAmountInput } from '../../lib/formatters';
import type { DbHolding } from '../../lib/queries';
import { FormField } from './FormField';
import { HoldingSummary } from './HoldingSummary';

export interface HoldingValues {
  quantity: number;
  avg_price: number;
  current_price: number;
  taxes_fees: number;
}

type Mode = 'totals' | 'price';

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
const fmt = (n: number, dec = 2) => (Number.isFinite(n) && n !== 0 ? String(Number(n.toFixed(dec))).replace('.', ',') : '');
const parse = (s: string) => (s.trim() === '' ? NaN : parseAmountInput(s));

interface Props {
  type: DbHolding['type'];
  initial?: { quantity: number; avg_price: number; current_price: number; taxes_fees?: number | null };
  onChange: (values: HoldingValues | null) => void;
}

/**
 * Campos de valores da posição. Dois jeitos de informar:
 *  - "Como no app do banco": cotas, valor aplicado, total bruto e impostos/taxas (o app calcula os preços);
 *  - "Por preço": cotas, preço médio e preço atual (bom para ações).
 */
export function HoldingValueInputs({ type, initial, onChange }: Props) {
  const [mode, setMode] = useState<Mode>(type === 'fixed_income' ? 'totals' : 'price');
  const touchedMode = useRef(false);
  const [qty, setQty] = useState(initial ? fmt(initial.quantity, 8) : '');
  const [avg, setAvg] = useState(initial ? fmt(initial.avg_price, 4) : '');
  const [cur, setCur] = useState(initial ? fmt(initial.current_price, 4) : '');
  const [invested, setInvested] = useState(initial ? fmt(initial.quantity * initial.avg_price) : '');
  const [gross, setGross] = useState(initial ? fmt(initial.quantity * initial.current_price) : '');
  const [taxes, setTaxes] = useState(initial?.taxes_fees ? fmt(Number(initial.taxes_fees)) : '');

  // Renda fixa costuma ser informada pelos totais; troca sozinho enquanto o usuário não escolheu.
  useEffect(() => {
    if (!touchedMode.current) setMode(type === 'fixed_income' ? 'totals' : 'price');
  }, [type]);

  const switchMode = (next: Mode) => {
    touchedMode.current = true;
    if (next === mode) return;
    const q = parse(qty);
    if (next === 'totals') {
      const a = parse(avg), c = parse(cur);
      if (q > 0 && a > 0) setInvested(fmt(q * a));
      if (q > 0 && c > 0) setGross(fmt(q * c));
    } else {
      const i = parse(invested), g = parse(gross);
      if (q > 0 && i > 0) setAvg(fmt(i / q, 4));
      if (q > 0 && g > 0) setCur(fmt(g / q, 4));
    }
    setMode(next);
  };

  const values = useMemo<HoldingValues | null>(() => {
    const q = parse(qty);
    const t = taxes.trim() === '' ? 0 : parse(taxes);
    if (!(q > 0) || !Number.isFinite(t) || t < 0) return null;
    let a: number, c: number;
    if (mode === 'totals') {
      const i = parse(invested), g = parse(gross);
      if (!(i > 0) || !(g > 0)) return null;
      a = r4(i / q);
      c = r4(g / q);
    } else {
      a = parse(avg);
      c = parse(cur);
      if (!(a > 0) || !(c > 0)) return null;
    }
    return { quantity: q, avg_price: a, current_price: c, taxes_fees: t };
  }, [mode, qty, avg, cur, invested, gross, taxes]);

  useEffect(() => { onChange(values); }, [values, onChange]);

  const breakdown = getHoldingBreakdown(values ?? { quantity: 0, avg_price: 0, current_price: 0, taxes_fees: 0 });

  return (
    <View>
      <View style={styles.modeRow}>
        {([
          ['totals', 'Como no app do banco'],
          ['price', 'Por preço da cota'],
        ] as const).map(([m, label]) => (
          <Pressable key={m} onPress={() => switchMode(m)} style={[styles.modeChip, mode === m && styles.modeChipOn]}>
            <Text style={[styles.modeText, mode === m && styles.modeTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <HoldingSummary b={breakdown} />

      <FormField label="Quantidade de cotas" placeholder="0" keyboardType="decimal-pad" value={qty} onChangeText={setQty} />
      {mode === 'totals' ? (
        <>
          <FormField label="Valor aplicado (R$)" placeholder="0,00" keyboardType="decimal-pad" value={invested} onChangeText={setInvested} />
          <FormField label="Total bruto (R$)" placeholder="0,00" keyboardType="decimal-pad" value={gross} onChangeText={setGross} />
        </>
      ) : (
        <>
          <FormField label="Preço médio (R$)" placeholder="0,00" keyboardType="decimal-pad" value={avg} onChangeText={setAvg} />
          <FormField label="Preço atual (R$)" placeholder="0,00" keyboardType="decimal-pad" value={cur} onChangeText={setCur} />
        </>
      )}
      <FormField label="Impostos e taxas da bolsa (R$) — opcional" placeholder="0,00" keyboardType="decimal-pad" value={taxes} onChangeText={setTaxes} />
      <Text style={styles.hint}>
        {mode === 'totals'
          ? 'Copie do app do banco: valorização e total líquido o app calcula sozinho. Impostos e taxas = total bruto − total líquido.'
          : 'Informe o preço médio pago e o preço atual de cada cota.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  modeChip: { backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  modeChipOn: { backgroundColor: colors.tealDim, borderColor: colors.teal },
  modeText: { fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary },
  modeTextOn: { color: colors.teal },
  hint: { fontSize: 11, color: colors.textDim, marginTop: -8, marginBottom: 16, lineHeight: 16 },
});
