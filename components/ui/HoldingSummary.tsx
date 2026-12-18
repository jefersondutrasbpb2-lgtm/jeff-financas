import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, shadows } from '../../constants/theme';
import { formatBRL, formatPct } from '../../lib/formatters';
import type { HoldingBreakdown } from '../../lib/finance';

function Line({ label, value, color, bold, hint }: { label: string; value: string; color?: string; bold?: boolean; hint?: string }) {
  return (
    <View style={styles.line}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, bold && styles.bold]}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Text style={[styles.value, bold && styles.boldValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

export function HoldingSummary({ b }: { b: HoldingBreakdown }) {
  const up = b.gain >= 0;
  const netUp = b.netGain >= 0;
  const qty = b.quantity.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Resumo da posição</Text>
      <Line label="Quantidade de cotas" value={qty} />
      <Line label="Valor aplicado" value={formatBRL(b.invested)} />
      <Line label="Valorização" value={`${up ? '+' : '−'} ${formatBRL(Math.abs(b.gain))}`} color={up ? colors.teal : colors.red} />
      <Line label="Valorização (%)" value={formatPct(b.gainPct)} color={up ? colors.teal : colors.red} />
      <View style={styles.sep} />
      <Line label="Total bruto" value={formatBRL(b.gross)} bold />
      <Line
        label="Impostos e taxas"
        value={b.taxes > 0 ? `− ${formatBRL(b.taxes)}` : formatBRL(0)}
        color={b.taxes > 0 ? colors.red : undefined}
        hint={b.taxes > 0 ? undefined : 'informe abaixo para ver o líquido'}
      />
      <View style={styles.sep} />
      <Line label="Total líquido" value={formatBRL(b.net)} bold />
      {b.taxes > 0 && (
        <Line label="Resultado líquido" value={`${netUp ? '+' : '−'} ${formatBRL(Math.abs(b.netGain))} (${formatPct(b.netGainPct)})`} color={netUp ? colors.teal : colors.red} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgCard, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10, marginBottom: 18, ...shadows.card },
  title: { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontSize: 12.5, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary },
  hint: { fontSize: 10.5, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textDim, marginTop: 1 },
  value: { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary },
  bold: { fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary },
  boldValue: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 15 },
  sep: { height: 1, backgroundColor: colors.border },
});
