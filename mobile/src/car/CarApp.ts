import { AppRegistry, Platform } from 'react-native';
import { ErrorUtil, HybridAutoPlay, ListTemplate, type MultiSection } from '@iternio/react-native-auto-play';
import { getCarState, subscribeCarState } from './bridge';
import { buildCarView } from './view';

/** Mesmo nome usado no plugins/withCarApp.js (o AppDelegate cria esta view para ligar o JS). */
const HEADLESS_MODULE = 'DashMindCarHeadless';

/** O CarPlay limita a frequência de atualização das listas; mais que isso é desperdício. */
const MIN_UPDATE_MS = 1500;

function toSections(): MultiSection<ListTemplate>[] {
  return buildCarView(getCarState()).map((sec) => ({
    type: 'default',
    title: sec.title,
    items: sec.rows.map((r) =>
      r.action === 'reconnect'
        ? { type: 'default', title: { text: r.title }, detailedText: r.detail ? { text: r.detail } : undefined, onPress: () => getCarState().reconnect?.() }
        : { type: 'text', title: { text: r.title }, detailedText: r.detail ? { text: r.detail } : undefined },
    ),
  }));
}

const ignoreEndedSession = (e: unknown) => {
  if (!ErrorUtil.isTemplateNotFoundError(e)) console.warn('[car]', e);
};

/**
 * Registra a tela do CarPlay / Android Auto. Chamado uma vez no index.ts, antes do App.
 * A tela é uma lista (template nativo): status da conexão, leituras do motor e alertas.
 */
export function registerCarApp() {
  if (Platform.OS === 'web') return;

  // O AppDelegate cria esta view quando o app é aberto só pelo CarPlay, para carregar o JS.
  AppRegistry.registerComponent(HEADLESS_MODULE, () => () => null);

  let stop: (() => void) | null = null;

  HybridAutoPlay.addListener('didConnect', (sessionId) => {
    stop?.();
    const template = new ListTemplate({ title: { text: 'DashMind' }, sections: toSections() });
    template.setRootTemplate().catch(ignoreEndedSession);

    let last = JSON.stringify(buildCarView(getCarState()));
    let lastAt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
      timer = null;
      if (HybridAutoPlay.getCurrentSessionId() !== sessionId) return;
      const view = JSON.stringify(buildCarView(getCarState()));
      if (view === last) return;
      last = view;
      lastAt = Date.now();
      template.updateSections(toSections()).catch(ignoreEndedSession);
    };

    const unsubscribe = subscribeCarState(() => {
      if (timer) return;
      timer = setTimeout(flush, Math.max(0, lastAt + MIN_UPDATE_MS - Date.now()));
    });

    stop = () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
      stop = null;
    };
  });

  HybridAutoPlay.addListener('didDisconnect', () => stop?.());
}
