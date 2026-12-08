import { a, arr, CAR, COMMON_RULES, n, o, obj, s, str, strs, withLang, type AiConfig } from './ai';
import { userError } from './errors-core';
import { t } from './i18n';
import { summarize, type TripSummary } from './analysis';
import type { DtcLogRow, PerfRow, Store, TripRow } from './dbTypes';
import { describeDtc } from './obd/dtc-descriptions';
import { callLlm } from './llm';
import { perfLabel, type PerfKind } from './perf';

const r1 = (v: number) => Math.round(v * 10) / 10;
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const month = (t: number) => new Date(t).toISOString().slice(0, 7);

export interface GlobalSummary {
  fonte: 'carro' | 'simulador';
  periodo: { de: string; ate: string; viagens: number; viagens_detalhadas: number };
  totais: { km: number; litros: number; km_por_l_medio: number | null; horas_em_movimento: number };
  consumo_por_mes: { mes: string; km: number; litros: number; km_por_l: number | null }[];
  conducao_geral: {
    arrancadas_fortes_por_100km: number | null;
    frenagens_fortes_por_100km: number | null;
    tempo_acelerador_acima_70_pct: number | null;
    tempo_acima_4000_rpm_pct: number | null;
    pico_aceleracao_g: number;
    pico_frenagem_g: number;
  };
  motor_e_combustivel: {
    temperatura_maxima_c: number | null;
    tensao_bateria_min_v: number | null;
    ltft_medio_pct: number | null;
    viagens_com_ltft_acima_10_pct: number;
    viagens_com_ltft_medido: number;
  };
  desempenho_melhores_tempos: { medicao: string; segundos: number; data: string }[];
  falhas: {
    leituras_de_codigos: number;
    codigos: { codigo: string; significado: string; tipo: string; vezes_lido: number; primeira_vez: string; ultima_vez: string }[];
    codigos_apagados_em: string[];
  };
  viagens_recentes: {
    data: string;
    km: number;
    km_por_l: number | null;
    vel_max: number;
    arrancadas_fortes: number;
    frenagens_fortes: number;
    acelerador_medio_pct: number;
    acima_4000_rpm_pct: number;
    parado_pct: number;
    ltft_medio_pct: number | null;
    temp_max_c: number | null;
  }[];
}

/** Agrega todo o histórico em números. Não envia amostras brutas. */
export function aggregate(
  trips: TripRow[],
  detailed: { trip: TripRow; sum: TripSummary }[],
  dtc: DtcLogRow[],
  perf: PerfRow[],
): GlobalSummary {
  const ordered = [...trips].sort((x, y) => x.started_at - y.started_at);
  const km = ordered.reduce((t, x) => t + x.distance_km, 0);
  const litros = ordered.reduce((t, x) => t + x.fuel_l, 0);

  const months = new Map<string, { km: number; l: number }>();
  for (const t of ordered) {
    const m = months.get(month(t.started_at)) ?? { km: 0, l: 0 };
    m.km += t.distance_km;
    m.l += t.fuel_l;
    months.set(month(t.started_at), m);
  }

  const dkm = detailed.reduce((t, d) => t + d.sum.distancia_km, 0);
  const w = (f: (s: TripSummary) => number) => {
    const tot = detailed.reduce((t, d) => t + d.sum.duracao_min, 0);
    return tot > 0 ? r1(detailed.reduce((t, d) => t + f(d.sum) * d.sum.duracao_min, 0) / tot) : null;
  };
  // só conta o ajuste de combustível de viagens que tiveram amostras suficientes
  const ltfts = detailed
    .filter((d) => d.sum.ajuste_de_combustivel.amostras >= 30)
    .map((d) => d.sum.ajuste_de_combustivel.ltft_medio_pct)
    .filter((v): v is number => v != null);
  const temps = detailed.map((d) => d.sum.motor.temperatura_maxima_c).filter((v): v is number => v != null);
  const volts = detailed.map((d) => d.sum.motor.tensao_bateria_min_v).filter((v): v is number => v != null);

  // falhas agrupadas por código
  const real = dtc.filter((d) => d.code !== '-');
  const byCode = new Map<string, { kind: string; n: number; first: number; last: number }>();
  for (const d of real) {
    const k = byCode.get(d.code);
    if (!k) byCode.set(d.code, { kind: d.kind, n: 1, first: d.at, last: d.at });
    else {
      k.n++;
      k.first = Math.min(k.first, d.at);
      k.last = Math.max(k.last, d.at);
      if (d.kind === 'Confirmado') k.kind = 'Confirmado';
    }
  }

  const best = new Map<PerfKind, PerfRow>();
  for (const p of perf) if (!best.get(p.kind) || p.seconds < best.get(p.kind)!.seconds) best.set(p.kind, p);

  const mostRecent = detailed.slice(-30);
  return {
    fonte: ordered.length && ordered.every((t) => t.sim) ? 'simulador' : 'carro',
    periodo: { de: ordered.length ? day(ordered[0].started_at) : '', ate: ordered.length ? day(ordered[ordered.length - 1].started_at) : '', viagens: ordered.length, viagens_detalhadas: detailed.length },
    totais: { km: r1(km), litros: r1(litros), km_por_l_medio: km > 1 && litros > 0 ? r1(km / litros) : null, horas_em_movimento: r1(ordered.reduce((t, x) => t + x.moving_ms, 0) / 3_600_000) },
    consumo_por_mes: [...months.entries()].map(([mes, m]) => ({ mes, km: r1(m.km), litros: r1(m.l), km_por_l: m.km > 1 && m.l > 0 ? r1(m.km / m.l) : null })),
    conducao_geral: {
      arrancadas_fortes_por_100km: dkm > 1 ? r1((100 * detailed.reduce((t, d) => t + d.sum.conducao.arrancadas_fortes, 0)) / dkm) : null,
      frenagens_fortes_por_100km: dkm > 1 ? r1((100 * detailed.reduce((t, d) => t + d.sum.conducao.frenagens_fortes, 0)) / dkm) : null,
      tempo_acelerador_acima_70_pct: w((x) => x.conducao.tempo_acelerador_acima_70_pct),
      tempo_acima_4000_rpm_pct: w((x) => x.conducao.tempo_acima_4000_rpm_pct),
      pico_aceleracao_g: Math.max(0, ...ordered.map((t) => t.max_g)),
      pico_frenagem_g: Math.max(0, ...ordered.map((t) => t.max_brake_g)),
    },
    motor_e_combustivel: {
      temperatura_maxima_c: temps.length ? Math.max(...temps) : null,
      tensao_bateria_min_v: volts.length ? Math.min(...volts) : null,
      ltft_medio_pct: ltfts.length ? r1(ltfts.reduce((t, v) => t + v, 0) / ltfts.length) : null,
      viagens_com_ltft_acima_10_pct: ltfts.filter((v) => v > 10).length,
      viagens_com_ltft_medido: ltfts.length,
    },
    desempenho_melhores_tempos: [...best.values()].map((p) => ({ medicao: perfLabel(p.kind), segundos: r1(p.seconds), data: day(p.at) })),
    falhas: {
      leituras_de_codigos: new Set(real.map((d) => d.at)).size,
      codigos: [...byCode.entries()].map(([codigo, k]) => ({ codigo, significado: describeDtc(codigo).desc, tipo: k.kind, vezes_lido: k.n, primeira_vez: day(k.first), ultima_vez: day(k.last) })),
      codigos_apagados_em: dtc.filter((d) => d.code === '-').map((d) => day(d.at)),
    },
    viagens_recentes: mostRecent.map(({ trip, sum }) => ({
      data: day(trip.started_at),
      km: sum.distancia_km,
      km_por_l: sum.consumo.km_por_l,
      vel_max: sum.velocidade_maxima_kmh,
      arrancadas_fortes: sum.conducao.arrancadas_fortes,
      frenagens_fortes: sum.conducao.frenagens_fortes,
      acelerador_medio_pct: sum.conducao.acelerador_medio_pct,
      acima_4000_rpm_pct: sum.conducao.tempo_acima_4000_rpm_pct,
      parado_pct: sum.tempo_parado_com_motor_ligado_pct,
      ltft_medio_pct: sum.ajuste_de_combustivel.ltft_medio_pct,
      temp_max_c: sum.motor.temperatura_maxima_c,
    })),
  };
}

/** Lê o banco e monta o resumo de tudo. Viagens de simulador só entram se não houver nenhuma real. */
export async function buildGlobalSummary(store: Store, maxDetailed = 30): Promise<GlobalSummary> {
  let trips = (await store.listTrips()).filter((t) => t.distance_km >= 0.3 && t.moving_ms >= 30_000);
  const realTrips = trips.filter((t) => !t.sim);
  if (realTrips.length) trips = realTrips;
  if (!trips.length) throw userError(t('gl.noTrips'));
  const recent = [...trips].sort((x, y) => x.started_at - y.started_at).slice(-maxDetailed);
  const detailed: { trip: TripRow; sum: TripSummary }[] = [];
  for (const t of recent) detailed.push({ trip: t, sum: summarize(t, await store.getSamples(t.id)) });
  const sim = trips.every((t) => t.sim);
  return aggregate(trips, detailed, sim ? [] : await store.listDtcLog(), (await store.listPerf()).filter((p) => !!p.sim === sim));
}

export interface GlobalAnalysis {
  resumo_geral: string;
  nota_geral: number;
  consumo: { tendencia: string; explicacao: string; onde_gasta_mais: string; dicas: string[] };
  conducao: { pe_pesado: string; padrao: string; evidencias: string[] };
  aceleracao_desempenho: { avaliacao: string; observacoes: string[] };
  falhas_e_erros: { situacao: string; codigos_importantes: { codigo: string; significado: string; recorrencia: string; acao: string }[]; observacao: string };
  combustivel: { suspeita_ruim: string; confianca: string; evidencias: string[]; observacao: string };
  saude_motor: { alertas: string[] };
  plano_de_acao: { prioridade: string; acao: string; motivo: string }[];
}

const SCHEMA = obj({
  resumo_geral: str,
  nota_geral: { type: 'integer', description: 'Nota de 0 a 10 para a condução e a saúde geral do carro' },
  consumo: obj({ tendencia: { type: 'string', enum: ['melhorando', 'estavel', 'piorando', 'inconclusivo'] }, explicacao: str, onde_gasta_mais: str, dicas: strs }),
  conducao: obj({ pe_pesado: { type: 'string', enum: ['nenhum', 'leve', 'moderado', 'forte', 'inconclusivo'] }, padrao: str, evidencias: strs }),
  aceleracao_desempenho: obj({ avaliacao: str, observacoes: strs }),
  falhas_e_erros: obj({
    situacao: { type: 'string', enum: ['nenhuma', 'historico_resolvido', 'ativa_ou_recorrente', 'inconclusivo'] },
    codigos_importantes: arr(obj({ codigo: str, significado: str, recorrencia: str, acao: str })),
    observacao: str,
  }),
  combustivel: obj({ suspeita_ruim: { type: 'string', enum: ['baixa', 'media', 'alta', 'inconclusivo'] }, confianca: { type: 'string', enum: ['baixa', 'media', 'alta'] }, evidencias: strs, observacao: str }),
  saude_motor: obj({ alertas: strs }),
  plano_de_acao: arr(obj({ prioridade: { type: 'string', enum: ['alta', 'media', 'baixa'] }, acao: str, motivo: str })),
});

const system = () => withLang(`Você faz a análise geral de TODO o histórico de um ${CAR}. Use linguagem simples, para o dono do carro.

Você recebe, em JSON, o histórico agregado: totais, consumo mês a mês, estilo de condução, melhores tempos de aceleração, histórico de códigos de falha (inclusive quando foram apagados) e as viagens mais recentes. Regras:
${COMMON_RULES}
- Consumo: compare os meses em "consumo_por_mes" para dizer se está melhorando, estável ou piorando; com menos de 2 meses ou pouca quilometragem, diga "inconclusivo". Aponte em "onde_gasta_mais" o padrão (marcha lenta, arrancadas, alta rotação) com números.
- Falhas: use o "significado" recebido. Um código que volta depois de "codigos_apagados_em" é recorrente e merece prioridade. Não faça diagnóstico definitivo; diga o que verificar primeiro. Sem registros, "situacao" = "nenhuma" e explique que só aparecem códigos lidos pelo app.
- Desempenho: compare os tempos com o esperado para um carro de passeio de porte médio e não elogie nem critique sem base; sem medições, diga que não houve.
- "plano_de_acao": de 3 a 6 itens, os mais importantes primeiro, cada um com o motivo ligado a um dado.`);

export function normalizeGlobal(raw: unknown): GlobalAnalysis {
  const r = o(raw);
  const c = o(r.consumo);
  const d = o(r.conducao);
  const ad = o(r.aceleracao_desempenho);
  const fe = o(r.falhas_e_erros);
  const f = o(r.combustivel);
  return {
    resumo_geral: s(r.resumo_geral, 'Sem resumo.'),
    nota_geral: Math.max(0, Math.min(10, Math.round(n(r.nota_geral)))),
    consumo: { tendencia: s(c.tendencia, 'inconclusivo'), explicacao: s(c.explicacao), onde_gasta_mais: s(c.onde_gasta_mais), dicas: a(c.dicas) },
    conducao: { pe_pesado: s(d.pe_pesado, 'inconclusivo'), padrao: s(d.padrao), evidencias: a(d.evidencias) },
    aceleracao_desempenho: { avaliacao: s(ad.avaliacao), observacoes: a(ad.observacoes) },
    falhas_e_erros: {
      situacao: s(fe.situacao, 'inconclusivo'),
      codigos_importantes: (Array.isArray(fe.codigos_importantes) ? fe.codigos_importantes : []).map((x) => {
        const k = o(x);
        return { codigo: s(k.codigo), significado: s(k.significado), recorrencia: s(k.recorrencia), acao: s(k.acao) };
      }),
      observacao: s(fe.observacao),
    },
    combustivel: { suspeita_ruim: s(f.suspeita_ruim, 'inconclusivo'), confianca: s(f.confianca, 'baixa'), evidencias: a(f.evidencias), observacao: s(f.observacao) },
    saude_motor: { alertas: a(o(r.saude_motor).alertas) },
    plano_de_acao: (Array.isArray(r.plano_de_acao) ? r.plano_de_acao : []).map((x) => {
      const k = o(x);
      return { prioridade: s(k.prioridade, 'media'), acao: s(k.acao), motivo: s(k.motivo) };
    }),
  };
}

/** Analisa todo o histórico com o provedor escolhido. */
export async function analyzeAll(summary: GlobalSummary, cfg: AiConfig): Promise<GlobalAnalysis> {
  const raw = await callLlm({ ...cfg, system: system(), user: 'Histórico agregado do carro:\n' + JSON.stringify(summary, null, 2), schema: SCHEMA });
  return normalizeGlobal(raw);
}
