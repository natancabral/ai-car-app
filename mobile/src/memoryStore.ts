import type { DtcLogRow, PerfRow, SampleRow, Store, TripRow } from './dbTypes';
import type { PerfKind } from './perf';

/** Banco em memória: usado na web, se o SQLite falhar e nos testes. */
export function memoryStore(): Store {
  let next = 1;
  const trips = new Map<number, TripRow>();
  const samples = new Map<number, SampleRow[]>();
  const perf: (PerfRow & { sim: number })[] = [];
  const dtc: DtcLogRow[] = [];
  return {
    async createTrip(sim, startedAt) {
      const id = next++;
      trips.set(id, { id, started_at: startedAt, ended_at: null, distance_km: 0, moving_ms: 0, max_speed: 0, fuel_l: 0, max_g: 0, max_brake_g: 0, sim: sim ? 1 : 0, analysis: null, analysis_at: null });
      samples.set(id, []);
      return id;
    },
    async updateTrip(id, patch) {
      const t = trips.get(id);
      if (t) trips.set(id, { ...t, ...patch });
    },
    async addSamples(id, rows) {
      samples.get(id)?.push(...rows);
    },
    async listTrips() {
      return [...trips.values()].sort((a, b) => b.started_at - a.started_at);
    },
    async getTrip(id) {
      return trips.get(id) ?? null;
    },
    async getSamples(id) {
      return samples.get(id) ?? [];
    },
    async deleteTrip(id) {
      trips.delete(id);
      samples.delete(id);
    },
    async addPerf(r, sim) {
      perf.push({ ...r, sim: sim ? 1 : 0 });
    },
    async bestPerf() {
      const out: Partial<Record<PerfKind, PerfRow>> = {};
      for (const p of perf) if (!p.sim && (!out[p.kind] || p.seconds < out[p.kind]!.seconds)) out[p.kind] = p;
      return out;
    },
    async addDtcLog(rows) {
      dtc.push(...rows);
    },
    async listDtcLog() {
      return [...dtc].sort((a, b) => a.at - b.at);
    },
    async insertDtcLog(r) {
      if (dtc.some((d) => d.at === r.at && d.code === r.code && d.kind === r.kind)) return false;
      dtc.push({ ...r });
      return true;
    },
    async listPerf() {
      return perf.map((p) => ({ ...p }));
    },
    async insertTrip(row, rows) {
      for (const t of trips.values()) if (t.started_at === row.started_at && t.sim === row.sim) return null;
      const id = next++;
      trips.set(id, { ...row, id });
      samples.set(id, [...rows]);
      return id;
    },
    async insertPerf(r, sim) {
      if (perf.some((p) => p.kind === r.kind && p.at === r.at && p.sim === sim)) return false;
      perf.push({ ...r, sim });
      return true;
    },
    async realTotals() {
      let distanceKm = 0;
      let fuelL = 0;
      for (const t of trips.values()) if (!t.sim) { distanceKm += t.distance_km; fuelL += t.fuel_l; }
      return { distanceKm, fuelL };
    },
  };
}

