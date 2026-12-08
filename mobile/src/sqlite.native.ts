import * as SQLite from 'expo-sqlite';
import type { DtcLogRow, PerfRow, SampleRow, Store, TripRow, TripPatch } from './dbTypes';

const COLS: (keyof SampleRow)[] = ['t', 'speed', 'rpm', 'tps', 'temp', 'load', 'volt', 'lph', 'accel', 'stft', 'ltft', 'gear'];

export async function openSqlite(): Promise<Store> {
  const db = await SQLite.openDatabaseAsync('dashmind.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS trips (
      id INTEGER PRIMARY KEY AUTOINCREMENT, started_at INTEGER NOT NULL, ended_at INTEGER,
      distance_km REAL DEFAULT 0, moving_ms INTEGER DEFAULT 0, max_speed REAL DEFAULT 0, fuel_l REAL DEFAULT 0,
      max_g REAL DEFAULT 0, max_brake_g REAL DEFAULT 0, sim INTEGER DEFAULT 0, analysis TEXT, analysis_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS samples (
      trip_id INTEGER NOT NULL, t INTEGER NOT NULL, speed REAL, rpm REAL, tps REAL, temp REAL, load REAL,
      volt REAL, lph REAL, accel REAL, stft REAL, ltft REAL, gear INTEGER
    );
    CREATE INDEX IF NOT EXISTS samples_trip ON samples(trip_id, t);
    CREATE TABLE IF NOT EXISTS perf (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, seconds REAL NOT NULL, meters REAL, at INTEGER NOT NULL, sim INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS dtc_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL
    );
  `);
  return {
    async createTrip(sim, startedAt) {
      const r = await db.runAsync('INSERT INTO trips (started_at, sim) VALUES (?, ?)', startedAt, sim ? 1 : 0);
      return r.lastInsertRowId;
    },
    async updateTrip(id, patch) {
      const keys = Object.keys(patch) as (keyof TripPatch)[];
      if (!keys.length) return;
      await db.runAsync(`UPDATE trips SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => patch[k] ?? null), id);
    },
    async addSamples(tripId, rows) {
      if (!rows.length) return;
      await db.withTransactionAsync(async () => {
        for (const r of rows) {
          await db.runAsync(
            `INSERT INTO samples (trip_id, ${COLS.join(', ')}) VALUES (?, ${COLS.map(() => '?').join(', ')})`,
            tripId,
            ...COLS.map((c) => r[c] ?? null),
          );
        }
      });
    },
    listTrips: () => db.getAllAsync<TripRow>('SELECT * FROM trips ORDER BY started_at DESC'),
    getTrip: (id) => db.getFirstAsync<TripRow>('SELECT * FROM trips WHERE id = ?', id),
    getSamples: (id) => db.getAllAsync<SampleRow>(`SELECT ${COLS.join(', ')} FROM samples WHERE trip_id = ? ORDER BY t`, id),
    async deleteTrip(id) {
      await db.runAsync('DELETE FROM samples WHERE trip_id = ?', id);
      await db.runAsync('DELETE FROM trips WHERE id = ?', id);
    },
    async addPerf(r, sim) {
      await db.runAsync('INSERT INTO perf (kind, seconds, meters, at, sim) VALUES (?, ?, ?, ?, ?)', r.kind, r.seconds, r.meters, r.at, sim ? 1 : 0);
    },
    async bestPerf() {
      const rows = await db.getAllAsync<PerfRow>('SELECT kind, MIN(seconds) AS seconds, meters, at FROM perf WHERE sim = 0 GROUP BY kind');
      return Object.fromEntries(rows.map((r) => [r.kind, r]));
    },
    async addDtcLog(rows) {
      for (const r of rows) await db.runAsync('INSERT INTO dtc_log (at, code, kind) VALUES (?, ?, ?)', r.at, r.code, r.kind);
    },
    listDtcLog: () => db.getAllAsync<DtcLogRow>('SELECT at, code, kind FROM dtc_log ORDER BY at'),
    async insertDtcLog(r) {
      const dup = await db.getFirstAsync<{ id: number }>('SELECT id FROM dtc_log WHERE at = ? AND code = ? AND kind = ?', r.at, r.code, r.kind);
      if (dup) return false;
      await db.runAsync('INSERT INTO dtc_log (at, code, kind) VALUES (?, ?, ?)', r.at, r.code, r.kind);
      return true;
    },
    listPerf: () => db.getAllAsync<PerfRow & { sim: number }>('SELECT kind, seconds, meters, at, sim FROM perf ORDER BY at'),
    async insertTrip(row, rows) {
      const dup = await db.getFirstAsync<{ id: number }>('SELECT id FROM trips WHERE started_at = ? AND sim = ?', row.started_at, row.sim);
      if (dup) return null;
      const cols = Object.keys(row) as (keyof typeof row)[];
      let id = 0;
      await db.withTransactionAsync(async () => {
        const r = await db.runAsync(`INSERT INTO trips (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((c) => row[c] ?? null));
        id = r.lastInsertRowId;
        for (const s of rows) {
          await db.runAsync(`INSERT INTO samples (trip_id, ${COLS.join(', ')}) VALUES (?, ${COLS.map(() => '?').join(', ')})`, id, ...COLS.map((c) => s[c] ?? null));
        }
      });
      return id;
    },
    async insertPerf(r, sim) {
      const dup = await db.getFirstAsync<{ id: number }>('SELECT id FROM perf WHERE kind = ? AND at = ? AND sim = ?', r.kind, r.at, sim);
      if (dup) return false;
      await db.runAsync('INSERT INTO perf (kind, seconds, meters, at, sim) VALUES (?, ?, ?, ?, ?)', r.kind, r.seconds, r.meters, r.at, sim);
      return true;
    },
    async realTotals() {
      const r = await db.getFirstAsync<{ d: number | null; f: number | null }>('SELECT SUM(distance_km) AS d, SUM(fuel_l) AS f FROM trips WHERE sim = 0');
      return { distanceKm: r?.d ?? 0, fuelL: r?.f ?? 0 };
    },
  };
}

