import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t, type Key } from '../i18n';
import { C } from './theme';

export const LEVEL_COLOR: Record<string, string> = {
  nenhum: C.green, leve: C.green, moderado: C.amber, forte: C.red,
  otimo: C.green, bom: C.green, regular: C.amber, alto: C.red,
  baixa: C.green, media: C.amber, inconclusivo: C.dim,
  melhorando: C.green, estavel: C.cyan, piorando: C.red,
  nenhuma: C.green, historico_resolvido: C.amber, ativa_ou_recorrente: C.red,
};
/** Rótulo traduzido de um nível devolvido pela IA (valores fixos do schema); valor desconhecido aparece como veio. */
export const lvl = (v: string) => {
  const k = ('lvl.' + v) as Key;
  const out = t(k);
  return out === k ? v : out;
};

export function Bullets({ items }: { items: string[] }) {
  return (
    <>
      {items.map((t, i) => (
        <Text key={i} style={s.bullet}>• {t}</Text>
      ))}
    </>
  );
}

export function Block({ title, tag, tagColor, children }: { title: string; tag?: string; tagColor?: string; children: React.ReactNode }) {
  return (
    <View style={s.block}>
      <View style={s.row}>
        <Text style={s.blockTitle}>{title}</Text>
        {tag ? <Text style={[s.tag, { color: tagColor, borderColor: tagColor }]}>{tag}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export const Body = ({ children }: { children: React.ReactNode }) => (children ? <Text style={s.body}>{children}</Text> : null);

const s = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  block: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, gap: 6 },
  blockTitle: { color: C.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  tag: { fontSize: 11, fontWeight: '800', borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden', textTransform: 'uppercase' },
  body: { color: C.text, fontSize: 14, lineHeight: 21 },
  bullet: { color: C.dim, fontSize: 13, lineHeight: 19 },
});
