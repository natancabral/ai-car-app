import { useCallback, useRef, useState } from 'react';
import { langInfo, t, type Key } from './i18n';
import { joinText, SEND_PHRASE } from './voiceCommand';

// O reconhecimento de voz é código nativo: não existe no Expo Go. Se faltar, o app continua funcionando (por texto),
// em vez de cair na abertura. O resultado é fixo durante a vida do app, então os hooks abaixo são sempre os mesmos.
type Lib = typeof import('expo-speech-recognition');
let lib: Lib | null = null;
try {
  lib = require('expo-speech-recognition') as Lib;
  lib.ExpoSpeechRecognitionModule.isRecognitionAvailable(); // falha aqui se o módulo nativo não estiver no binário
} catch {
  lib = null;
}
const useSpeechRecognitionEvent: Lib['useSpeechRecognitionEvent'] = lib?.useSpeechRecognitionEvent ?? (() => {});
const Mod = lib?.ExpoSpeechRecognitionModule;

export const VOICE_NEEDS_BUILD = lib == null;

const ERROR_KEY: Record<string, Key> = {
  'not-allowed': 'voice.err.notAllowed',
  'service-not-allowed': 'voice.err.service',
  'language-not-supported': 'voice.err.lang',
  network: 'voice.err.network',
  'audio-capture': 'voice.err.audio',
};

/** Escuta contínua em pt-BR: junta os trechos finais e mostra o trecho em andamento. Recomeça sozinho se o sistema encerrar. */
export function useVoice() {
  const [listening, setListening] = useState(false);
  const [committed, setCommitted] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** pediu para ouvir e o sistema ainda não confirmou */
  const [starting, setStarting] = useState(false);
  const startTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const want = useRef(false); // o usuário quer continuar ouvindo
  const text = useRef('');
  const restarts = useRef(0);

  const begin = useCallback(() => {
    Mod?.start({
      lang: langInfo().speech,
      interimResults: true,
      continuous: true,
      contextualStrings: [SEND_PHRASE[langInfo().id], 'DashMind'],
      addsPunctuation: true,
    });
  }, []);

  const clearStartTimer = () => {
    if (startTimer.current) clearTimeout(startTimer.current);
    startTimer.current = null;
  };

  useSpeechRecognitionEvent('start', () => {
    clearStartTimer();
    setStarting(false);
    setListening(true);
  });
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    setInterim('');
    // o Android encerra a sessão após um silêncio: religa enquanto o usuário não parou
    if (want.current && restarts.current < 30) {
      restarts.current++;
      setTimeout(() => want.current && begin(), 250);
    }
  });
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results[0]?.transcript ?? '';
    restarts.current = 0;
    if (e.isFinal) {
      text.current = joinText(text.current, t);
      setCommitted(text.current);
      setInterim('');
    } else setInterim(t);
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return; // silêncio: o "end" religa
    want.current = false;
    clearStartTimer();
    setStarting(false);
    setError(ERROR_KEY[e.error] ? t(ERROR_KEY[e.error]) : t('voice.err.generic', { code: e.error, msg: e.message ?? '' }).trim());
  });

  const start = useCallback(async () => {
    setError(null);
    if (!Mod) {
      setError(t('voice.err.expoGo'));
      return;
    }
    setStarting(true);
    try {
      if (!Mod.isRecognitionAvailable()) throw new Error('indisponivel');
      const p = await Mod.requestPermissionsAsync();
      if (!p.granted) {
        setStarting(false);
        setError(t('voice.err.notAllowed'));
        return;
      }
      want.current = true;
      restarts.current = 0;
      begin();
      // se o sistema não confirmar o início, avisa em vez de ficar parado
      clearStartTimer();
      startTimer.current = setTimeout(() => {
        want.current = false;
        setStarting(false);
        setError(t('voice.err.noStart'));
      }, 6000);
    } catch (e) {
      want.current = false;
      clearStartTimer();
      setStarting(false);
      setError((e as Error).message === 'indisponivel' ? t('voice.err.unavailable') : t('voice.err.start', { msg: (e as Error).message }));
    }
  }, [begin]);

  const stop = useCallback(() => {
    want.current = false;
    clearStartTimer();
    setStarting(false);
    try {
      Mod?.stop();
    } catch {}
  }, []);

  /**
   * Apaga tudo o que foi dito. Se estiver ouvindo, aborta a sessão (sem resultado final, que traria o texto de volta);
   * o evento "end" religa o microfone e a escuta continua do zero.
   */
  const clear = useCallback(() => {
    text.current = '';
    setCommitted('');
    setInterim('');
    if (want.current) {
      try {
        Mod?.abort();
      } catch {}
    }
  }, []);

  /** substitui o texto (edição manual ou limpar) */
  const setText = useCallback((t: string) => {
    text.current = t;
    setCommitted(t);
  }, []);

  return { listening, starting, text: joinText(committed, interim), setText, clear, start, stop, error, available: !!Mod };
}
