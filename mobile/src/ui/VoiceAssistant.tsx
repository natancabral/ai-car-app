import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type KeyboardEvent } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { aiConfig, askAssistant, quickHistory, type AssistantContext, type Turn } from '../assistant';
import { getStore } from '../db';
import { explain } from '../errors';
import { langInfo, t } from '../i18n';
import { providerInfo } from '../llm';
import { getApiKey } from '../secret';
import type { Settings } from '../settings';
import { useVoice } from '../useVoice';
import { detectSendCommand, SEND_PHRASE } from '../voiceCommand';
import { C } from './theme';

/** Botão discreto (alvo de toque de 48 px) com o símbolo de IA. */
export function VoiceButton({ onPress }: { onPress: () => void }) {
  const { width, height } = useWindowDimensions();
  const top = width > height ? 10 : undefined;
  return (
    <Pressable onPress={onPress} hitSlop={4} style={({ pressed }) => [s.fab, top !== undefined && { top }, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={t('voice.open')}>
      <Svg width={24} height={24} viewBox="0 0 24 24">
        <Path d="M10 3 L12 10 L19 12 L12 14 L10 21 L8 14 L1 12 L8 10 Z" fill={C.cyan} fillOpacity={0.9} />
        <Path d="M19 2 L20 5 L23 6 L20 7 L19 10 L18 7 L15 6 L18 5 Z" fill={C.violet} fillOpacity={0.9} />
        <Circle cx={5} cy={19} r={1.3} fill={C.dim} />
      </Svg>
    </Pressable>
  );
}

type Phase = 'idle' | 'thinking';
type Mood = 'idle' | 'listening' | 'thinking' | 'speaking';

const MOOD: Record<Mood, { color: [string, string]; label: () => string }> = {
  idle: { color: ['#3b4a6b', '#232b3f'], label: () => t('voice.tap') },
  listening: { color: [C.cyan, C.blue], label: () => t('voice.listening') },
  thinking: { color: [C.amber, C.orange], label: () => t('voice.thinking') },
  speaking: { color: [C.violet, C.blue], label: () => t('voice.speaking') },
};

const MIC = 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z';

/** Orbe que pulsa conforme o estado: ouvindo, pensando, falando. */
function Orb({ mood, size, onPress, label }: { mood: Mood; size: number; onPress: () => void; label: string }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    pulse.setValue(0);
    if (mood === 'idle') return;
    const speed = mood === 'listening' ? 1100 : mood === 'speaking' ? 700 : 1600;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: speed, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: speed, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [mood, pulse]);

  const [c0, c1] = MOOD[mood].color;
  const glow = size * 1.7;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: glow, height: glow, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.7] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.08] }) }] }}>
        <Svg width={glow} height={glow}>
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0.45" stopColor={c0} stopOpacity={0.9} />
              <Stop offset="1" stopColor={c1} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill="url(#glow)" />
        </Svg>
      </Animated.View>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="orb" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c0} />
            <Stop offset="1" stopColor={c1} />
          </LinearGradient>
        </Defs>
        <Circle cx={50} cy={50} r={48} fill="url(#orb)" />
        <Circle cx={50} cy={50} r={48} fill="none" stroke="#fff" strokeOpacity={0.18} strokeWidth={1.5} />
        <Path transform="translate(26 26) scale(2)" d={MIC} fill="#fff" fillOpacity={mood === 'idle' ? 0.7 : 1} />
      </Svg>
    </Pressable>
  );
}

const Trash = () => (
  <Svg width={22} height={22} viewBox="0 0 24 24">
    <Path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill={C.text} fillOpacity={0.85} />
  </Svg>
);

const Speaker = ({ on }: { on: boolean }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24">
    <Path d="M3 9v6h4l5 4V5L7 9H3z" fill={on ? C.cyan : C.dim} />
    {on ? <Path d="M15 8.5a4.5 4.5 0 0 1 0 7M17.5 6a8 8 0 0 1 0 12" stroke={C.cyan} strokeWidth={2} strokeLinecap="round" fill="none" /> : <Path d="M16 9l5 6M21 9l-5 6" stroke={C.dim} strokeWidth={2} strokeLinecap="round" />}
  </Svg>
);

interface Props {
  visible: boolean;
  onClose: () => void;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  /** foto atual do carro, lida no momento do envio */
  getContext: () => AssistantContext;
  onGoAi: () => void;
}

export function VoiceAssistant({ visible, onClose, settings, update, getContext, onGoAi }: Props) {
  const voice = useVoice();
  const [phase, setPhase] = useState<Phase>('idle');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [problem, setProblem] = useState<{ text: string; needsKey?: boolean } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [kb, setKb] = useState(0);
  const busy = useRef(false);
  const provider = providerInfo(settings.aiProvider);

  // O teclado não empurra o conteúdo dentro de um Modal. Mede o quanto ele realmente cobre o modal (a janela pode ou não
  // redimensionar sozinha, conforme o sistema) e reserva só esse espaço, no iOS e no Android.
  const rootRef = useRef<{ measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null>(null);
  const kbTop = useRef<number | null>(null);
  const recalc = useCallback(() => {
    const top = kbTop.current;
    if (top == null) return setKb(0);
    rootRef.current?.measureInWindow((_x, y, _w, h) => setKb(Math.max(0, Math.round(y + h - top))));
  }, []);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e: KeyboardEvent) => {
      kbTop.current = e.endCoordinates.screenY;
      recalc();
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      kbTop.current = null;
      setKb(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [recalc]);

  // abre já ouvindo; ao fechar, para de ouvir e de falar
  useEffect(() => {
    if (visible) {
      setProblem(null);
      void voice.start();
    } else {
      voice.stop();
      Speech.stop();
      setSpeaking(false);
      Keyboard.dismiss();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const send = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q || busy.current) return;
      busy.current = true;
      voice.stop();
      Speech.stop();
      Keyboard.dismiss();
      voice.setText(''); // consome o texto: sem isso o comando "enviar agora" dispararia de novo
      setProblem(null);
      setPhase('thinking');
      let ok = false;
      try {
        const key = await getApiKey(settings.aiProvider);
        if (!key) {
          setProblem({ text: t('voice.needKey', { p: provider.label }), needsKey: true });
          return;
        }
        const ctx = getContext();
        const history = await getStore().then(quickHistory).catch(() => undefined);
        const answer = await askAssistant(q, history ? { ...ctx, historico: history } : ctx, turns, aiConfig(settings, key));
        ok = true;
        setTurns((prev) => [...prev, { q, a: answer }].slice(-8));
        if (settings.voiceTts) {
          setSpeaking(true);
          Speech.speak(answer, { language: langInfo().speech, onDone: () => setSpeaking(false), onStopped: () => setSpeaking(false), onError: () => setSpeaking(false) });
        }
      } catch (e) {
        setProblem({ text: explain(e).friendly });
        console.warn('[DashMind] assistente:', explain(e).technical);
      } finally {
        // se falhou (sem chave, sem internet…), devolve a pergunta ao campo para tentar de novo
        if (!ok) voice.setText(q);
        setPhase('idle');
        busy.current = false;
      }
    },
    [settings, provider.label, getContext, turns, voice],
  );

  // comando de voz "enviar agora"
  useEffect(() => {
    if (!visible || phase !== 'idle') return;
    const cmd = detectSendCommand(voice.text);
    if (!cmd.found) return;
    if (cmd.text) void send(cmd.text);
    else voice.setText(''); // só disse o comando, sem pergunta: limpa e continua ouvindo
  }, [voice.text, visible, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const mood: Mood = phase === 'thinking' ? 'thinking' : speaking ? 'speaking' : voice.listening || voice.starting ? 'listening' : 'idle';
  const typed = detectSendCommand(voice.text).text;
  const last = turns[turns.length - 1];
  // tela baixa (celular deitado ou central de 7"): orbe menor e conteúdo colado no topo
  const { height: winH } = useWindowDimensions();
  const short = winH < 560;
  const small = kb > 0 || short;

  const toggleMic = () => {
    if (voice.listening || voice.starting) return voice.stop();
    Speech.stop();
    setSpeaking(false);
    setProblem(null);
    void voice.start();
  };

  const error = voice.error;

  return (
    <Modal visible={visible} animationType="fade" transparent statusBarTranslucent onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View ref={(r) => void (rootRef.current = r)} onLayout={recalc} style={s.root}>
        <View style={[s.panel, { paddingTop: short ? 14 : 48, paddingBottom: kb > 0 ? kb + 8 : short ? 12 : 24 }]}>
          <View style={s.top}>
            <Pressable
              onPress={() => {
                update({ voiceTts: !settings.voiceTts });
                Speech.stop();
                setSpeaking(false);
              }}
              style={s.round}
              hitSlop={6}
              accessibilityRole="switch"
              accessibilityState={{ checked: settings.voiceTts }}
              accessibilityLabel={t('voice.readAloud')}
            >
              <Speaker on={settings.voiceTts} />
            </Pressable>
            <Pressable onPress={onClose} style={s.round} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('voice.closeA11y')}>
              <Text style={{ color: C.text, fontSize: 20 }}>✕</Text>
            </Pressable>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.body, short && { justifyContent: 'flex-start' }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Orb mood={mood} size={small ? 60 : 112} onPress={toggleMic} label={voice.listening || voice.starting ? t('voice.stopListening') : t('voice.speak')} />
            <Text style={[s.status, { color: MOOD[mood].color[0] }]}>{voice.starting && !voice.listening ? t('voice.starting') : MOOD[mood].label()}</Text>

            {error ? <Text style={s.error}>{error}</Text> : null}
            {problem ? (
              <View style={s.problem}>
                <Text style={s.problemTxt}>{problem.text}</Text>
                {problem.needsKey ? (
                  <Pressable onPress={() => { onClose(); onGoAi(); }} hitSlop={8}>
                    <Text style={{ color: C.cyan, fontWeight: '800', marginTop: 6 }}>{t('trip.openAi')}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <View style={s.inputWrap}>
            <TextInput
              value={voice.text}
              onChangeText={voice.setText}
              placeholder={voice.listening ? t('voice.placeholderListening') : t('voice.placeholder')}
              placeholderTextColor="#4a5675"
              multiline
              editable={phase === 'idle'}
              style={[s.input, voice.text ? { paddingHorizontal: 52, height: Math.min(170, 32 * Math.max(1, Math.ceil(voice.text.length / (short ? 40 : 20))) + 8) } : null]}
              accessibilityLabel={t('voice.inputA11y')}
            />
            {voice.text ? (
              <Pressable onPress={voice.clear} style={s.trash} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('voice.clear')}>
                <Trash />
              </Pressable>
            ) : null}
            </View>

            {last && !voice.text ? (
              <View style={s.answer}>
                <Text style={s.q} numberOfLines={2}>{last.q}</Text>
                <Text style={s.a} selectable>{last.a}</Text>
              </View>
            ) : null}
          </ScrollView>

          <Pressable
            disabled={phase !== 'idle' || !typed}
            onPress={() => void send(typed)}
            style={[s.send, (phase !== 'idle' || !typed) && { opacity: 0.35 }]}
            accessibilityRole="button"
            accessibilityLabel={t('voice.send')}
          >
            <Text style={s.sendTxt}>{t('voice.send')}</Text>
          </Pressable>
          {kb === 0 && !short ? <Text style={s.hint}>{t('voice.sayCmd', { cmd: SEND_PHRASE[langInfo().id] })}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fab: { position: 'absolute', top: 46, left: 10, zIndex: 20, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(16,20,31,0.72)', borderWidth: 1, borderColor: 'rgba(34,211,238,0.35)' },
  root: { flex: 1, backgroundColor: '#05070c' },
  panel: { flex: 1, paddingTop: 48, paddingHorizontal: 20 },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 8 },
  status: { fontSize: 13, fontWeight: '800', letterSpacing: 3, textTransform: 'uppercase' },
  inputWrap: { width: '100%', justifyContent: 'center' },
  trash: { position: 'absolute', right: 0, top: 0, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  input: { width: '100%', color: C.text, fontSize: 24, lineHeight: 32, fontWeight: '600', textAlign: 'center', minHeight: 40, maxHeight: 170, paddingHorizontal: 4 },
  error: { color: C.amber, fontSize: 13, lineHeight: 19, textAlign: 'center', paddingHorizontal: 8 },
  problem: { backgroundColor: 'rgba(244,63,94,0.12)', borderColor: 'rgba(244,63,94,0.6)', borderWidth: 1, borderRadius: 14, padding: 12, alignItems: 'center' },
  problemTxt: { color: C.text, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  answer: { width: '100%', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20, padding: 18, gap: 8, marginTop: 6 },
  q: { color: C.cyan, fontSize: 13, fontWeight: '700' },
  a: { color: C.text, fontSize: 22, lineHeight: 31, fontWeight: '600' },
  send: { height: 52, borderRadius: 26, backgroundColor: C.cyan, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  sendTxt: { color: '#04121a', fontSize: 18, fontWeight: '800' },
  hint: { color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 8 },
});
