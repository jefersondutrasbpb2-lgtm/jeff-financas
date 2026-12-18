import React, { useState } from 'react';
import { GestureResponderEvent, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { colors } from '../../constants/theme';

export interface LinePoint {
  label: string;
  a: number;
  b: number;
}

interface LineChartProps {
  data: LinePoint[];
  colorA?: string;
  colorB?: string;
  height?: number;
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
}

const PAD = { top: 12, right: 10, bottom: 24, left: 38 };

function niceMax(v: number): number {
  if (v <= 0) return 100;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

function compact(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1).replace('.', ',')}k`;
  return String(Math.round(v));
}

// Curva suave (Catmull-Rom -> Bézier) passando por todos os pontos.
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

export function LineChart({
  data, colorA = colors.teal, colorB = colors.red, height = 180, selectedIndex = null, onSelect,
}: LineChartProps) {
  const [width, setWidth] = useState(0);
  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const innerH = height - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(...data.flatMap((d) => [d.a, d.b]), 0));
  const x = (i: number) => PAD.left + (data.length > 1 ? (i / (data.length - 1)) * innerW : innerW / 2);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;

  const ptsA = data.map((d, i) => ({ x: x(i), y: y(d.a) }));
  const ptsB = data.map((d, i) => ({ x: x(i), y: y(d.b) }));
  const lineA = smoothPath(ptsA);
  const lineB = smoothPath(ptsB);
  const baseY = PAD.top + innerH;
  const area = (line: string, pts: { x: number }[]) =>
    pts.length ? `${line} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z` : '';

  const handlePress = (e: GestureResponderEvent) => {
    if (!onSelect || data.length === 0) return;
    const rel = (e.nativeEvent.locationX - PAD.left) / innerW;
    onSelect(Math.min(Math.max(Math.round(rel * (data.length - 1)), 0), data.length - 1));
  };

  const ticks = [0, 0.5, 1].map((f) => f * max);

  return (
    <Pressable onPress={handlePress} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="gradA" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colorA} stopOpacity={0.22} />
                <Stop offset="1" stopColor={colorA} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="gradB" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colorB} stopOpacity={0.16} />
                <Stop offset="1" stopColor={colorB} stopOpacity={0} />
              </LinearGradient>
            </Defs>

            {ticks.map((t) => (
              <React.Fragment key={t}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={colors.border} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={y(t) + 3.5} fontSize={9.5} fontFamily="PlusJakartaSans_500Medium" fill={colors.textDim} textAnchor="end">
                  {compact(t)}
                </SvgText>
              </React.Fragment>
            ))}

            <Path d={area(lineA, ptsA)} fill="url(#gradA)" />
            <Path d={area(lineB, ptsB)} fill="url(#gradB)" />
            <Path d={lineA} stroke={colorA} strokeWidth={2.2} fill="none" strokeLinecap="round" />
            <Path d={lineB} stroke={colorB} strokeWidth={2.2} fill="none" strokeLinecap="round" />

            {selectedIndex !== null && data[selectedIndex] && (
              <>
                <Line x1={x(selectedIndex)} x2={x(selectedIndex)} y1={PAD.top} y2={baseY} stroke={colors.textInactive} strokeWidth={1} strokeDasharray="3 3" />
                <Circle cx={x(selectedIndex)} cy={y(data[selectedIndex].a)} r={4.5} fill="#fff" stroke={colorA} strokeWidth={2} />
                <Circle cx={x(selectedIndex)} cy={y(data[selectedIndex].b)} r={4.5} fill="#fff" stroke={colorB} strokeWidth={2} />
              </>
            )}

            {data.map((d, i) => (
              <SvgText
                key={d.label}
                x={x(i)}
                y={height - 7}
                fontSize={9.5}
                textAnchor="middle"
                fontFamily={i === selectedIndex ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium'}
                fill={i === selectedIndex ? colors.textPrimary : colors.textDim}
              >
                {d.label}
              </SvgText>
            ))}
          </Svg>
        )}
      </View>
    </Pressable>
  );
}
