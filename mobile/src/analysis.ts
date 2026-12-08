import type { SampleRow, TripRow } from './db';

export interface TripSummary {
  fonte: 'carro' | 'simulador';
  duracao_min: number;
  distancia_km: number;
  velocidade_media_em_movimento_kmh: number;
  velocidade_maxima_kmh: number;
  tempo_parado_com_motor_ligado_pct: number;
  consumo: {
    metodo: string;
    litros_total: number;
    l_100km: number | null;
    km_por_l: number | null;
    l_100km_por_faixa_de_velocidade: Record<string, number | null>;
    consumo_parado_l_h: number | null;
  };
  conducao: {
    acelerador_medio_pct: number;
    tempo_acelerador_acima_70_pct: number;
    tempo_acelerador_acima_90_pct: number;
    arrancadas_fortes: number;
    frenagens_fortes: number;
    pico_aceleracao_g: number;
    pico_frenagem_g: number;
    rpm_medio_em_movimento: number;
    rpm_p95: number;
    tempo_acima_4000_rpm_pct: number;
    tempo_acima_5000_rpm_pct: number;
  };
  motor: {
    temperatura_media_c: number | null;
    temperatura_maxima_c: number | null;
    carga_media_pct: number | null;
    tensao_bateria_min_v: number | null;
    tensao_bateria_media_v: number | null;
  };
  ajuste_de_combustivel: {
    amostras: number;
    stft_medio_pct: number | null;
    ltft_medio_pct: number | null;
    ltft_acima_10_pct_do_tempo: number | null;
    ltft_abaixo_menos_10_pct_do_tempo: number | null;
  };
}

const num = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (n: number, d: number) => (d > 0 ? r1((100 * n) / d) : 0);

export function percentile(a: number[], p: number): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

const BANDS: [string, number, number][] = [
  ['0-30 km/h', 0, 30],
  ['30-60 km/h', 30, 60],
  ['60-90 km/h', 60, 90],
  ['acima de 90 km/h', 90, Infinity],
];

/** Resume uma viagem em números agregados — é só isso que vai para a IA, nunca as amostras brutas. */
export function summarize(trip: TripRow, rows: SampleRow[], method = 'estimado a partir dos sensores de ar (MAF ou MAP, conforme o carro)'): TripSummary {
  const g = 9.81;
  const moving = rows.filter((r) => num(r.speed) && r.speed! > 2);
  const idle = rows.filter((r) => num(r.speed) && r.speed! <= 2 && num(r.rpm) && r.rpm! > 300);
  const withRpm = rows.filter((r) => num(r.rpm) && r.rpm! > 300);

  // consumo por faixa: integra L/h e km pelos intervalos reais entre amostras
  const bandL = BANDS.map(() => 0);
  const bandKm = BANDS.map(() => 0);
  for (let i = 1; i < rows.length; i++) {
    const dt = Math.min((rows[i].t - rows[i - 1].t) / 1000, 5);
    const sp = rows[i].speed;
    if (!num(sp) || !num(rows[i].lph)) continue;
    const b = BANDS.findIndex(([, lo, hi]) => sp >= lo && sp < hi);
    if (b < 0) continue;
    bandL[b] += (rows[i].lph! * dt) / 3600;
    bandKm[b] += (sp * dt) / 3600;
  }
  const byBand = Object.fromEntries(BANDS.map(([n], i) => [n, bandKm[i] > 0.3 ? r1((100 * bandL[i]) / bandKm[i]) : null]));

  // arrancadas/frenagens fortes: contagem de eventos (borda de subida) acima de 0,3 g
  let hard = 0;
  let brake = 0;
  let inHard = false;
  let inBrake = false;
  let peak = 0;
  let peakBrake = 0;
  for (const r of rows) {
    const a = num(r.accel) ? r.accel! / g : 0;
    peak = Math.max(peak, a);
    peakBrake = Math.max(peakBrake, -a);
    if (a > 0.3 && !inHard) hard++;
    if (a < -0.3 && !inBrake) brake++;
    inHard = a > 0.3;
    inBrake = a < -0.3;
  }

  const tps = rows.map((r) => r.tps).filter(num);
  const rpmMov = moving.map((r) => r.rpm).filter(num);
  const temps = rows.map((r) => r.temp).filter(num);
  const loads = rows.map((r) => r.load).filter(num);
  const volts = rows.map((r) => r.volt).filter(num);
  const stft = rows.map((r) => r.stft).filter(num);
  const ltft = rows.map((r) => r.ltft).filter(num);
  const idleLph = avg(idle.map((r) => r.lph).filter(num));
  const km = trip.distance_km;
  const durMs = (trip.ended_at ?? rows[rows.length - 1]?.t ?? trip.started_at) - trip.started_at;
  const opt = (v: number | null, f = r1) => (v == null ? null : f(v));

  return {
    fonte: trip.sim ? 'simulador' : 'carro',
    duracao_min: r1(durMs / 60000),
    distancia_km: r2(km),
    velocidade_media_em_movimento_kmh: trip.moving_ms > 0 ? r1(km / (trip.moving_ms / 3_600_000)) : 0,
    velocidade_maxima_kmh: trip.max_speed,
    tempo_parado_com_motor_ligado_pct: pct(idle.length, withRpm.length),
    consumo: {
      metodo: method,
      litros_total: r2(trip.fuel_l),
      l_100km: km > 0.5 && trip.fuel_l > 0 ? r1((100 * trip.fuel_l) / km) : null,
      km_por_l: km > 0.5 && trip.fuel_l > 0 ? r1(km / trip.fuel_l) : null,
      l_100km_por_faixa_de_velocidade: byBand,
      consumo_parado_l_h: opt(idleLph, r2),
    },
    conducao: {
      acelerador_medio_pct: Math.round(avg(tps) ?? 0),
      tempo_acelerador_acima_70_pct: pct(tps.filter((v) => v > 70).length, tps.length),
      tempo_acelerador_acima_90_pct: pct(tps.filter((v) => v > 90).length, tps.length),
      arrancadas_fortes: hard,
      frenagens_fortes: brake,
      pico_aceleracao_g: r2(peak),
      pico_frenagem_g: r2(peakBrake),
      rpm_medio_em_movimento: Math.round(avg(rpmMov) ?? 0),
      rpm_p95: Math.round(percentile(rpmMov, 95)),
      tempo_acima_4000_rpm_pct: pct(rpmMov.filter((v) => v > 4000).length, rpmMov.length),
      tempo_acima_5000_rpm_pct: pct(rpmMov.filter((v) => v > 5000).length, rpmMov.length),
    },
    motor: {
      temperatura_media_c: opt(avg(temps)),
      temperatura_maxima_c: temps.length ? Math.max(...temps) : null,
      carga_media_pct: opt(avg(loads)),
      tensao_bateria_min_v: volts.length ? r1(Math.min(...volts)) : null,
      tensao_bateria_media_v: opt(avg(volts)),
    },
    ajuste_de_combustivel: {
      amostras: ltft.length,
      stft_medio_pct: opt(avg(stft)),
      ltft_medio_pct: opt(avg(ltft)),
      ltft_acima_10_pct_do_tempo: ltft.length ? pct(ltft.filter((v) => v > 10).length, ltft.length) : null,
      ltft_abaixo_menos_10_pct_do_tempo: ltft.length ? pct(ltft.filter((v) => v < -10).length, ltft.length) : null,
    },
  };
}
