import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_LANG, isLang, type Lang } from './i18n';
import type { Provider } from './llm';
import { load, save } from './store';

export interface Settings {
  /** RPM onde começa a faixa vermelha do conta-giros */
  redline: number;
  /** conecta sozinho no último adaptador ao abrir o app */
  autoConnect: boolean;
  /** tenta reconectar se a conexão cair durante o uso */
  autoReconnect: boolean;
  /** RPM em que a luz de troca de marcha pisca */
  shiftRpm: number;
  /** cilindrada (L) e rendimento volumétrico, usados no consumo estimado por MAP */
  disp: number;
  ve: number;
  alerts: boolean;
  /** temperatura (°C) a partir da qual avisa */
  tempLimit: number;
  /** vibração no limite de RPM e nos alertas */
  haptics: boolean;
  night: 'auto' | 'on' | 'off';
  /** provedor de IA e modelo escolhido por provedor (vazio = padrão) */
  aiProvider: Provider;
  aiModels: Partial<Record<Provider, string>>;
  /** o assistente de voz lê a resposta em voz alta */
  voiceTts: boolean;
  /** idioma da interface, da voz e das respostas da IA */
  lang: Lang;
}

export const DEFAULT_SETTINGS: Settings = {
  redline: 5800,
  autoConnect: true,
  autoReconnect: true,
  shiftRpm: 5200,
  disp: 2.0,
  ve: 0.75,
  alerts: true,
  tempLimit: 100,
  haptics: true,
  night: 'auto',
  aiProvider: 'anthropic',
  aiModels: {},
  voiceTts: true,
  lang: DEFAULT_LANG,
};

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    load('settings', DEFAULT_SETTINGS).then((s) => {
      setSettings({ ...s, lang: isLang(s.lang) ? s.lang : DEFAULT_LANG });
      setLoaded(true);
    });
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      save('settings', next);
      return next;
    });
  }, []);

  return { settings, update, loaded };
}
