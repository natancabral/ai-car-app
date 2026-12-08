import { userError } from '../errors-core';
import { t } from '../i18n';
import type { Sample, Transport } from './types';

const hexBytes = (line: string) =>
  (line.replace(/^\d:/, '').match(/[0-9A-F]{2}/gi) ?? []).map((h) => parseInt(h, 16));

type Key = 'rpm' | 'speed' | 'tps' | 'temp' | 'load' | 'volt' | 'maf' | 'map' | 'iat' | 'stft' | 'ltft' | 'mil';
const PIDS: Record<string, { key: Key; parse: (b: number[]) => number }> = {
  '010C': { key: 'rpm', parse: (b) => (b[0] * 256 + b[1]) / 4 },
  '010D': { key: 'speed', parse: (b) => b[0] },
  '0111': { key: 'tps', parse: (b) => (b[0] * 100) / 255 },
  '0105': { key: 'temp', parse: (b) => b[0] - 40 },
  '0104': { key: 'load', parse: (b) => (b[0] * 100) / 255 },
  '0110': { key: 'maf', parse: (b) => (b[0] * 256 + b[1]) / 100 },
  '010B': { key: 'map', parse: (b) => b[0] },
  '010F': { key: 'iat', parse: (b) => b[0] - 40 },
  '0106': { key: 'stft', parse: (b) => (b[0] - 128) * (100 / 128) },
  '0107': { key: 'ltft', parse: (b) => (b[0] - 128) * (100 / 128) },
  '0101': { key: 'mil', parse: (b) => (b[0] & 0x80 ? 1 : 0) },
  // comando do próprio ELM327: tensão no pino 16 (bateria). Responde até com o carro desligado.
  ATRV: { key: 'volt', parse: () => NaN },
};
const FAST = ['010D', '010C', '0111']; // todo ciclo
const SLOW = ['0105', '0104', '0110', '010B', '010F', '0106', '0107', '0101', 'ATRV']; // um por ciclo

export function parsePid(cmd: string, res: string): number | null {
  if (!res || /NO DATA|UNABLE|ERROR|STOPPED|\?/i.test(res)) return null;
  if (cmd === 'ATRV') {
    const m = res.match(/(\d+(?:\.\d+)?)\s*V/i);
    return m ? parseFloat(m[1]) : null;
  }
  const id = parseInt(cmd.slice(2), 16);
  for (const l of res.split('\n')) {
    if (/SEARCHING|BUS|INIT/i.test(l)) continue;
    const b = hexBytes(l);
    const i = b.indexOf(0x41);
    if (i >= 0 && b[i + 1] === id) {
      const v = PIDS[cmd].parse(b.slice(i + 2));
      return Number.isFinite(v) ? v : null;
    }
  }
  return null;
}

export class Poller {
  private supported: Record<string, boolean> = {};
  private cur: Partial<Record<Key, number>> = {};
  private running = false;
  private gen = 0;
  private loop: Promise<void> | null = null;
  private prev: { t: number; speed: number } | null = null;
  private accel = 0;
  /** true durante uma medição de desempenho: lê só velocidade/RPM/acelerador para amostrar mais rápido */
  fastOnly = false;

  constructor(private tx: Transport) {}

  /** Sufixo "1" no pedido avisa o ELM327 que só 1 ECU responde: ele não espera o timeout das demais (ganho grande em CAN). */
  private suffix = true;

  private async read(cmd: string) {
    const wire = this.suffix && /^01[0-9A-F]{2}$/.test(cmd) ? cmd + '1' : cmd;
    return parsePid(cmd, await this.tx.send(wire, 4000));
  }

  async detect() {
    const probe = async () => {
      for (const c of [...FAST, ...SLOW]) {
        const v = await this.read(c);
        this.supported[c] = v != null;
        if (v != null) this.cur[PIDS[c].key] = v;
      }
    };
    await probe();
    if (!this.supported['010C'] && !this.supported['010D'] && this.suffix) {
      this.suffix = false; // clone que não aceita o sufixo: refaz sem ele
      await probe();
    }
    if (!this.supported['010C'] && !this.supported['010D']) {
      throw userError(t('err.carNoPids'));
    }
  }

  /** Inicia o laço de leitura. Chamar de novo substitui o laço anterior (que sai sozinho). */
  run(onSample: (s: Sample) => void): Promise<void> {
    const gen = ++this.gen;
    this.running = true;
    return (this.loop = this.loopFn(onSample, gen));
  }

  private async loopFn(onSample: (s: Sample) => void, gen: number) {
    const fast = FAST.filter((c) => this.supported[c]);
    const slow = SLOW.filter((c) => this.supported[c]);
    let k = 0;
    let errors = 0;
    const alive = () => this.running && gen === this.gen;
    while (alive()) {
      try {
        for (const c of fast) {
          if (!alive()) break;
          const v = await this.read(c);
          if (v != null) this.cur[PIDS[c].key] = v;
        }
        if (slow.length && !this.fastOnly) {
          const c = slow[k++ % slow.length];
          const v = await this.read(c);
          if (v != null) this.cur[PIDS[c].key] = v;
        }
        errors = 0;
        const t = Date.now();
        const sp = this.cur.speed;
        if (sp != null) {
          if (this.prev && t - this.prev.t > 50) {
            const a = ((sp - this.prev.speed) / 3.6) / ((t - this.prev.t) / 1000);
            this.accel = this.accel * 0.6 + a * 0.4; // suaviza o ruído da velocidade inteira
          }
          this.prev = { t, speed: sp };
        }
        onSample({ t, ...this.cur, accel: this.accel });
      } catch (e) {
        if (++errors >= 5) throw e;
      }
    }
  }

  stop() {
    this.running = false;
  }

  /** Para o laço e espera a leitura em andamento terminar (para rodar um comando de diagnóstico sem interferência). */
  async stopAndWait() {
    this.running = false;
    await this.loop?.catch(() => {});
  }
}
