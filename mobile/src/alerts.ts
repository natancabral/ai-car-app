import { t } from './i18n';
import type { Sample } from './obd/types';
import type { Settings } from './settings';

export interface Alert {
  id: string;
  text: string;
  level: 'warn' | 'crit';
}

/** Alertas de condução a partir da amostra atual. */
export function computeAlerts(s: Sample, cfg: Settings): Alert[] {
  if (!cfg.alerts) return [];
  const out: Alert[] = [];
  const engineOn = (s.rpm ?? 0) > 300;
  if (s.temp != null && s.temp >= cfg.tempLimit + 7) out.push({ id: 'temp', level: 'crit', text: t('alert.overheat', { t: Math.round(s.temp) }) });
  else if (s.temp != null && s.temp >= cfg.tempLimit) out.push({ id: 'temp', level: 'warn', text: t('alert.tempHigh', { t: Math.round(s.temp) }) });
  if (s.volt != null && engineOn && s.volt < 12.5) out.push({ id: 'volt-low', level: 'warn', text: t('alert.voltLow', { v: s.volt.toFixed(1) }) });
  if (s.volt != null && s.volt > 15) out.push({ id: 'volt-high', level: 'crit', text: t('alert.voltHigh', { v: s.volt.toFixed(1) }) });
  if (s.mil) out.push({ id: 'mil', level: 'warn', text: t('alert.mil') });
  return out;
}

/** Cor do conta-giros/borda para a luz de troca de marcha: 0 = nada, 1 = aproximando, 2 = trocar agora. */
export function shiftLevel(rpm: number, shiftRpm: number): 0 | 1 | 2 {
  if (rpm >= shiftRpm) return 2;
  if (rpm >= shiftRpm - 500) return 1;
  return 0;
}
