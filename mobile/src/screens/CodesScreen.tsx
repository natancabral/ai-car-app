import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { showError } from '../errors';
import { t, type Key } from '../i18n';
import type { Dtc } from '../obd/dtc';
import type { Diagnostics } from '../useObd';
import { describeDtc, type Severity } from '../obd/dtc-descriptions';
import { C } from '../ui/theme';

interface Props {
  dtcs: Dtc[] | null;
  onRead: () => Promise<void>;
  onClear: () => Promise<boolean>;
  diag: Diagnostics;
  onFreeze: () => Promise<void>;
  onReadiness: () => Promise<void>;
  onInfo: () => Promise<void>;
}

export function CodesScreen({ dtcs, onRead, onClear, diag, onFreeze, onReadiness, onInfo }: Props) {
  const [busy, setBusy] = useState(false);
  const wrap = (fn: () => Promise<unknown>) => async () => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const confirmClear = () =>
    Alert.alert(t('codes.confirmTitle'), t('codes.confirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('codes.clear'), style: 'destructive', onPress: wrap(async () => Alert.alert((await onClear()) ? t('codes.cleared') : t('codes.notConfirmed'))) },
    ]);
  return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={s.h}>{t('codes.title')}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable disabled={busy} onPress={wrap(onRead)} style={[s.btn, { backgroundColor: C.cyan }]}>
          <Text style={[s.btnTxt, { color: '#04121a' }]}>{busy ? t('common.wait') : t('codes.read')}</Text>
        </Pressable>
        <Pressable disabled={busy || !dtcs?.length} onPress={confirmClear} style={[s.btn, { backgroundColor: C.card, borderWidth: 1, borderColor: C.red, opacity: dtcs?.length ? 1 : 0.4 }]}>
          <Text style={[s.btnTxt, { color: C.red }]}>{t('codes.clear')}</Text>
        </Pressable>
      </View>
      {dtcs == null ? (
        <Text style={s.dim}>{t('codes.intro')}</Text>
      ) : dtcs.length === 0 ? (
        <View style={s.ok}><Text style={{ color: C.green, fontSize: 16, fontWeight: '700' }}>{t('codes.none')}</Text></View>
      ) : (
        dtcs.map((d) => {
          const info = describeDtc(d.code);
          return (
            <View key={d.code + d.kind} style={[s.dtc, { borderLeftColor: SEV[info.severity].color }]}>
              <View style={s.dtcTop}>
                <Text style={s.code}>{d.code}</Text>
                <Text style={[s.tag, { color: d.kind === 'Confirmado' ? C.red : C.amber }]}>{t(('dtc.kind.' + d.kind) as Key)}</Text>
              </View>
              <Text style={s.desc}>{info.desc}</Text>
              <Text style={[s.sev, { color: SEV[info.severity].color }]}>{t('codes.severity', { label: t(('sev.' + info.severity) as Key) })}</Text>
              {info.hint ? <Text style={s.hint}>🔧 {info.hint}</Text> : null}
            </View>
          );
        })
      )}

      <Text style={s.section}>{t('codes.freezeTitle')}</Text>
      <View style={s.card}>
        <Text style={s.dim}>{t('codes.freezeDesc')}</Text>
        <Pressable disabled={busy} onPress={wrap(onFreeze)} style={s.ghost}><Text style={s.ghostTxt}>{t('codes.freezeRead')}</Text></Pressable>
        {diag.freeze === null ? <Text style={s.dim}>{t('codes.freezeNone')}</Text> : null}
        {diag.freeze ? (
          <View style={{ gap: 4 }}>
            {diag.freeze.code ? <Text style={s.val}>{t('codes.causedBy', { code: diag.freeze.code })}</Text> : null}
            {diag.freeze.rpm != null ? <Text style={s.val}>{t('codes.rpm', { v: Math.round(diag.freeze.rpm) })}</Text> : null}
            {diag.freeze.speed != null ? <Text style={s.val}>{t('codes.speed', { v: diag.freeze.speed })}</Text> : null}
            {diag.freeze.temp != null ? <Text style={s.val}>{t('codes.temp', { v: diag.freeze.temp })}</Text> : null}
            {diag.freeze.load != null ? <Text style={s.val}>{t('codes.load', { v: diag.freeze.load.toFixed(0) })}</Text> : null}
            {diag.freeze.tps != null ? <Text style={s.val}>{t('codes.throttle', { v: diag.freeze.tps.toFixed(0) })}</Text> : null}
          </View>
        ) : null}
      </View>

      <Text style={s.section}>{t('codes.readyTitle')}</Text>
      <View style={s.card}>
        <Text style={s.dim}>{t('codes.readyDesc')}</Text>
        <Pressable disabled={busy} onPress={wrap(onReadiness)} style={s.ghost}><Text style={s.ghostTxt}>{t('codes.readyBtn')}</Text></Pressable>
        {diag.readiness === null ? <Text style={s.dim}>{t('codes.readyNone')}</Text> : null}
        {diag.readiness ? (
          <View style={{ gap: 4 }}>
            <Text style={[s.val, { color: diag.readiness.ready ? C.green : C.amber, fontWeight: '800' }]}>
              {diag.readiness.ready ? t('codes.ready') : t('codes.notReady')}
            </Text>
            <Text style={s.dim}>{t('codes.milLine', { state: diag.readiness.mil ? t('codes.milOn') : t('codes.milOff'), n: diag.readiness.dtcCount })}</Text>
            {diag.readiness.monitors.map((m) => (
              <Text key={m.name} style={s.val}>{m.complete ? '✅' : '⏳'} {t(('mon.' + m.name) as Key)}</Text>
            ))}
          </View>
        ) : null}
      </View>

      <Text style={s.section}>{t('codes.infoTitle')}</Text>
      <View style={s.card}>
        <Pressable disabled={busy} onPress={wrap(onInfo)} style={s.ghost}><Text style={s.ghostTxt}>{t('codes.infoBtn')}</Text></Pressable>
        {diag.info ? (
          <View style={{ gap: 4 }}>
            <Text style={s.val}>{t('codes.vin', { v: diag.info.vin ?? t('codes.vinNone') })}</Text>
            <Text style={s.val}>{t('codes.adapter', { v: diag.info.elm || '—' })}</Text>
            <Text style={s.val}>{t('codes.protocol', { v: diag.info.protocol || '—' })}</Text>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const SEV: Record<Severity, { color: string }> = {
  alta: { color: C.red },
  media: { color: C.amber },
  baixa: { color: C.green },
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingTop: 44 },
  h: { color: C.text, fontSize: 26, fontWeight: '800', marginLeft: 56 },
  section: { color: C.dim, fontSize: 11, letterSpacing: 3, fontWeight: '700', marginTop: 12 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, gap: 10 },
  ghost: { alignItems: 'center', borderWidth: 1, borderColor: C.cyan, paddingVertical: 11, borderRadius: 12 },
  ghostTxt: { color: C.cyan, fontWeight: '800' },
  val: { color: C.text, fontSize: 14 },
  dim: { color: C.dim, lineHeight: 21 },
  btn: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { fontSize: 16, fontWeight: '800' },
  ok: { backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.green, padding: 16 },
  dtc: { backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, borderLeftWidth: 4, padding: 16, gap: 6 },
  dtcTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  desc: { color: C.text, fontSize: 15, lineHeight: 21 },
  sev: { fontSize: 12, fontWeight: '700' },
  hint: { color: C.dim, fontSize: 13, lineHeight: 19 },
  code: { color: C.text, fontSize: 24, fontWeight: '800', fontFamily: 'monospace' },
  tag: { fontSize: 12, fontWeight: '700' },
});
