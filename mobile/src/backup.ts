import { userError } from './errors-core';
import { t } from './i18n';
import type { DtcLogRow, SampleRow, Store, TripRow } from './dbTypes';
import type { PerfKind } from './perf';

const FORMAT = 'dashmind-backup';
/** nome antigo do formato (o app se chamava de outra forma): continua aceito na restauração */
const LEGACY_FORMAT = 'vitara-obd-backup';
const VERSION = 1;

const COLS: (keyof SampleRow)[] = ['t', 'speed', 'rpm', 'tps', 'temp', 'load', 'volt', 'lph', 'accel', 'stft', 'ltft', 'gear'];

type TripData = Omit<TripRow, 'id'>;

export interface Backup {
  format: typeof FORMAT;
  version: number;
  exportedAt: number;
  /** ordem das colunas de cada amostra (arrays compactos, em vez de objetos repetidos) */
  sampleColumns: string[];
  trips: { trip: TripData; samples: (number | null)[][] }[];
  perf: { kind: PerfKind; seconds: number; meters: number; at: number; sim: number }[];
  /** histórico de códigos de falha (ausente em backups antigos) */
  dtcLog?: DtcLogRow[];
}

export interface RestoreResult {
  trips: number;
  skipped: number;
  perf: number;
  dtc: number;
}

/** Junta todas as viagens (com amostras e análises da IA) e medições num único objeto. */
export async function buildBackup(store: Store): Promise<Backup> {
  const trips = await store.listTrips();
  const out: Backup['trips'] = [];
  for (const { id, ...trip } of trips) {
    const rows = await store.getSamples(id);
    out.push({ trip, samples: rows.map((r) => COLS.map((c) => r[c])) });
  }
  return { format: FORMAT, version: VERSION, exportedAt: Date.now(), sampleColumns: COLS as string[], trips: out, perf: await store.listPerf(), dtcLog: await store.listDtcLog() };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Valida e converte o conteúdo de um arquivo de backup. Lança erro em português se não servir. */
export function parseBackup(text: string): Backup {
  let b: Partial<Backup>;
  try {
    b = JSON.parse(text);
  } catch {
    throw userError(t('bk.notJson'));
  }
  if (!b || (b.format !== FORMAT && b.format !== LEGACY_FORMAT)) throw userError(t('bk.notBackup'));
  if (!isNum(b.version) || b.version > VERSION) throw userError(t('bk.newer'));
  if (!Array.isArray(b.trips) || !Array.isArray(b.perf)) throw userError(t('bk.incomplete'));
  const cols = b.sampleColumns;
  if (!Array.isArray(cols) || cols.length !== COLS.length || cols.some((c, i) => c !== COLS[i])) throw userError(t('bk.columns'));
  for (const item of b.trips) {
    if (!item?.trip || !isNum(item.trip.started_at) || !Array.isArray(item.samples)) throw userError(t('bk.badTrip'));
  }
  return b as Backup;
}

/** Restaura sem duplicar: viagens/medições que já existem (mesmo início e origem) são puladas. */
export async function restoreBackup(store: Store, text: string): Promise<RestoreResult> {
  const b = parseBackup(text);
  const res: RestoreResult = { trips: 0, skipped: 0, perf: 0, dtc: 0 };
  for (const { trip, samples } of b.trips) {
    const rows = samples.map((a) => Object.fromEntries(COLS.map((c, i) => [c, a[i] ?? null])) as unknown as SampleRow);
    const base: TripData = {
      started_at: trip.started_at,
      ended_at: trip.ended_at ?? null,
      distance_km: trip.distance_km ?? 0,
      moving_ms: trip.moving_ms ?? 0,
      max_speed: trip.max_speed ?? 0,
      fuel_l: trip.fuel_l ?? 0,
      max_g: trip.max_g ?? 0,
      max_brake_g: trip.max_brake_g ?? 0,
      sim: trip.sim ? 1 : 0,
      analysis: trip.analysis ?? null,
      analysis_at: trip.analysis_at ?? null,
    };
    if ((await store.insertTrip(base, rows)) == null) res.skipped++;
    else res.trips++;
  }
  for (const p of b.perf) if (await store.insertPerf({ kind: p.kind, seconds: p.seconds, meters: p.meters, at: p.at }, p.sim ? 1 : 0)) res.perf++;
  for (const d of b.dtcLog ?? []) if (await store.insertDtcLog(d)) res.dtc++;
  return res;
}

export const backupName = (d = new Date()) => `dashmind-backup-${d.toISOString().slice(0, 10)}.json`;
