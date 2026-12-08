import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, Line, Circle } from 'react-native-svg';
import { C, mono } from './theme';

const polar = (cx: number, cy: number, r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
};
const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const s = polar(cx, cy, r, a0);
  const e = polar(cx, cy, r, a1);
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${e.x} ${e.y}`;
};

interface Props {
  size: number;
  value: number;
  max: number;
  unit: string;
  label: string;
  /** cores do degradê do arco */
  colors?: [string, string];
  /** ponto (em valor) onde começa a faixa vermelha */
  redline?: number;
  ticks?: number;
  decimals?: number;
  big?: boolean;
}

const START = -135;
const END = 135;

export function Gauge({ size, value, max, unit, label, colors = [C.cyan, C.blue], redline, ticks = 8, decimals = 0, big }: Props) {
  const cx = size / 2;
  const cy = size / 2;
  const stroke = size * 0.07;
  const r = size / 2 - stroke - 6;
  const f = Math.max(0, Math.min(1, value / max));
  const ang = START + (END - START) * f;
  const hot = redline != null && value >= redline;
  const tip = polar(cx, cy, r, ang);
  const id = `g${label}`;
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${label}: ${value.toFixed(decimals)} ${unit}`}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={hot ? C.red : colors[0]} />
            <Stop offset="1" stopColor={hot ? C.orange : colors[1]} />
          </LinearGradient>
        </Defs>
        <Path d={arc(cx, cy, r, START, END)} stroke={C.line} strokeWidth={stroke} strokeLinecap="round" fill="none" />
        {redline != null && (
          <Path d={arc(cx, cy, r, START + (END - START) * (redline / max), END)} stroke={C.red} strokeOpacity={0.35} strokeWidth={stroke} strokeLinecap="round" fill="none" />
        )}
        {f > 0.004 && <Path d={arc(cx, cy, r, START, ang)} stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round" fill="none" />}
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const a = START + ((END - START) * i) / ticks;
          const p1 = polar(cx, cy, r - stroke * 0.9, a);
          const p2 = polar(cx, cy, r - stroke * 1.5, a);
          return <Line key={i} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={C.dim} strokeWidth={1.5} />;
        })}
        <Circle cx={tip.x} cy={tip.y} r={stroke * 0.28} fill="#fff" />
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={[{ color: hot ? C.red : C.text, fontSize: size * (big ? 0.27 : 0.2), fontWeight: '800' }, mono]}>
          {value.toFixed(decimals)}
        </Text>
        <Text style={{ color: C.dim, fontSize: size * 0.065, fontWeight: '600', letterSpacing: 1 }}>{unit}</Text>
        <Text style={{ color: C.dim, fontSize: size * 0.05, marginTop: 2, letterSpacing: 2 }}>{label}</Text>
      </View>
    </View>
  );
}
