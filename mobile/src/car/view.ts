import { t } from '../i18n';
import type { CarState } from './bridge';

export interface CarRow {
  title: string;
  detail?: string;
  /** ação ao tocar; sem ela a linha é só texto */
  action?: 'reconnect';
}

export interface CarSection {
  title: string;
  rows: CarRow[];
}

const num = (v: number | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits));

/**
 * Conteúdo da tela do carro a partir do estado do app. Função pura: fácil de testar e de comparar
 * (o carro só é atualizado quando o resultado muda).
 */
export function buildCarView(s: CarState): CarSection[] {
  const live = s.status === 'live' || s.status === 'reconnecting';

  const status: CarRow[] = [];
  if (!s.appReady) status.push({ title: t('car.offline'), detail: t('car.openPhone') });
  else if (s.status === 'live') status.push({ title: s.sim ? t('car.sim') : t('car.live'), detail: s.lastDevice?.name });
  else if (s.status === 'reconnecting') status.push({ title: t('car.reconnecting'), detail: s.lastDevice?.name });
  else if (s.status === 'connecting' || s.status === 'initializing') status.push({ title: t('car.connecting') });
  else {
    status.push({ title: t('car.offline'), detail: s.lastDevice ? undefined : t('car.openPhone') });
    if (s.lastDevice && s.reconnect) status.push({ title: t('car.reconnect', { name: s.lastDevice.name }), action: 'reconnect' });
  }

  const sections: CarSection[] = [{ title: t('car.status'), rows: status }];
  if (!live) return sections;

  const x = s.sample;
  sections.push({
    title: t('car.engine'),
    rows: [
      { title: t('car.speed'), detail: `${num(x.speed)} km/h` },
      { title: t('car.rpm'), detail: num(x.rpm) },
      { title: t('car.temp'), detail: `${num(x.temp)} °C` },
      { title: t('car.battery'), detail: `${num(x.volt, 1)} V` },
      { title: t('car.fuel'), detail: `${num(x.lph, 1)} L/h` },
      { title: t('car.gear'), detail: x.gear == null ? '—' : x.gear === 0 ? 'N' : String(x.gear) },
    ],
  });

  const alerts: CarRow[] = s.alerts.map((a) => ({ title: a.text }));
  if (s.dtcCount) alerts.push({ title: t('car.codes', { n: s.dtcCount }) });
  if (alerts.length === 0) alerts.push({ title: t('car.noAlerts') });
  sections.push({ title: t('car.alerts'), rows: alerts });

  return sections;
}
