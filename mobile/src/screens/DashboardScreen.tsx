import React, { useEffect, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GMeter, Pedal, Spark, Tile } from '../ui/Accel';
import { Gauge } from '../ui/Gauge';
import { C } from '../ui/theme';
import { computeAlerts, shiftLevel } from '../alerts';
import { t } from '../i18n';
import { kmPerL } from '../obd/fuel';
import type { Sample } from '../obd/types';
import type { Settings } from '../settings';
import type { PerfState } from '../useObd';

/** Cor da tensão: motor desligado ~12,4–12,7 V; ligado, alternador carregando 13,5–14,7 V. */
export function voltColor(v: number | undefined, engineOn: boolean) {
  if (v == null) return C.text;
  if (v > 15 || v < 11.8) return C.red;
  if (engineOn) return v >= 13.3 ? C.green : C.amber;
  return v >= 12.3 ? C.green : C.amber;
}

interface Props {
  sample: Sample;
  speedHist: number[];
  topSpeed: number;
  perf: PerfState;
  settings: Settings;
  /** mensagem de reconexão; quando presente mostra o banner */
  reconnecting: string | null;
  /** leituras por segundo */
  hz: number;
  protocol: string;
  sim: boolean;
  onDisconnect: () => void;
}

export function DashboardScreen({ sample, speedHist, topSpeed, perf, settings, reconnecting, hz, protocol, sim, onDisconnect }: Props) {
  const { width, height } = useWindowDimensions();
  const land = width > height;
  // central multimídia de 7" (800×480) e celular deitado: pouco espaço vertical
  const compact = land && height < 560;
  const speed = sample.speed ?? 0;
  const rpm = sample.rpm ?? 0;
  const tps = sample.tps ?? 0;
  const accel = sample.accel ?? 0;
  const temp = sample.temp;

  const speedSize = land ? Math.min(height - 90, width * 0.34) : Math.min(width - 24, 330);
  const rpmSize = land ? speedSize * 0.8 : Math.min(width * 0.62, 240);
  const redline = settings.redline;
  const alerts = computeAlerts(sample, settings);
  const level = shiftLevel(rpm, settings.shiftRpm);
  const [flash, setFlash] = React.useState(false);

  // luz de troca: pisca no limite e vibra uma vez ao cruzar; alertas vibram quando surgem
  const prevLevel = useRef(0);
  useEffect(() => {
    if (level === 2 && prevLevel.current < 2 && settings.haptics && Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    prevLevel.current = level;
  }, [level, settings.haptics]);
  useEffect(() => {
    if (level !== 2) return setFlash(false);
    const id = setInterval(() => setFlash((f) => !f), 140);
    return () => clearInterval(id);
  }, [level]);
  const alertKey = alerts.map((a) => a.id).join();
  useEffect(() => {
    if (alertKey && settings.haptics && Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }, [alertKey, settings.haptics]);
  const edge = level === 2 ? (flash ? C.red : 'transparent') : level === 1 ? C.amber : 'transparent';

  const tempColor = temp == null ? C.text : temp > 105 ? C.red : temp > 95 ? C.amber : C.green;

  const kpl = sample.lph != null ? kmPerL(speed, sample.lph) : null;
  const fuelTile =
    sample.lph == null ? <Tile key="fuel" compact={compact} label={t('dash.fuel')} value="–" /> : kpl != null ? <Tile key="fuel" compact={compact} label={t('dash.fuel')} value={kpl.toFixed(1)} unit="km/L" color={kpl > 8 ? C.green : kpl > 5 ? C.amber : C.red} /> : <Tile key="fuel" compact={compact} label={t('dash.fuel')} value={sample.lph.toFixed(1)} unit="L/h" />;
  const gearLabel = sample.gear == null ? '–' : sample.gear === 0 ? 'N' : String(sample.gear);
  // 0–100 resumido: em andamento, último resultado da sessão ou o recorde
  const r100 = perf.results.find((r) => r.kind === '0-100');
  const run100 = perf.active.includes('0-100') ? t('dash.measuring') : r100 ? r100.seconds.toFixed(1) + ' s' : perf.best['0-100'] ? t('dash.record', { v: perf.best['0-100']!.seconds.toFixed(1) }) : t('dash.stopped');

  const speedGauge = <Gauge size={speedSize} value={speed} max={200} unit="KM/H" label={t('dash.speed')} big ticks={10} colors={[C.cyan, C.violet]} />;
  const rpmGauge = <Gauge size={rpmSize} value={rpm} max={7000} unit="RPM" label={t('dash.engine')} ticks={7} redline={redline} colors={[C.green, C.amber]} />;

  const accelPanel = (
    <View style={[s.panel, compact && { padding: 12 }]}>
      <Text style={s.panelTitle}>{t('dash.accelPanel')}</Text>
      <View style={{ flexDirection: 'row', gap: 18, marginTop: compact ? 8 : 12 }}>
        <Pedal value={tps} height={compact ? 96 : land ? Math.max(110, height - 570) : 190} />
        <View style={{ flex: 1, justifyContent: 'space-between' }}>
          <GMeter accel={accel} />
          {compact ? null : (
            <View style={{ marginTop: 14 }}>
              <Text style={{ color: C.dim, fontSize: 11, letterSpacing: 2, marginBottom: 6 }}>{t('dash.speedHist')}</Text>
              <Spark data={speedHist} max={Math.max(60, topSpeed)} width={land ? 190 : width - 190} />
            </View>
          )}
          <View style={s.run}>
            <Text style={{ color: C.dim, fontSize: 11, letterSpacing: 2 }}>0–100 KM/H</Text>
            <Text style={{ color: r100 ? C.green : perf.active.includes('0-100') ? C.amber : C.dim, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
              {run100}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );

  const tileList = [
    <Tile key="temp" compact={compact} label={t('dash.engTemp')} value={temp != null ? String(temp) : '–'} unit="°C" color={tempColor} />,
    <Tile key="bat" compact={compact} label={t('dash.battery')} value={sample.volt != null ? sample.volt.toFixed(1) : '–'} unit="V" color={voltColor(sample.volt, rpm > 300)} />,
    fuelTile,
    <Tile key="gear" compact={compact} label={t('dash.gear')} value={gearLabel} color={C.cyan} />,
    <Tile key="load" compact={compact} label={t('dash.load')} value={sample.load != null ? sample.load.toFixed(0) : '–'} unit="%" />,
    <Tile key="max" compact={compact} label={t('dash.max')} value={String(topSpeed)} unit="km/h" color={C.violet} />,
  ];
  const tiles = compact ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {tileList.map((tile, i) => (
        <View key={i} style={{ width: '31.4%' }}>
          {tile}
        </View>
      ))}
    </View>
  ) : (
    <View style={{ gap: 10 }}>
      {[0, 2, 4].map((k) => (
        <View key={k} style={{ flexDirection: 'row', gap: 10 }}>
          {tileList[k]}
          {tileList[k + 1]}
        </View>
      ))}
    </View>
  );

  const header = (
    <View style={s.header}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
        <View style={[s.dot, { backgroundColor: sim ? C.amber : C.green }]} />
        <Text style={{ color: C.dim, fontSize: 12 }} numberOfLines={1}>
          {(sim ? t('dash.simulator') : t('dash.connected', { proto: protocol.replace(/^\?|AUTO,?\s*/g, '') })) + (hz > 0 ? ` · ${hz.toFixed(1)}/s` : '')}
        </Text>
      </View>
      <Pressable onPress={onDisconnect} hitSlop={10} style={s.disc}>
        <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>{t('dash.disconnect')}</Text>
      </Pressable>
    </View>
  );

  const banner = (
    <>
      {reconnecting ? (
        <View style={s.banner}>
          <Text style={{ color: '#1a1200', fontWeight: '800', fontSize: 13 }}>⟳ {reconnecting}</Text>
        </View>
      ) : null}
      {alerts.map((a) => (
        <View key={a.id} style={[s.banner, { backgroundColor: a.level === 'crit' ? C.red : C.amber }]} accessibilityRole="alert">
          <Text style={{ color: a.level === 'crit' ? '#fff' : '#1a1200', fontWeight: '800', fontSize: 13 }}>⚠ {a.text}</Text>
        </View>
      ))}
    </>
  );

  if (land) {
    return (
      <View style={[s.root, { borderWidth: 6, borderColor: edge, paddingTop: 10 }]}>
        {header}
        {banner}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 12 }}>
          {rpmGauge}
          {speedGauge}
          <ScrollView style={{ width: 330, alignSelf: 'stretch' }} contentContainerStyle={{ gap: 10, paddingVertical: 10 }}>
            {accelPanel}
            {tiles}
          </ScrollView>
        </View>
      </View>
    );
  }
  return (
    <View style={[s.root, { borderWidth: 6, borderColor: edge }]}>
      {header}
      {banner}
      <ScrollView contentContainerStyle={{ alignItems: 'center', padding: 12, gap: 14 }}>
        {speedGauge}
        {rpmGauge}
        <View style={{ width: '100%', gap: 14 }}>
          {accelPanel}
          {tiles}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingTop: 44 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 64, paddingRight: 16, paddingBottom: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  disc: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12 },
  panel: { backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 16 },
  panelTitle: { color: C.dim, fontSize: 11, letterSpacing: 3, fontWeight: '700' },
  banner: { backgroundColor: C.amber, marginHorizontal: 12, marginBottom: 6, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
  run: { backgroundColor: C.card2, borderRadius: 14, padding: 12, marginTop: 14 },
});
