import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeAll, buildGlobalSummary, normalizeGlobal } from '../globalAnalysis';
import type { SampleRow } from '../dbTypes';
import { memoryStore } from '../memoryStore';
import { setLang } from '../i18n';

setLang('pt'); // estes testes verificam textos em português

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 9, 5, 12); // 05/10/2026

const rows = (t0: number, n: number, ltft = 3): SampleRow[] =>
  Array.from({ length: n }, (_, i) => ({ t: t0 + i * 1000, speed: i < 3 ? 0 : 60, rpm: 2500, tps: i % 10 === 0 ? 95 : 25, temp: 90, load: 40, volt: 14, lph: 6, accel: i === 20 ? 4 : 0, stft: 1, ltft, gear: 3 }));

async function seeded(sim = false) {
  const s = memoryStore();
  // três viagens em dois meses; o consumo piora
  const plan: [number, number, number][] = [[0, 20, 2], [40, 20, 3], [75, 20, 4]]; // [dia, km, litros]
  for (const [d, km, l] of plan) {
    const t0 = T0 + d * DAY;
    const id = await s.createTrip(sim, t0);
    await s.addSamples(id, rows(t0, 120, l > 3 ? 14 : 3));
    await s.updateTrip(id, { ended_at: t0 + 120_000, distance_km: km, moving_ms: 115_000, max_speed: 90, fuel_l: l * 1, max_g: 0.4, max_brake_g: 0.3 });
  }
  await s.addDtcLog([{ at: T0 + 10 * DAY, code: 'P0133', kind: 'Confirmado' }, { at: T0 + 11 * DAY, code: '-', kind: 'Apagado' }, { at: T0 + 60 * DAY, code: 'P0133', kind: 'Confirmado' }]);
  await s.addPerf({ kind: '0-100', seconds: 12.34, meters: 300, at: T0 + 20 * DAY }, sim);
  return s;
}

test('resumo global: totais, consumo por mês, falhas recorrentes e desempenho', async () => {
  const g = await buildGlobalSummary(await seeded());
  assert.equal(g.fonte, 'carro');
  assert.equal(g.periodo.viagens, 3);
  assert.equal(g.totais.km, 60);
  assert.equal(g.totais.litros, 9);
  assert.equal(g.totais.km_por_l_medio, 6.7);
  assert.deepEqual(g.consumo_por_mes.map((m) => [m.mes, m.km_por_l]), [['2026-10', 10], ['2026-11', 6.7], ['2026-12', 5]]);
  const p = g.falhas.codigos[0];
  assert.equal(p.codigo, 'P0133');
  assert.equal(p.vezes_lido, 2);
  assert.match(p.significado, /Sonda lambda/);
  assert.equal(g.falhas.codigos_apagados_em.length, 1);
  assert.equal(g.desempenho_melhores_tempos[0].segundos, 12.3);
  assert.equal(g.motor_e_combustivel.viagens_com_ltft_medido, 3);
  assert.equal(g.motor_e_combustivel.viagens_com_ltft_acima_10_pct, 1);
  assert.equal(g.viagens_recentes.length, 3);
  assert.ok(!JSON.stringify(g).includes('"rpm":2500')); // nenhuma amostra bruta no resumo
});

test('viagens de simulador só entram se não houver nenhuma real', async () => {
  const s = await seeded(false);
  const sim = await s.createTrip(true, T0 + 100 * DAY);
  await s.updateTrip(sim, { distance_km: 99, moving_ms: 99_000, fuel_l: 9, max_speed: 100 });
  assert.equal((await buildGlobalSummary(s)).totais.km, 60); // ignorou o simulador
  const only = await buildGlobalSummary(await seeded(true));
  assert.equal(only.fonte, 'simulador');
  assert.equal(only.falhas.codigos.length, 0);
});

test('sem viagens válidas: erro claro', async () => {
  await assert.rejects(buildGlobalSummary(memoryStore()), /Ainda não há viagens/);
});

test('analyzeAll envia o resumo e normaliza a resposta', async () => {
  const real = globalThis.fetch;
  let body: any;
  globalThis.fetch = (async (_u: string, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    const out = { resumo_geral: 'ok', nota_geral: 6, consumo: { tendencia: 'piorando', explicacao: 'x', onde_gasta_mais: 'y', dicas: [] }, plano_de_acao: [{ prioridade: 'alta', acao: 'trocar sonda', motivo: 'P0133 recorrente' }] };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] }), { status: 200 });
  }) as typeof fetch;
  try {
    const g = await buildGlobalSummary(await seeded());
    const r = await analyzeAll(g, { provider: 'openai', model: 'gpt-4o', apiKey: 'k' });
    assert.equal(r.consumo.tendencia, 'piorando');
    assert.equal(r.plano_de_acao[0].acao, 'trocar sonda');
    assert.deepEqual(r.falhas_e_erros.codigos_importantes, []); // campo ausente preenchido
    assert.match(body.messages[1].content, /P0133/);
    assert.match(body.messages[0].content, /consumo_por_mes/);
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(normalizeGlobal(undefined).falhas_e_erros.situacao, 'inconclusivo');
});
