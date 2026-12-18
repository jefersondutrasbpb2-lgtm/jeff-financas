import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { colors } from '../../constants/theme';

interface GaugeChartProps {
  /** 0–100 */
  pct: number;
  color: string;
  width?: number;
  centerLabel?: string;
  caption?: string;
}

// Medidor em meia-lua (0% à esquerda, 100% à direita).
export function GaugeChart({ pct, color, width = 220, centerLabel, caption }: GaugeChartProps) {
  const stroke = 16;
  const r = (width - stroke) / 2;
  const cx = width / 2;
  const cy = r + stroke / 2;
  const height = cy + 26;
  const p = Math.min(Math.max(pct, 0), 100) / 100;
  const point = (f: number) => {
    const a = Math.PI * (1 - f);
    return { x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) };
  };
  const start = point(0);
  const end = point(p);
  const full = point(1);

  return (
    <View style={{ width, height: height + 8, alignItems: 'center' }}>
      <Svg width={width} height={height}>
        <Path d={`M ${start.x} ${start.y} A ${r} ${r} 0 0 1 ${full.x} ${full.y}`} stroke={colors.border} strokeWidth={stroke} fill="none" strokeLinecap="round" />
        {p > 0 && (
          <Path d={`M ${start.x} ${start.y} A ${r} ${r} 0 0 1 ${end.x} ${end.y}`} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" />
        )}
        <SvgText x={start.x - stroke / 2} y={height - 4} fontSize={10} fontFamily="PlusJakartaSans_500Medium" fill={colors.textDim} textAnchor="start">0%</SvgText>
        <SvgText x={full.x + stroke / 2} y={height - 4} fontSize={10} fontFamily="PlusJakartaSans_500Medium" fill={colors.textDim} textAnchor="end">100%</SvgText>
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text style={styles.value}>{centerLabel ?? `${Math.round(pct)}%`}</Text>
        {caption ? <Text style={styles.caption}>{caption}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', bottom: 22, alignItems: 'center' },
  value: { fontSize: 30, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, letterSpacing: -0.8 },
  caption: { fontSize: 11, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary },
});
