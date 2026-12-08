import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarize, percentile } from '../analysis';
import type { SampleRow, TripRow } from '../db';
import { crossing, PerfTracker, type PerfResult } from '../perf';

/** Alimenta o tracker com (segundos, km/h) e devolve todos os resultados. */
function drive(points: [number, number][]) {
  const p = new PerfTracker();
  const out: PerfResult[] = [];
  for (const [t, v] of points) out.push(...p.push(t * 1000, v));
  return out;
}
const byKind = (r: PerfResult[]) => Object.fromEntries(r.map((x) => [x.kind, x]));

test('crossing interpola linearmente', () => {
  assert.equal(crossing({ t: 0, speed: 50 }, { t: 1000, speed: 70 }, 60), 500);
});

test('0–60 e 0–100 a partir do repouso (aceleração de 10 km/h por segundo)', () => {
  const pts: [number, number][] = [[0, 0], [1, 0]];
  for (let i = 1; i <= 12; i++) pts.push([1 + i, i * 10]);
  const r = byKind(drive(pts));
  assert.ok(Math.abs(r['0-60'].seconds - 5.5) < 0.6, String(r['0-60']?.seconds));
  assert.ok(Math.abs(r['0-100'].seconds - 9.5) < 0.6, String(r['0-100']?.seconds));
  assert.ok(r['0-100'].meters > 100 && r['0-100'].meters < 200);
});

test('60–100 (retomada) a partir de 40 km/h', () => {
  const r = byKind(drive([[0, 40], [1, 50], [2, 60], [3, 70], [4, 80], [5, 90], [6, 100], [7, 105]]));
  assert.ok(Math.abs(r['60-100'].seconds - 4) < 0.1, String(r['60-100']?.seconds));
  assert.equal(r['0-100'], undefined);
});

test('100–0 (frenagem) mede tempo e distância', () => {
  const r = byKind(drive([[0, 100], [1, 100], [2, 80], [3, 60], [4, 40], [5, 20], [6, 0]]));
  assert.ok(Math.abs(r['100-0'].seconds - 5.0) < 0.6, String(r['100-0']?.seconds));
  assert.ok(r['100-0'].meters > 50 && r['100-0'].meters < 100);
});

test('medição cancelada quando o carro para antes', () => {
  const r = drive([[0, 0], [1, 0], [2, 20], [3, 40], [4, 0], [5, 0]]);
  assert.equal(r.length, 0);
});

test('percentil', () => {
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(percentile([], 50), 0);
});

test('summarize agrega a viagem', () => {
  const t0 = 1_700_000_000_000;
  const rows: SampleRow[] = [];
  for (let i = 0; i < 120; i++) {
    const hard = i >= 10 && i < 14;
    rows.push({
      t: t0 + i * 1000,
      speed: i < 5 ? 0 : 60,
      rpm: i < 5 ? 800 : hard ? 4500 : 2500,
      tps: hard ? 95 : 25,
      temp: 90,
      load: 40,
      volt: 14,
      lph: i < 5 ? 0.8 : 6,
      accel: hard ? 3.5 * 1 : 0,
      stft: 2,
      ltft: i % 2 ? 12 : 4,
      gear: 3,
    });
  }
  const trip: TripRow = { id: 1, started_at: t0, ended_at: t0 + 120_000, distance_km: 1.9, moving_ms: 115_000, max_speed: 60, fuel_l: 0.2, max_g: 0.36, max_brake_g: 0, sim: 0, analysis: null, analysis_at: null };
  const s = summarize(trip, rows);
  assert.equal(s.fonte, 'carro');
  assert.equal(s.duracao_min, 2);
  assert.equal(s.conducao.arrancadas_fortes, 1);
  assert.equal(s.conducao.frenagens_fortes, 0);
  assert.equal(s.consumo.l_100km, 10.5);
  assert.equal(s.consumo.consumo_parado_l_h, 0.8);
  assert.ok(s.tempo_parado_com_motor_ligado_pct > 3 && s.tempo_parado_com_motor_ligado_pct < 5);
  assert.equal(s.ajuste_de_combustivel.ltft_acima_10_pct_do_tempo, 50);
  assert.equal(s.motor.tensao_bateria_min_v, 14);
});
