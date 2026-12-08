import { getStore, type SampleRow, type TripPatch } from './db';
import type { Sample } from './obd/types';

const SAMPLE_EVERY_MS = 1000; // 1 amostra/s é suficiente para a análise e mantém o banco pequeno
const FLUSH_EVERY_MS = 10_000;

/** Grava a viagem em andamento no SQLite: amostras em lote a cada 10 s e totais ao finalizar. */
export class Recorder {
  private tripId: number | null = null;
  private buf: SampleRow[] = [];
  private lastRow = 0;
  private lastFlush = 0;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(private totals: () => TripPatch) {}

  get id() {
    return this.tripId;
  }

  async start(sim: boolean) {
    this.buf = [];
    this.lastRow = this.lastFlush = 0;
    const s = await getStore();
    this.tripId = await s.createTrip(sim, Date.now());
  }

  push(s: Sample) {
    if (this.tripId == null || s.t - this.lastRow < SAMPLE_EVERY_MS) return;
    this.lastRow = s.t;
    this.buf.push({
      t: s.t,
      speed: s.speed ?? null,
      rpm: s.rpm ?? null,
      tps: s.tps ?? null,
      temp: s.temp ?? null,
      load: s.load ?? null,
      volt: s.volt ?? null,
      lph: s.lph ?? null,
      accel: s.accel ?? null,
      stft: s.stft ?? null,
      ltft: s.ltft ?? null,
      gear: s.gear ?? null,
    });
    if (s.t - this.lastFlush > FLUSH_EVERY_MS) void this.flush();
  }

  flush(ended = false) {
    const id = this.tripId;
    if (id == null) return Promise.resolve();
    const rows = this.buf;
    this.buf = [];
    this.lastFlush = Date.now();
    this.busy = this.busy.then(async () => {
      try {
        const s = await getStore();
        await s.addSamples(id, rows);
        await s.updateTrip(id, { ...this.totals(), ...(ended ? { ended_at: Date.now() } : {}) });
      } catch (e) {
        console.warn('[DashMind] falha ao gravar viagem:', e);
      }
    });
    return this.busy;
  }

  async finish() {
    await this.flush(true);
    const id = this.tripId;
    this.tripId = null;
    return id;
  }
}
