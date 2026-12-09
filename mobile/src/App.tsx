import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { AiScreen } from './screens/AiScreen';
import { CodesScreen } from './screens/CodesScreen';
import { ConnectScreen } from './screens/ConnectScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { PerformanceScreen } from './screens/PerformanceScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TripScreen } from './screens/TripScreen';
import { setLang, t, type Key } from './i18n';
import { useSettings } from './settings';
import { buildContext } from './assistant';
import { C } from './ui/theme';
import { VoiceAssistant, VoiceButton } from './ui/VoiceAssistant';
import { useObd } from './useObd';
import { computeAlerts } from './alerts';
import { publishCarState } from './car/bridge';

function KeepAwake() {
  useKeepAwake();
  return null;
}

type Tab = 'panel' | 'perf' | 'trip' | 'codes' | 'ai' | 'settings';
const TAB_KEYS: [Tab, Key][] = [
  ['panel', 'tab.panel'],
  ['perf', 'tab.perf'],
  ['trip', 'tab.trip'],
  ['codes', 'tab.codes'],
  ['ai', 'tab.ai'],
  ['settings', 'tab.settings'],
];

/** Modo noturno: filtro avermelhado sobre tudo (mixBlendMode multiply) */
function useNight(mode: 'auto' | 'on' | 'off') {
  const [hour, setHour] = useState(new Date().getHours());
  useEffect(() => {
    const id = setInterval(() => setHour(new Date().getHours()), 60_000);
    return () => clearInterval(id);
  }, []);
  return mode === 'on' || (mode === 'auto' && (hour >= 19 || hour < 6));
}

export default function App() {
  const { settings, update, loaded } = useSettings();
  setLang(settings.lang); // antes de renderizar as telas: elas leem o idioma atual em t()
  const o = useObd(settings, loaded);
  const [tab, setTab] = useState<Tab>('panel');
  const [setup, setSetup] = useState(false);
  // histórico e IA sem o carro conectado
  const [offline, setOffline] = useState<'trip' | 'ai' | null>(null);
  const night = useNight(settings.night);
  const [voiceOpen, setVoiceOpen] = useState(false);
  // o assistente lê o estado do carro no momento do envio, sem re-renderizar a cada amostra
  const latest = useRef({ o, live: false });
  const getContext = useCallback(() => {
    const { o: x, live: lv } = latest.current;
    return buildContext({ connected: lv, sim: x.sim, sample: x.sample, trip: x.trip, dtcs: x.dtcs });
  }, []);
  // durante a reconexão o painel continua na tela, com um banner
  const live = o.status === 'live' || o.status === 'reconnecting';
  latest.current = { o, live };
  // tela do carro (CarPlay / Android Auto): lê o estado publicado aqui
  const { status, sim, sample, dtcs, lastDevice, connectTo } = o;
  useEffect(() => {
    publishCarState({
      status, sim, sample, lastDevice,
      alerts: status === 'live' || status === 'reconnecting' ? computeAlerts(sample, settings) : [],
      dtcCount: dtcs ? dtcs.length : null,
      reconnect: lastDevice ? () => connectTo(lastDevice) : undefined,
    });
  }, [status, sim, sample, dtcs, lastDevice, connectTo, settings]);
  const goAi = () => (live ? setTab('ai') : (setSetup(false), setOffline('ai')));
  useEffect(() => {
    if (!live) {
      setTab('panel');
      setVoiceOpen(false); // ao desconectar, fecha o assistente (e não reabre sozinho ao reconectar)
    }
    else {
      setSetup(false);
      setOffline(null);
    }
  }, [live]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      {live && Platform.OS !== 'web' && <KeepAwake />}
      {!live && setup ? (
        <SettingsScreen settings={settings} update={update} lastDevice={o.lastDevice} onForget={o.forgetDevice} protocol="" sim={false} onBack={() => setSetup(false)} />
      ) : !live && offline ? (
        <>
          <View style={{ flex: 1 }}>
            {offline === 'trip' ? (
              <TripScreen trip={o.trip} onReset={o.resetTrip} onGoAi={() => setOffline('ai')} settings={settings} historyOnly />
            ) : (
              <AiScreen settings={settings} update={update} />
            )}
          </View>
          <View style={s.tabs}>
            <Pressable onPress={() => setOffline(null)} style={s.tab} accessibilityRole="button" accessibilityLabel={t('a11y.backToConnect')}>
              <Text style={{ color: C.dim, fontWeight: '800', fontSize: 11 }}>{t('tab.connect')}</Text>
            </Pressable>
            {([['trip', 'tab.trips'], ['ai', 'tab.ai']] as const).map(([k, label]) => (
              <Pressable key={k} onPress={() => setOffline(k)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: offline === k }}>
                <Text style={{ color: offline === k ? C.cyan : C.dim, fontWeight: '800', fontSize: 11 }}>{t(label)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : !live ? (
        <ConnectScreen
          status={o.status}
          message={o.message}
          found={o.found}
          onScan={o.startScan}
          onConnect={o.connect}
          onSim={o.simulateConnection}
          lastDevice={o.lastDevice}
          target={o.target}
          onConnectLast={() => o.lastDevice && o.connectTo(o.lastDevice)}
          onCancel={o.cancelConnect}
          onSettings={() => setSetup(true)}
          onHistory={() => setOffline('trip')}
        />
      ) : (
        <>
          <View style={{ flex: 1 }}>
            {tab === 'panel' && (
              <DashboardScreen
                sample={o.sample}
                speedHist={o.speedHist}
                topSpeed={o.trip.maxSpeed}
                perf={o.perf}
                settings={settings}
                reconnecting={o.status === 'reconnecting' ? o.message : null}
                hz={o.hz}
                protocol={o.protocol}
                sim={o.sim}
                onDisconnect={o.disconnect}
              />
            )}
            {tab === 'perf' && <PerformanceScreen perf={o.perf} trip={o.trip} sim={o.sim} />}
            {tab === 'trip' && <TripScreen trip={o.trip} onReset={o.resetTrip} onGoAi={() => setTab('ai')} settings={settings} />}
            {tab === 'codes' && (
              <CodesScreen dtcs={o.dtcs} onRead={o.readCodes} onClear={o.clearCodes} diag={o.diag} onFreeze={o.readFreeze} onReadiness={o.readReadiness} onInfo={o.readInfo} />
            )}
            {tab === 'ai' && <AiScreen settings={settings} update={update} />}
            {tab === 'settings' && (
              <SettingsScreen settings={settings} update={update} lastDevice={o.lastDevice} onForget={o.forgetDevice} protocol={o.protocol} sim={o.sim} />
            )}
          </View>
          <View style={s.tabs}>
            {TAB_KEYS.map(([key, label]) => (
              <Pressable key={key} onPress={() => setTab(key)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} accessibilityLabel={t(label).slice(2)}>
                <Text style={{ color: tab === key ? C.cyan : C.dim, fontWeight: '800', fontSize: 9 }} numberOfLines={1}>{t(label)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {/* o assistente de voz só existe com o carro conectado: nada de microfone antes disso */}
      {live ? <VoiceButton onPress={() => setVoiceOpen(true)} /> : null}
      <VoiceAssistant visible={voiceOpen && live} onClose={() => setVoiceOpen(false)} settings={settings} update={update} getContext={getContext} onGoAi={goAi} />
      {night ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#ff3d1f', mixBlendMode: 'multiply' }]} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingBottom: 6 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 14 },
});
