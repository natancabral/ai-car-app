import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { analyzeTrip, modelOf, type Analysis } from '../ai';
import { summarize } from '../analysis';
import { getStore, type TripRow } from '../db';
import { showError } from '../errors';
import { langInfo, t, type Key } from '../i18n';
import { providerInfo } from '../llm';
import { userError } from '../errors-core';
import { getApiKey } from '../secret';
import type { Settings } from '../settings';
import { csvName, shareText, tripCsv } from '../share';
import { Tile } from '../ui/Accel';
import { Block, Bullets, LEVEL_COLOR, lvl } from '../ui/Blocks';
import { C } from '../ui/theme';
import type { Trip } from '../useObd';

const fmtTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`;
};
const fmtDate = (ts: number) => new Date(ts).toLocaleString(langInfo().locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const l100 = (km: number, l: number) => (km > 0.5 && l > 0 ? (100 * l) / km : null);

function confirm(title: string, msg: string, okText: string, onOk: () => void) {
  if (Platform.OS === 'web') return void (window.confirm(`${title}\n${msg}`) && onOk());
  Alert.alert(title, msg, [{ text: t('common.cancel'), style: 'cancel' }, { text: okText, style: 'destructive', onPress: onOk }]);
}

function AnalysisView({ a }: { a: Analysis }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={s.hero}>
        <Text style={s.dim}>{t('an.score')}</Text>
        <Text style={s.big}>{a.nota_geral}<Text style={{ fontSize: 22, color: C.dim }}> /10</Text></Text>
        <Text style={s.summary}>{a.resumo}</Text>
      </View>
      <Block title={t('an.fuel')} tag={lvl(a.consumo.avaliacao)} tagColor={LEVEL_COLOR[a.consumo.avaliacao]}>
        <Text style={s.body}>{a.consumo.explicacao}</Text>
        <Bullets items={a.consumo.dicas} />
      </Block>
      <Block title={t('an.heavy')} tag={lvl(a.conducao.pe_pesado)} tagColor={LEVEL_COLOR[a.conducao.pe_pesado]}>
        <Text style={s.body}>{a.conducao.aceleracao}</Text>
        <Text style={s.body}>{a.conducao.frenagem}</Text>
        <Bullets items={a.conducao.evidencias} />
      </Block>
      <Block title={t('an.gas')} tag={t('an.suspicion', { level: lvl(a.combustivel.suspeita_ruim) })} tagColor={LEVEL_COLOR[a.combustivel.suspeita_ruim]}>
        <Text style={s.dim}>{t('an.confidence', { level: lvl(a.combustivel.confianca) })}</Text>
        <Bullets items={a.combustivel.evidencias} />
        <Text style={s.body}>{a.combustivel.observacao}</Text>
      </Block>
      {a.saude_motor.alertas.length > 0 && (
        <Block title={t('an.engine')}>
          <Bullets items={a.saude_motor.alertas} />
        </Block>
      )}
      <Block title={t('an.recs')}>
        <Bullets items={a.recomendacoes} />
      </Block>
      <Text style={s.note}>{t('an.disclaimer')}</Text>
    </View>
  );
}

function Detail({ id, onBack, onGoAi, settings }: { id: number; onBack: () => void; onGoAi: () => void; settings: Settings }) {
  const [trip, setTrip] = useState<TripRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setTrip(await (await getStore()).getTrip(id)), [id]);
  useEffect(() => void load(), [load]);
  if (!trip) return <View style={s.root} />;

  const analysis: Analysis | null = trip.analysis ? JSON.parse(trip.analysis) : null;
  const guard = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const analyze = guard(async () => {
    const key = await getApiKey(settings.aiProvider);
    if (!key) return confirm(t('trip.needKeyTitle'), t('trip.needKeyBody', { provider: providerInfo(settings.aiProvider).label }), t('trip.openAi'), onGoAi);
    const st = await getStore();
    const rows = await st.getSamples(trip.id);
    if (rows.length < 30 || trip.distance_km < 0.3) throw userError(t('trip.tooShort'));
    const result = await analyzeTrip(summarize(trip, rows), { provider: settings.aiProvider, model: modelOf(settings.aiProvider, settings.aiModels), apiKey: key });
    await st.updateTrip(trip.id, { analysis: JSON.stringify(result), analysis_at: Date.now() });
    await load();
  });

  const exportCsv = guard(async () => {
    const rows = await (await getStore()).getSamples(trip.id);
    await shareText(csvName(trip), tripCsv(rows), 'text/csv');
  });

  const remove = () =>
    confirm(t('trip.deleteTitle'), t('trip.deleteBody'), t('common.delete'), async () => {
      await (await getStore()).deleteTrip(trip.id);
      onBack();
    });

  const cons = l100(trip.distance_km, trip.fuel_l);
  return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Pressable onPress={onBack} hitSlop={10} style={{ marginLeft: 56 }}>
        <Text style={{ color: C.cyan, fontSize: 15, fontWeight: '700' }}>{t('trip.back')}</Text>
      </Pressable>
      <Text style={s.h}>{fmtDate(trip.started_at)}{trip.sim ? '  (' + t('trip.simTag').replace(/^ · /, '') + ')' : ''}</Text>
      <View style={s.row2}>
        <Tile label={t('trip.distance')} value={trip.distance_km.toFixed(1)} unit="km" />
        <Tile label={t('trip.economy')} value={cons ? (100 / cons).toFixed(1) : '–'} unit="km/L" color={C.green} />
      </View>
      <View style={s.row2}>
        <Tile label={t('trip.maxSpeed')} value={String(trip.max_speed)} unit="km/h" color={C.violet} />
        <Tile label={t('trip.fuelLabel')} value={trip.fuel_l.toFixed(1)} unit="L" />
      </View>

      <Pressable disabled={busy} onPress={analyze} style={[s.cta, busy && { opacity: 0.6 }]} accessibilityRole="button">
        {busy ? <ActivityIndicator color="#04121a" /> : null}
        <Text style={s.ctaTxt}>{busy ? t('trip.analyzing') : analysis ? t('trip.analyzeAgain') : t('trip.analyze')}</Text>
      </Pressable>
      <Text style={s.note}>{t('trip.sendNote', { provider: providerInfo(settings.aiProvider).label, model: modelOf(settings.aiProvider, settings.aiModels) })}</Text>

      {analysis ? <AnalysisView a={analysis} /> : null}

      <View style={s.row2}>
        <Pressable disabled={busy} onPress={exportCsv} style={s.ghost}>
          <Text style={s.ghostTxt}>{t('trip.exportCsv')}</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={remove} style={[s.ghost, { borderColor: C.red }]}>
          <Text style={[s.ghostTxt, { color: C.red }]}>{t('common.delete')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

interface Props {
  trip: Trip;
  onReset: () => void;
  onGoAi: () => void;
  settings: Settings;
  /** sem o carro conectado: mostra só o histórico (sem os contadores da viagem atual) */
  historyOnly?: boolean;
}

export function TripScreen({ trip, onReset, onGoAi, settings, historyOnly }: Props) {
  const [now, setNow] = useState(Date.now());
  const [list, setList] = useState<TripRow[]>([]);
  const [sel, setSel] = useState<number | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const refresh = useCallback(() => void getStore().then((st) => st.listTrips()).then(setList).catch(() => {}), []);
  useEffect(() => { if (sel == null) refresh(); }, [sel, refresh]);

  if (sel != null) return <Detail id={sel} onBack={() => setSel(null)} onGoAi={onGoAi} settings={settings} />;

  const avg = trip.movingMs > 0 ? trip.distanceKm / (trip.movingMs / 3_600_000) : 0;
  const cons = l100(trip.distanceKm, trip.fuelL);

  return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={s.h}>{historyOnly ? t('trip.titleHistory') : t('trip.title')}</Text>
      {historyOnly ? null : (
        <>
      <View style={s.hero}>
        <Text style={s.dim}>{t('trip.distance')}</Text>
        <Text style={s.big}>
          {trip.distanceKm.toFixed(trip.distanceKm < 10 ? 2 : 1)}
          <Text style={{ fontSize: 22, color: C.dim }}> km</Text>
        </Text>
      </View>
      <View style={s.row2}>
        <Tile label={t('trip.totalTime')} value={fmtTime(now - trip.startedAt)} />
        <Tile label={t('trip.moving')} value={fmtTime(trip.movingMs)} />
      </View>
      <View style={s.row2}>
        <Tile label={t('trip.avg')} value={avg.toFixed(0)} unit="km/h" color={C.cyan} />
        <Tile label={t('trip.maxSpeed')} value={String(trip.maxSpeed)} unit="km/h" color={C.violet} />
      </View>
      <View style={s.row2}>
        <Tile label={t('trip.avgFuel')} value={cons ? (100 / cons).toFixed(1) : '–'} unit="km/L" color={C.green} />
        <Tile label={t('trip.spent')} value={trip.fuelL.toFixed(2)} unit="L" />
      </View>
      <Pressable onPress={() => confirm(t('trip.resetTitle'), t('trip.resetBody'), t('trip.resetOk'), onReset)} style={s.ghost}>
        <Text style={s.ghostTxt}>{t('trip.resetCounters')}</Text>
      </Pressable>

        </>
      )}

      <Text style={s.section}>{t('trip.historyTitle')}</Text>
      {list.length === 0 ? <Text style={s.dim}>{t('trip.historyEmpty')}</Text> : null}
      {list.map((row) => {
        const c = l100(row.distance_km, row.fuel_l);
        return (
          <Pressable key={row.id} onPress={() => setSel(row.id)} style={s.item} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.itemTitle}>{fmtDate(row.started_at)}{row.sim ? t('trip.simTag') : ''}</Text>
              <Text style={s.dim}>{t('trip.itemLine', { km: row.distance_km.toFixed(1), cons: c ? (100 / c).toFixed(1) + ' km/L' : t('trip.noConsumption'), v: row.max_speed })}</Text>
            </View>
            {row.analysis ? <Text style={{ color: C.cyan, fontSize: 12, fontWeight: '800' }}>{t('trip.aiBadge')}</Text> : null}
            <Text style={{ color: C.dim, fontSize: 18 }}> ›</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingTop: 44 },
  h: { color: C.text, fontSize: 24, fontWeight: '800', marginLeft: 56 },
  hero: { backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 20, alignItems: 'center', gap: 4 },
  dim: { color: C.dim, fontSize: 12, lineHeight: 18 },
  big: { color: C.text, fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'] },
  body: { color: C.text, fontSize: 14, lineHeight: 21 },
  summary: { color: C.text, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row2: { flexDirection: 'row', gap: 10 },
  note: { color: C.dim, fontSize: 11, lineHeight: 16 },
  section: { color: C.dim, fontSize: 11, letterSpacing: 3, fontWeight: '700', marginTop: 8 },
  ghost: { flex: 1, alignItems: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.card, paddingVertical: 12, borderRadius: 12 },
  ghostTxt: { color: C.text, fontWeight: '700' },
  cta: { flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: C.cyan, borderRadius: 16, height: 54 },
  ctaTxt: { color: '#04121a', fontSize: 17, fontWeight: '800' },
  item: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 14 },
  itemTitle: { color: C.text, fontSize: 15, fontWeight: '700', marginBottom: 2 },
});
