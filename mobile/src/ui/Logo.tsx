import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { t } from '../i18n';

/** Marca do DashMind: medidor com a agulha terminando em uma faísca (símbolo de IA). */
export function Logo({ size = 72 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 72 72" accessibilityLabel={t('app.name')}>
      <Defs>
        <LinearGradient id="logo" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#22d3ee" />
          <Stop offset="1" stopColor="#a78bfa" />
        </LinearGradient>
      </Defs>
      <Path d="M13 54 A27 27 0 1 1 59 54" stroke="url(#logo)" strokeWidth={6} strokeLinecap="round" fill="none" />
      <Path d="M36 40 L46 25" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" />
      <Circle cx={36} cy={40} r={4.5} fill="#fff" />
      <Path d="M48 14 L50.2 21.8 L58 24 L50.2 26.2 L48 34 L45.8 26.2 L38 24 L45.8 21.8 Z" fill="#fff" />
      <Path d="M58 8 L59.2 11.8 L63 13 L59.2 14.2 L58 18 L56.8 14.2 L53 13 L56.8 11.8 Z" fill="#a78bfa" />
    </Svg>
  );
}
