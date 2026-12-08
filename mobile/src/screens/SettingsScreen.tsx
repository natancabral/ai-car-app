import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { backupName, buildBackup, restoreBackup } from '../backup';
import { getStore } from '../db';
import { showError } from '../errors';
import { LANGS, langInfo, t, type Lang } from '../i18n';
import { cmdLog } from '../obd/log';
import { userError } from '../errors-core';
import type { SavedDevice } from '../obd/types';
import type { Settings } from '../settings';
import { pickTextFile, shareText } from '../share';
import { load, save } from '../store';
import { Flag } from '../ui/Flag';
import { C } from '../ui/theme';

interface Props {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  lastDevice: SavedDevice | null;
  onForget: () => void;
  protocol: string;
  sim: boolean;
  /** quando aberto pela tela de conexão */
  onBack?: () => void;
}

function Row({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <View style={s.row}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={s.title}>{title}</Text>
        {sub ? <Text style={s.sub}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Stepper({ value, step, min, max, digits = 0, onChange }: { value: number; step: number; min: number; max: number; digits?: number; onChange: (v: number) => void }) {
  const set = (d: number) => onChange(Math.min(max, Math.max(min, Number((value + d).toFixed(digits)))));
  const btn = (d: number, label: string, name: string) => (
    <Pressable onPress={() => set(d)} style={s.step} hitSlop={6} accessibilityRole="button" accessibilityLabel={name}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      {btn(-step, '−', t('a11y.decrease'))}
      <Text style={s.val}>{value.toFixed(digits)}</Text>
      {btn(step, '+', t('a11y.increase'))}
    </View>
  );
}

const Sep = () => <View style={s.sep} />;

export function SettingsScreen({ settings, update, lastDevice, onForget, protocol, sim, onBack }: Props) {
  const [real, setReal] = useState('');
  const [lastBackup, setLastBackup] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState({ trips: 0 });

  const refreshCounts = () => void getStore().then((st) => st.listTrips()).then((rows) => setCounts({ trips: rows.length })).catch(() => {});
  useEffect(() => {
    void load<{ lastBackup: number | null }>('meta', { lastBackup: null }).then((m) => setLastBackup(m.lastBackup));
    refreshCounts();
  }, []);

  const sw = (k: 'autoConnect' | 'autoReconnect' | 'alerts' | 'haptics') => (
    <Switch value={settings[k]} onValueChange={(v) => update({ [k]: v })} trackColor={{ true: C.cyan, false: C.line }} thumbColor="#fff" />
  );

  const calibrate = async () => {
    try {
      const kmpl = parseFloat(real.replace(',', '.'));
      if (!(kmpl > 1 && kmpl < 40)) throw userError(t('set.calibrateBad'));
      const { distanceKm, fuelL } = await (await getStore()).realTotals();
      if (distanceKm < 20 || fuelL <= 0) throw userError(t('set.calibrateNeedKm'));
      const app = distanceKm / fuelL;
      const ve = Math.min(1.1, Math.max(0.4, Number((settings.ve * (app / kmpl)).toFixed(2))));
      update({ ve });
      Alert.alert(t('set.calibrated'), t('set.calibratedBody', { app: app.toFixed(1), real: kmpl.toFixed(1), old: settings.ve.toFixed(2), new: ve.toFixed(2) }));
    } catch (e) {
      showError(e, t('set.calibrateFail'));
    }
  };

  const exportAll = async () => {
    setBusy(true);
    try {
      const st = await getStore();
      const b = await buildBackup(st);
      if (!b.trips.length && !b.perf.length) throw userError(t('set.nothingToExport'));
      await shareText(backupName(), JSON.stringify(b), 'application/json');
      const now = Date.now();
      setLastBackup(now);
      await save('meta', { lastBackup: now });
    } catch (e) {
      showError(e, t('set.exportFail'));
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    try {
      const text = await pickTextFile();
      if (text == null) return;
      const r = await restoreBackup(await getStore(), text);
      refreshCounts();
      const msg = t('set.restoredBody', { trips: r.trips, skipped: r.skipped, perf: r.perf, dtc: r.dtc });
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert(t('set.restored'), msg);
    } catch (e) {
      showError(e, t('set.restoreFail'));
    } finally {
      setBusy(false);
    }
  };

  const shareLog = async () => {
    try {
      if (!cmdLog.size()) throw userError(t('set.logEmpty'));
      await shareText('dashmind-log.txt', cmdLog.text());
    } catch (e) {
      showError(e);
    }
  };

  return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={10} style={{ marginLeft: 56 }}>
          <Text style={{ color: C.cyan, fontSize: 15, fontWeight: '700', marginBottom: 6 }}>{t('common.back')}</Text>
        </Pressable>
      ) : null}
      <Text style={s.h}>{t('set.title')}</Text>

      <Text style={s.section}>{t('set.language')}</Text>
      <View style={s.card}>
        <View style={s.langRow}>
          {LANGS.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => update({ lang: l.id as Lang })}
              style={[s.lang, settings.lang === l.id && s.langOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: settings.lang === l.id }}
              accessibilityLabel={l.name}
            >
              <Flag lang={l.id} width={52} />
              <Text style={[s.langTxt, settings.lang === l.id && { color: C.cyan }]}>{l.name}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[s.sub, { marginBottom: 12, textAlign: 'center' }]}>{t('set.languageHint')}</Text>
      </View>

      <Text style={s.section}>{t('set.connection')}</Text>
      <View style={s.card}>
        <Row title={t('set.autoConnect')} sub={t('set.autoConnectSub')}>{sw('autoConnect')}</Row>
        <Sep />
        <Row title={t('set.autoReconnect')} sub={t('set.autoReconnectSub')}>{sw('autoReconnect')}</Row>
        <Sep />
        <Row title={t('set.lastAdapter')} sub={lastDevice ? lastDevice.name : t('set.noneSaved')}>
          {lastDevice ? (
            <Pressable onPress={onForget} style={s.small}>
              <Text style={{ color: C.red, fontWeight: '700', fontSize: 12 }}>{t('set.forget')}</Text>
            </Pressable>
          ) : null}
        </Row>
      </View>

      <Text style={s.section}>{t('set.dashboard')}</Text>
      <View style={s.card}>
        <Row title={t('set.redline')} sub={t('set.redlineSub')}>
          <Stepper value={settings.redline} step={100} min={3000} max={8000} onChange={(v) => update({ redline: v })} />
        </Row>
        <Sep />
        <Row title={t('set.shift')} sub={t('set.shiftSub')}>
          <Stepper value={settings.shiftRpm} step={100} min={2500} max={7500} onChange={(v) => update({ shiftRpm: v })} />
        </Row>
        <Sep />
        <Row title={t('set.haptics')} sub={t('set.hapticsSub')}>{sw('haptics')}</Row>
        <Sep />
        <Row title={t('set.night')} sub={t('set.nightSub')}>
          <Pressable onPress={() => update({ night: settings.night === 'auto' ? 'on' : settings.night === 'on' ? 'off' : 'auto' })} style={s.small}>
            <Text style={{ color: C.cyan, fontWeight: '700', fontSize: 12 }}>{settings.night === 'auto' ? t('set.nightAuto') : settings.night === 'on' ? t('set.nightOn') : t('set.nightOff')}</Text>
          </Pressable>
        </Row>
      </View>

      <Text style={s.section}>{t('set.alertsTitle')}</Text>
      <View style={s.card}>
        <Row title={t('set.alerts')} sub={t('set.alertsSub')}>{sw('alerts')}</Row>
        <Sep />
        <Row title={t('set.warnAbove')} sub={t('set.warnAboveSub')}>
          <Stepper value={settings.tempLimit} step={1} min={90} max={115} onChange={(v) => update({ tempLimit: v })} />
        </Row>
      </View>

      <Text style={s.section}>{t('set.fuelTitle')}</Text>
      <View style={s.card}>
        <Row title={t('set.disp')} sub={t('set.dispSub')}>
          <Stepper value={settings.disp} step={0.1} digits={1} min={0.8} max={5} onChange={(v) => update({ disp: v })} />
        </Row>
        <Sep />
        <Row title={t('set.ve')} sub={t('set.veSub')}>
          <Stepper value={settings.ve} step={0.01} digits={2} min={0.4} max={1.1} onChange={(v) => update({ ve: v })} />
        </Row>
        <Sep />
        <Row title={t('set.calibrate')} sub={t('set.calibrateSub')}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput value={real} onChangeText={setReal} placeholder="9,5" placeholderTextColor={C.dim} keyboardType="decimal-pad" style={s.input} accessibilityLabel={t('set.realKmL')} />
            <Pressable onPress={calibrate} style={s.small}>
              <Text style={{ color: C.cyan, fontWeight: '700', fontSize: 12 }}>{t('set.calibrateBtn')}</Text>
            </Pressable>
          </View>
        </Row>
      </View>

      <Text style={s.section}>{t('set.aiTitle')}</Text>
      <View style={s.card}>
        <Row title={t('set.aiRow')} sub={t('set.aiRowSub')} />
      </View>

      <Text style={s.section}>{t('set.backupTitle')}</Text>
      <View style={s.card}>
        <Row title={t('set.export')} sub={t('set.exportSub', { n: counts.trips, last: lastBackup ? t('set.lastBackup', { date: new Date(lastBackup).toLocaleDateString(langInfo().locale) }) : t('set.noBackup') })}>
          <Pressable disabled={busy} onPress={exportAll} style={[s.small, busy && { opacity: 0.5 }]} accessibilityRole="button">
            <Text style={{ color: C.cyan, fontWeight: '700', fontSize: 12 }}>{t('set.exportBtn')}</Text>
          </Pressable>
        </Row>
        <Sep />
        <Row title={t('set.restore')} sub={t('set.restoreSub')}>
          <Pressable disabled={busy} onPress={restore} style={[s.small, busy && { opacity: 0.5 }]} accessibilityRole="button">
            <Text style={{ color: C.cyan, fontWeight: '700', fontSize: 12 }}>{t('set.restoreBtn')}</Text>
          </Pressable>
        </Row>
      </View>

      <Text style={s.section}>{t('set.diagTitle')}</Text>
      <View style={s.card}>
        <Row title={t('set.log')} sub={t('set.logSub', { n: cmdLog.size() })}>
          <Pressable onPress={shareLog} style={s.small}>
            <Text style={{ color: C.cyan, fontWeight: '700', fontSize: 12 }}>{t('set.share')}</Text>
          </Pressable>
        </Row>
        <Sep />
        <Row title={t('set.protocol')} sub={protocol ? (sim ? t('set.simulator') : protocol) : t('set.disconnected')} />
        <Sep />
        <Row title={t('app.name')} sub={t('set.about', { os: Platform.OS })} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingTop: 44 },
  h: { color: C.text, fontSize: 26, fontWeight: '800', marginLeft: 56, marginBottom: 8 },
  section: { color: C.dim, fontSize: 11, letterSpacing: 3, fontWeight: '700', marginTop: 12, marginLeft: 4 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  sep: { height: 1, backgroundColor: C.line },
  title: { color: C.text, fontSize: 15, fontWeight: '600' },
  sub: { color: C.dim, fontSize: 12, marginTop: 2 },
  step: { width: 34, height: 34, borderRadius: 10, backgroundColor: C.card2, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  val: { color: C.text, fontSize: 16, fontWeight: '800', minWidth: 46, textAlign: 'center', fontVariant: ['tabular-nums'] },
  langRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 14 },
  lang: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: 'transparent' },
  langOn: { borderColor: C.cyan, backgroundColor: C.card2 },
  langTxt: { color: C.dim, fontSize: 11, fontWeight: '700' },
  small: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card2, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  input: { color: C.text, backgroundColor: C.card2, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 70, fontSize: 14 },
});
