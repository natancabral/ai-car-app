import type { PerfKind } from './perf';

export interface TripRow {
  id: number;
  started_at: number;
  ended_at: number | null;
  distance_km: number;
  moving_ms: number;
  max_speed: number;
  fuel_l: number;
  max_g: number;
  max_brake_g: number;
  sim: number;
  analysis: string | null;
  analysis_at: number | null;
}

export interface SampleRow {
  t: number;
  speed: number | null;
  rpm: number | null;
  tps: number | null;
  temp: number | null;
  load: number | null;
  volt: number | null;
  lph: number | null;
  accel: number | null;
  stft: number | null;
  ltft: number | null;
  gear: number | null;
}

export interface PerfRow {
  kind: PerfKind;
  seconds: number;
  meters: number;
  at: number;
}

export interface DtcLogRow {
  at: number;
  /** código (ex.: P0133) ou '-' quando o registro é "códigos apagados" */
  code: string;
  kind: 'Confirmado' | 'Pendente' | 'Apagado';
}

export type TripPatch = Partial<Omit<TripRow, 'id'>>;

export interface Store {
  createTrip(sim: boolean, startedAt: number): Promise<number>;
  updateTrip(id: number, patch: TripPatch): Promise<void>;
  addSamples(tripId: number, rows: SampleRow[]): Promise<void>;
  listTrips(): Promise<TripRow[]>;
  getTrip(id: number): Promise<TripRow | null>;
  getSamples(tripId: number): Promise<SampleRow[]>;
  deleteTrip(id: number): Promise<void>;
  addPerf(r: PerfRow, sim: boolean): Promise<void>;
  bestPerf(): Promise<Partial<Record<PerfKind, PerfRow>>>;
  /** soma de viagens reais (não simuladas) — usada na calibração do consumo */
  realTotals(): Promise<{ distanceKm: number; fuelL: number }>;
  /** todos os recordes/medições, inclusive de simulador (para o backup) */
  listPerf(): Promise<(PerfRow & { sim: number })[]>;
  /** histórico de leituras de códigos de falha */
  addDtcLog(rows: DtcLogRow[]): Promise<void>;
  listDtcLog(): Promise<DtcLogRow[]>;
  /** importa um registro de falha; false se já existir */
  insertDtcLog(r: DtcLogRow): Promise<boolean>;
  /** importa uma viagem completa; devolve null se já existir (mesmo início e origem) */
  insertTrip(row: Omit<TripRow, 'id'>, samples: SampleRow[]): Promise<number | null>;
  /** importa uma medição; devolve false se já existir */
  insertPerf(r: PerfRow, sim: number): Promise<boolean>;
}


