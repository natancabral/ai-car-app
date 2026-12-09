import type { Alert } from '../alerts';
import type { Sample, SavedDevice, Status } from '../obd/types';

/**
 * Estado que a tela do carro (CarPlay / Android Auto) mostra. O App do celular publica aqui;
 * a tela do carro só lê. Assim o carro não depende de React nem do hook useObd.
 */
export interface CarState {
  /** false até o App do celular montar (app aberto só pelo carro, sem a tela do celular) */
  appReady: boolean;
  status: Status;
  sim: boolean;
  sample: Sample;
  alerts: Alert[];
  dtcCount: number | null;
  lastDevice: SavedDevice | null;
  /** reconecta ao último adaptador; undefined quando não há o que reconectar */
  reconnect?: () => void;
}

let state: CarState = { appReady: false, status: 'idle', sim: false, sample: { t: 0 }, alerts: [], dtcCount: null, lastDevice: null };
const listeners = new Set<(s: CarState) => void>();

export const getCarState = () => state;

export function publishCarState(next: Omit<CarState, 'appReady'>) {
  state = { ...next, appReady: true };
  listeners.forEach((l) => l(state));
}

export function subscribeCarState(fn: (s: CarState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
