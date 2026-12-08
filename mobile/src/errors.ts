import { Alert, Platform } from 'react-native';

import { t } from './i18n';
import { AppError } from './errors-core';
export { AppError };

/** Traduz erros conhecidos para uma explicação no idioma atual. Erros nossos já chegam como AppError (traduzidos). */
export function explain(e: unknown): { friendly: string; technical: string } {
  if (e instanceof AppError) return { friendly: e.friendly, technical: e.technical };
  const err = e as { message?: string; errorCode?: number; reason?: string };
  const tech = [err?.message ?? String(e), err?.errorCode != null ? `errorCode: ${err.errorCode}` : '', err?.reason ? `reason: ${err.reason}` : '']
    .filter(Boolean)
    .join('\n');
  const m = tech.toLowerCase();
  let friendly = t('err.generic');
  if (/nativeeventemitter|createclient|native module|null is not an object/.test(m)) friendly = t('err.noBle');
  else if (/poweredoff|powered off/.test(m)) friendly = t('err.btOff');
  else if (/unable to connect|no data/.test(m)) friendly = t('err.carNoResponse');
  else if (/timeout/.test(m)) friendly = t('err.timeout');
  else if (/characteristic/.test(m)) friendly = t('err.notElm');
  else if (/disconnected/.test(m)) friendly = t('err.disconnected');
  else if (/not found|devicenotfound|connectionfailed|connect/.test(m)) friendly = t('err.cantConnect');
  return { friendly, technical: tech };
}

function dialog(title: string, body: string, buttons: { text: string; onPress?: () => void }[]) {
  if (Platform.OS === 'web') {
    const more = buttons.find((b) => b.text === t('err.details'));
    window.alert(`${title}\n\n${body}`);
    more?.onPress?.();
  } else Alert.alert(title, body, buttons);
}

/** Alerta amigável + botão que abre outro alerta com o erro técnico completo. */
export function showError(e: unknown, title = t('err.title')) {
  const { friendly, technical } = explain(e);
  console.warn('[DashMind]', technical);
  dialog(title, friendly, [
    { text: t('err.details'), onPress: () => dialog(t('err.details'), technical, [{ text: t('common.close') }]) },
    { text: t('common.ok') },
  ]);
  return friendly;
}
