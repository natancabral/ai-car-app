import { t, type Key } from './i18n';

export type PerfKind = '0-60' | '0-100' | '60-100' | '100-0';
export const PERF_KINDS: PerfKind[] = ['0-60', '0-100', '60-100', '100-0'];
/** Nome da medição no idioma atual. */
export const perfLabel = (k: PerfKind) => t(('perf.kind.' + k) as Key);

export interface PerfResult {
  kind: PerfKind;
  seconds: number;
  /** distância percorrida durante a medição, em metros */
  meters: number;
  at: number;
}

interface Run {
  t0: number;
  meters: number;
}

type P = { t: number; speed: number };

/** Instante (ms) em que a velocidade cruzou `target` entre duas amostras, por interpolação linear. */
export const crossing = (a: P, b: P, target: number) =>
  b.speed === a.speed ? b.t : a.t + ((target - a.speed) / (b.speed - a.speed)) * (b.t - a.t);

/**
 * Máquina de estados das medições. Alimente com `push(t, speed)` a cada amostra.
 * 0–60/0–100 partem juntos quando a velocidade sai de zero; 60–100 parte ao cruzar 60 km/h
 * acelerando; 100–0 parte ao cruzar 100 km/h freando e termina parado.
 */
export class PerfTracker {
  private prev: P | null = null;
  private launch: Run | null = null;
  private pull: Run | null = null;
  private stop: Run | null = null;
  private armedStop = false;
  private got = new Set<PerfKind>();

  /** medição em andamento (para o painel e para acelerar a leitura) */
  active: PerfKind[] = [];
  /** resultados desta sessão, do mais recente para o mais antigo */
  results: PerfResult[] = [];

  push(t: number, speed: number): PerfResult[] {
    const cur = { t, speed };
    const done: PerfResult[] = [];
    const prev = this.prev;
    this.prev = cur;
    if (!prev) return done;
    const dt = (t - prev.t) / 1000;
    const finish = (kind: PerfKind, run: Run, tEnd: number) => {
      if (this.got.has(kind)) return;
      this.got.add(kind);
      done.push({ kind, seconds: (tEnd - run.t0) / 1000, meters: run.meters, at: t });
    };
    const adv = (run: Run | null) => {
      if (run) run.meters += ((prev.speed + speed) / 2 / 3.6) * dt;
    };
    adv(this.launch);
    adv(this.pull);
    adv(this.stop);

    /** distância já percorrida entre o instante de início (cruzamento) e a amostra atual */
    const head = (t0: number, v0: number) => (((v0 + speed) / 2 / 3.6) * (t - t0)) / 1000;

    // 0–60 e 0–100
    if (speed === 0) {
      this.launch = null;
      this.got.delete('0-60');
      this.got.delete('0-100');
    } else if (!this.launch && prev.speed === 0) {
      const t0 = prev.t + (t - prev.t) * 0.5; // saiu do zero entre as duas amostras
      this.launch = { t0, meters: head(t0, 0) };
    }
    if (this.launch) {
      if (prev.speed < 60 && speed >= 60) finish('0-60', this.launch, crossing(prev, cur, 60));
      if (prev.speed < 100 && speed >= 100) {
        finish('0-100', this.launch, crossing(prev, cur, 100));
        this.launch = null;
      }
    }

    // 60–100 (retomada)
    if (speed < 55) {
      this.pull = null;
      this.got.delete('60-100');
    } else if (prev.speed < 60 && speed >= 60) {
      const t0 = crossing(prev, cur, 60);
      this.pull = { t0, meters: head(t0, 60) };
    }
    if (this.pull && prev.speed < 100 && speed >= 100) {
      finish('60-100', this.pull, crossing(prev, cur, 100));
      this.pull = null;
    }

    // 100–0 (frenagem)
    if (speed >= 100) {
      this.armedStop = true;
      this.stop = null;
      this.got.delete('100-0');
    } else if (this.armedStop && prev.speed >= 100 && speed < 100) {
      const t0 = crossing(prev, cur, 100);
      this.stop = { t0, meters: head(t0, 100) };
      this.armedStop = false;
    }
    if (this.stop) {
      if (speed > prev.speed + 2) this.stop = null; // voltou a acelerar: descarta
      else if (speed === 0) {
        finish('100-0', this.stop, crossing(prev, cur, 0.0001) || t);
        this.stop = null;
      }
    }

    this.active = [
      ...(this.launch ? (['0-60', '0-100'] as PerfKind[]) : []),
      ...(this.pull ? (['60-100'] as PerfKind[]) : []),
      ...(this.stop ? (['100-0'] as PerfKind[]) : []),
    ].filter((k) => !this.got.has(k));
    if (done.length) this.results = [...done, ...this.results].slice(0, 20);
    return done;
  }

  get running() {
    return this.active.length > 0;
  }
}
