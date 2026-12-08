import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackup, parseBackup, restoreBackup } from '../backup';
import type { SampleRow } from '../dbTypes';
import { memoryStore } from '../memoryStore';
import { setLang } from '../i18n';

setLang('pt'); // estes testes verificam textos em português

const row = (t: number): SampleRow => ({ t, speed: 60, rpm: 2500, tps: 20, temp: 90, load: 40, volt: 14, lph: 5, accel: 0.1, stft: 1, ltft: null, gear: 3 });

async function seeded() {
  const s = memoryStore();
  const a = await s.createTrip(false, 1000);
  await s.addSamples(a, [row(1000), row(2000)]);
  await s.updateTrip(a, { distance_km: 12.5, fuel_l: 1.1, max_speed: 90, ended_at: 9000, analysis: '{"nota_geral":7}', analysis_at: 9500 });
  const b = await s.createTrip(true, 5000);
  await s.addSamples(b, [row(5000)]);
  await s.addPerf({ kind: '0-100', seconds: 11.4, meters: 200, at: 7000 }, false);
  await s.addDtcLog([{ at: 8000, code: 'P0133', kind: 'Confirmado' }, { at: 8500, code: '-', kind: 'Apagado' }]);
  return s;
}

test('exportar e restaurar em um banco vazio preserva tudo, inclusive a análise da IA', async () => {
  const text = JSON.stringify(await buildBackup(await seeded()));
  const fresh = memoryStore();
  const r = await restoreBackup(fresh, text);
  assert.deepEqual(r, { trips: 2, skipped: 0, perf: 1, dtc: 2 });
  const trips = await fresh.listTrips();
  assert.equal(trips.length, 2);
  const real = trips.find((t) => !t.sim)!;
  assert.equal(real.distance_km, 12.5);
  assert.equal(real.analysis, '{"nota_geral":7}');
  assert.equal((await fresh.getSamples(real.id)).length, 2);
  assert.deepEqual((await fresh.getSamples(real.id))[0], row(1000));
  assert.equal((await fresh.bestPerf())['0-100']?.seconds, 11.4);
  assert.deepEqual((await fresh.listDtcLog()).map((d) => d.code), ['P0133', '-']);
});

test('restaurar duas vezes não duplica', async () => {
  const text = JSON.stringify(await buildBackup(await seeded()));
  const fresh = memoryStore();
  await restoreBackup(fresh, text);
  const again = await restoreBackup(fresh, text);
  assert.deepEqual(again, { trips: 0, skipped: 2, perf: 0, dtc: 0 });
  assert.equal((await fresh.listTrips()).length, 2);
});

test('restaurar junta ao que já existe no aparelho', async () => {
  const text = JSON.stringify(await buildBackup(await seeded()));
  const s = memoryStore();
  const mine = await s.createTrip(false, 777); // viagem só deste aparelho
  await s.addSamples(mine, [row(777)]);
  await restoreBackup(s, text);
  assert.equal((await s.listTrips()).length, 3);
});

test('arquivos inválidos são recusados com mensagem clara', () => {
  assert.throws(() => parseBackup('isso não é json'), /não é JSON/);
  assert.throws(() => parseBackup('{"format":"outro"}'), /não é um backup do DashMind/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'vitara-obd-backup', version: 99, trips: [], perf: [] })), /mais nova/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'vitara-obd-backup', version: 1, sampleColumns: ['x'], trips: [], perf: [] })), /colunas/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'vitara-obd-backup', version: 1, sampleColumns: ['t', 'speed', 'rpm', 'tps', 'temp', 'load', 'volt', 'lph', 'accel', 'stft', 'ltft', 'gear'], trips: [{}], perf: [] })), /corrompida/);
});
