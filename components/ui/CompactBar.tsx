import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/theme';

interface CompactBarProps {
  label: string;
  /** Largura preenchida em %, já limitada a 0–100 pela barra. */
  pct: number;
  color: string;
  valueText: string;
  pctText?: string;
  dotColor?: string;
}

export function CompactBar({ label, pct, color, valueText, pctText, dotColor }: CompactBarProps) {
  return (
    <View style={styles.row}>
      <View style={styles.labelWrap}>
        {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
        <Text style={styles.label} numberOfLines={1}>{label}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.min(Math.max(pct, 0), 100)}%`, backgroundColor: color }]} />
        {pctText ? <Text style={styles.pctText}>{pctText}</Text> : null}
      </View>
      <Text style={styles.value} numberOfLines={1}>{valueText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  labelWrap: { width: '32%', flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { flex: 1, fontSize: 12, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary },
  track: {
    flex: 1, height: 18, borderRadius: 9, backgroundColor: colors.bgElevated,
    borderWidth: 1, borderColor: colors.border, overflow: 'hidden', justifyContent: 'center',
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 9, opacity: 0.9 },
  pctText: {
    textAlign: 'center', fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary,
  },
  value: { width: 78, textAlign: 'right', fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textSecondary },
});
