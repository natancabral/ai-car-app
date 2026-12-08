import React from 'react';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import type { Lang } from '../i18n';

/** Bandeiras em SVG: o emoji de bandeira não existe em todos os sistemas (ex.: Windows), o desenho aparece igual em qualquer aparelho. */
export function Flag({ lang, width = 54 }: { lang: Lang; width?: number }) {
  const h = (width * 2) / 3;
  return (
    <Svg width={width} height={h} viewBox="0 0 60 40">
      {lang === 'en' && (
        <>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <Rect key={i} x={0} y={(i * 40) / 7} width={60} height={40 / 7 + 0.3} fill={i % 2 ? '#ffffff' : '#b22234'} />
          ))}
          <Rect x={0} y={0} width={26} height={(40 / 7) * 4} fill="#3c3b6e" />
          {[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => <Circle key={`${r}${c}`} cx={4 + c * 6} cy={4.5 + r * 6.5} r={1.1} fill="#fff" />))}
        </>
      )}
      {lang === 'pt' && (
        <>
          <Rect width={60} height={40} fill="#009c3b" />
          <Polygon points="30,4 56,20 30,36 4,20" fill="#ffdf00" />
          <Circle cx={30} cy={20} r={9.5} fill="#002776" />
          <Path d="M21 19 Q30 15.5 39 22" stroke="#fff" strokeWidth={1.8} fill="none" />
        </>
      )}
      {lang === 'es' && (
        <>
          <Rect width={60} height={40} fill="#aa151b" />
          <Rect y={10} width={60} height={20} fill="#f1bf00" />
        </>
      )}
      {lang === 'fr' && (
        <>
          <Rect width={20.2} height={40} fill="#0055a4" />
          <Rect x={20} width={20.2} height={40} fill="#ffffff" />
          <Rect x={40} width={20} height={40} fill="#ef4135" />
        </>
      )}
    </Svg>
  );
}
