import React, { useState } from 'react';
import { View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '../../constants/theme';

export interface Bar {
  label: string;
  value: number;
  color: string;
  /** Texto abaixo do valor (ex.: "45%"). */
  sub?: string;
}

function compactBRL(v: number): string {
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(1).replace('.', ',')} mi`;
  if (v >= 1000) return `R$ ${(v / 1000).toFixed(1).replace('.', ',')} mil`;
  return `R$ ${Math.round(v)}`;
}

export function BarChart({ data, height = 170 }: { data: Bar[]; height?: number }) {
  const [width, setWidth] = useState(0);
  const top = 30;
  const bottom = 34;
  const innerH = height - top - bottom;
  const max = Math.max(...data.map((d) => d.value), 1);
  const slot = width / Math.max(data.length, 1);
  const barW = Math.min(slot * 0.55, 56);

  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={height}>
          <Line x1={0} x2={width} y1={top + innerH} y2={top + innerH} stroke={colors.border} strokeWidth={1} />
          {data.map((d, i) => {
            const h = Math.max((d.value / max) * innerH, d.value > 0 ? 3 : 0);
            const x = slot * i + slot / 2;
            return (
              <React.Fragment key={d.label}>
                <Rect x={x - barW / 2} y={top + innerH - h} width={barW} height={h} rx={6} fill={d.color} />
                <SvgText x={x} y={top + innerH - h - 15} fontSize={10.5} fontFamily="PlusJakartaSans_700Bold" fill={colors.textPrimary} textAnchor="middle">
                  {compactBRL(d.value)}
                </SvgText>
                {d.sub ? (
                  <SvgText x={x} y={top + innerH - h - 4} fontSize={9.5} fontFamily="PlusJakartaSans_500Medium" fill={colors.textDim} textAnchor="middle">
                    {d.sub}
                  </SvgText>
                ) : null}
                <SvgText x={x} y={height - 12} fontSize={10.5} fontFamily="PlusJakartaSans_600SemiBold" fill={colors.textSecondary} textAnchor="middle">
                  {d.label}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
      )}
    </View>
  );
}
