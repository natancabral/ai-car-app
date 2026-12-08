import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { t } from '../i18n';
import { C, mono } from './theme';

/** Pedal do acelerador: barra vertical com a posição da borboleta (TPS). */
export function Pedal({ value, height = 190 }: { value: number; height?: number }) {
  const v = Math.max(0, Math.min(100, value));
  const w = 54;
  const fill = (height * v) / 100;
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={w} height={height}>
        <Defs>
          <LinearGradient id="pedal" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor={C.green} />
            <Stop offset="0.6" stopColor={C.amber} />
            <Stop offset="1" stopColor={C.red} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={height} rx={14} fill={C.card2} stroke={C.line} />
        <Rect x={4} y={height - fill + 4} width={w - 8} height={Math.max(0, fill - 8)} rx={10} fill="url(#pedal)" />
        {[25, 50, 75].map((p) => (
          <Rect key={p} x={w - 12} y={height - (height * p) / 100} width={8} height={1.5} fill={C.bg} opacity={0.7} />
        ))}
      </Svg>
      <Text style={[{ color: C.text, fontSize: 22, fontWeight: '800', marginTop: 8 }, mono]}>{v.toFixed(0)}%</Text>
      <Text style={{ color: C.dim, fontSize: 11, letterSpacing: 2 }}>{t('accel.throttle')}</Text>
    </View>
  );
}

/** Medidor de aceleração longitudinal em G (centro = zero; direita acelera, esquerda freia). */
export function GMeter({ accel, range = 0.5 }: { accel: number; range?: number }) {
  const g = accel / 9.81;
  const f = Math.max(-1, Math.min(1, g / range));
  const color = f >= 0 ? C.cyan : C.red;
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ color: C.dim, fontSize: 11, letterSpacing: 2 }}>{t('accel.gforce')}</Text>
        <Text style={[{ color, fontSize: 22, fontWeight: '800' }, mono]}>
          {g >= 0 ? '+' : ''}
          {g.toFixed(2)} g
        </Text>
      </View>
      <View style={{ height: 14, borderRadius: 7, backgroundColor: C.card2, borderWidth: 1, borderColor: C.line, marginTop: 8, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: '50%', width: 1, top: 0, bottom: 0, backgroundColor: C.dim }} />
        <View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            backgroundColor: color,
            borderRadius: 7,
            left: f >= 0 ? '50%' : `${50 + f * 50}%`,
            width: `${Math.abs(f) * 50}%`,
          }}
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ color: C.dim, fontSize: 10 }}>{t('accel.braking')}</Text>
        <Text style={{ color: C.dim, fontSize: 10 }}>{t('accel.accelerating')}</Text>
      </View>
    </View>
  );
}

/** Mini-gráfico (sparkline) da velocidade recente. */
export function Spark({ data, max, width, height = 60, color = C.cyan }: { data: number[]; max: number; width: number; height?: number; color?: string }) {
  if (data.length < 2) return <View style={{ width, height }} />;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - (Math.min(v, max) / max) * (height - 4) - 2]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.35} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={`${line} L ${width} ${height} L 0 ${height} Z`} fill="url(#spark)" />
      <Path d={line} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" />
    </Svg>
  );
}

export function Tile({ label, value, unit, color = C.text, compact }: { label: string; value: string; unit?: string; color?: string; compact?: boolean }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.card, borderRadius: compact ? 12 : 16, borderWidth: 1, borderColor: C.line, padding: compact ? 9 : 14 }}>
      <Text style={{ color: C.dim, fontSize: compact ? 9 : 10, letterSpacing: compact ? 1 : 2 }} numberOfLines={1}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: compact ? 2 : 4 }}>
        <Text style={[{ color, fontSize: compact ? 21 : 26, fontWeight: '800' }, mono]}>{value}</Text>
        {unit ? <Text style={{ color: C.dim, fontSize: 12, marginLeft: 4 }}>{unit}</Text> : null}
      </View>
    </View>
  );
}
