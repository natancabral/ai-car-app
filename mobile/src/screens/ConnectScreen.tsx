import React from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { Found, SavedDevice, Status } from '../obd/types';
import { t } from '../i18n';
import { playIgnition } from '../ignition';
import { Logo } from '../ui/Logo';
import { C } from '../ui/theme';

interface Props {
  status: Status;
  message: string;
  found: Found[];
  onScan: () => void;
  onConnect: (id: string) => void;
  onSim: () => void;
  lastDevice: SavedDevice | null;
  /** dispositivo sendo conectado agora (conexão automática ou manual) */
  target: SavedDevice | null;
  onConnectLast: () => void;
  onCancel: () => void;
  onSettings: () => void;
  onHistory: () => void;
}

const looksLikeObd = (n: string) => /obd|elm|vgate|icar|vlink|viecar|veepeak|carista|bluedriver|obdii|v-?link/i.test(n);

export function ConnectScreen({ status, message, found, onScan, onConnect, onSim, lastDevice, target, onConnectLast, onCancel, onSettings, onHistory }: Props) {
  const busy = status === 'scanning' || status === 'connecting' || status === 'initializing';
  const sorted = [...found].sort((a, b) => Number(looksLikeObd(b.name)) - Number(looksLikeObd(a.name)));
  return (
    <View style={s.root}>
      <Pressable onPress={onSettings} hitSlop={12} style={s.gear}>
        <Text style={{ color: C.dim, fontSize: 22 }}>⚙</Text>
      </Pressable>
      <View style={s.hero}>
        <View style={s.logo}>
          <Logo size={50} />
        </View>
        <Text style={s.title}>{t('app.name')}</Text>
        <Text style={s.sub}>{t('connect.subtitle')}</Text>
      </View>

      {target ? (
        <View style={s.auto}>
          <ActivityIndicator color={C.cyan} />
          <View style={{ flex: 1 }}>
            <Text style={s.autoTitle}>{status === 'initializing' ? message : t('connect.connecting', { name: target.name })}</Text>
            <Text style={s.autoSub}>{t('connect.keyOn')}</Text>
          </View>
          <Pressable onPress={onCancel} hitSlop={10} style={s.autoBtn}>
            <Text style={{ color: C.text, fontWeight: '700', fontSize: 12 }}>{t('connect.chooseOther')}</Text>
          </Pressable>
        </View>
      ) : lastDevice && !busy ? (
        <Pressable onPress={onConnectLast} style={({ pressed }) => [s.auto, pressed && { opacity: 0.7 }]}>
          <Text style={{ fontSize: 20 }}>🔁</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.autoTitle}>{t('connect.connectTo', { name: lastDevice.name })}</Text>
            <Text style={s.autoSub}>{t('connect.lastUsed')}</Text>
          </View>
        </Pressable>
      ) : null}

      <Pressable disabled={busy} onPress={() => { playIgnition(); onScan(); }} style={({ pressed }) => [{ opacity: pressed || busy ? 0.7 : 1 }]}>
        <LinearGradient colors={[C.cyan, C.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btn}>
          {busy ? <ActivityIndicator color="#04121a" /> : null}
          <Text style={s.btnTxt}>{status === 'scanning' ? t('connect.searching') : busy && !target ? message : t('connect.scan')}</Text>
        </LinearGradient>
      </Pressable>

      <Pressable disabled={busy} onPress={onHistory} style={s.hist} accessibilityRole="button">
        <Text style={{ color: C.text, fontWeight: '700', fontSize: 14 }}>📊 {t('connect.history')}</Text>
        <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }}>{t('connect.historySub')}</Text>
      </Pressable>

      <Pressable disabled={busy} onPress={() => { playIgnition(); onSim(); }} hitSlop={10} style={s.simLink}>
        <Text style={s.simTxt}>{t('connect.simulate')}</Text>
      </Pressable>

      {status === 'error' && <Text style={s.err}>⚠️ {message}</Text>}

      <FlatList
        style={{ marginTop: 16 }}
        data={sorted}
        keyExtractor={(d) => d.id}
        ListEmptyComponent={
          <Text style={s.hint}>
            {Platform.OS === 'web'
              ? t('connect.hintWeb')
              : t('connect.hint')}
          </Text>
        }
        renderItem={({ item }) => {
          const obd = looksLikeObd(item.name);
          return (
            <Pressable disabled={busy} onPress={() => onConnect(item.id)} style={({ pressed }) => [s.dev, obd && s.devObd, pressed && { opacity: 0.6 }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.devName}>{item.name}</Text>
                <Text style={s.devId}>{item.id}</Text>
              </View>
              {obd && <Text style={s.badge}>OBD</Text>}
              <Text style={s.rssi}>{item.rssi ?? '–'} dBm</Text>
            </Pressable>
          );
        }}
      />

    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, padding: 20, paddingTop: 56 },
  gear: { position: 'absolute', top: 48, right: 20, zIndex: 1 },
  hero: { alignItems: 'center', marginBottom: 28 },
  logo: { width: 72, height: 72, borderRadius: 22, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  title: { color: C.text, fontSize: 30, fontWeight: '800', letterSpacing: 0.5 },
  sub: { color: C.dim, fontSize: 14, marginTop: 6, textAlign: 'center' },
  btn: { height: 54, borderRadius: 16, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { color: '#04121a', fontSize: 17, fontWeight: '800' },
  err: { color: C.red, marginTop: 14, textAlign: 'center' },
  hint: { color: C.dim, textAlign: 'center', lineHeight: 21, marginTop: 24, paddingHorizontal: 12 },
  dev: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 10 },
  devObd: { borderColor: C.cyan },
  devName: { color: C.text, fontSize: 16, fontWeight: '700' },
  devId: { color: C.dim, fontSize: 11, marginTop: 2 },
  badge: { color: '#04121a', backgroundColor: C.cyan, fontWeight: '800', fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden', marginRight: 10 },
  rssi: { color: C.dim, fontSize: 12 },
  auto: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.cyan, padding: 14, marginBottom: 14 },
  autoTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  autoSub: { color: C.dim, fontSize: 12, marginTop: 2 },
  autoBtn: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card2, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  hist: { alignItems: 'center', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingVertical: 12, marginTop: 12 },
  simLink: { alignSelf: 'center', marginTop: 12, paddingVertical: 4 },
  simTxt: { color: C.dim, fontSize: 12, opacity: 0.6, textDecorationLine: 'underline' },
});
