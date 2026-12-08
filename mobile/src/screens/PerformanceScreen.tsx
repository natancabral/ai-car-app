import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { t, type Key } from '../i18n';
import { PERF_KINDS, perfLabel } from '../perf';
import { C } from '../ui/theme';
import type { PerfState, Trip } from '../useObd';

export function PerformanceScreen({ perf, trip, sim }: { perf: PerfState; trip: Trip; sim: boolean }) {
  return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={s.h}>{t('perf.title')}</Text>
      <Text style={s.note}>{sim ? t('perf.noteSim') : t('perf.noteReal')}</Text>

      {PERF_KINDS.map((k) => {
        const run = perf.active.includes(k);
        const last = perf.results.find((r) => r.kind === k);
        const best = perf.best[k];
        return (
          <View key={k} style={[s.card, run && { borderColor: C.amber }]} accessible accessibilityLabel={`${perfLabel(k)}: ${run ? t('perf.measuring') : last ? last.seconds.toFixed(1) + ' s' : t('perf.ready')}`}>
            <View style={s.row}>
              <Text style={s.title}>{perfLabel(k)}</Text>
              <Text style={[s.state, { color: run ? C.amber : last ? C.green : C.dim }]}>{run ? t('perf.measuring') : last ? t('perf.done') : t('perf.ready')}</Text>
            </View>
            <Text style={[s.big, { color: last ? C.text : C.dim }]}>{last ? last.seconds.toFixed(2) + ' s' : '— —'}</Text>
            <View style={s.row}>
              <Text style={s.dim}>{last ? t('perf.meters', { m: Math.round(last.meters) }) : t(('perf.how.' + k) as Key)}</Text>
              <Text style={[s.dim, { color: C.violet }]}>{best ? t('perf.best', { v: best.seconds.toFixed(2) }) : ''}</Text>
            </View>
          </View>
        );
      })}

      <View style={s.card}>
        <Text style={s.title}>{t('perf.peaks')}</Text>
        <View style={[s.row, { marginTop: 8 }]}>
          <View>
            <Text style={[s.big, { color: C.cyan }]}>+{trip.maxG.toFixed(2)} g</Text>
            <Text style={s.dim}>{t('perf.peakAccel')}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[s.big, { color: C.red }]}>−{trip.maxBrakeG.toFixed(2)} g</Text>
            <Text style={s.dim}>{t('perf.peakBrake')}</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingTop: 44 },
  h: { color: C.text, fontSize: 26, fontWeight: '800', marginLeft: 56 },
  note: { color: C.dim, fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: C.text, fontSize: 15, fontWeight: '700' },
  state: { fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  big: { fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'] },
  dim: { color: C.dim, fontSize: 12, flexShrink: 1 },
});
