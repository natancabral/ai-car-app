import { cmdLog } from './log';
import type { Transport } from './types';

/** Simula um ELM327 + carro acelerando/freando, para testar o app sem o veículo. */
export class SimElm implements Transport {
  private t0 = Date.now();

  private state() {
    const t = (Date.now() - this.t0) / 1000;
    // ciclo de 30 s: acelera, mantém, freia
    const ph = t % 32;
    let speed: number, tps: number;
    if (ph < 12) { speed = 5 + 105 * (1 - Math.cos((ph / 12) * Math.PI)) / 2; tps = 55 + 25 * Math.sin(ph); }
    else if (ph < 18) { speed = 110 + 4 * Math.sin(ph); tps = 22 + 4 * Math.sin(ph * 2); }
    else if (ph < 26) { speed = 110 - 105 * (1 - Math.cos(((ph - 18) / 8) * Math.PI)) / 2; tps = 0; }
    else { speed = 0; tps = 0; }
    // marcha por velocidade
    const gears = [0, 20, 40, 62, 85, 120];
    const g = Math.max(1, gears.findIndex((v) => speed < v));
    const ratio = [0, 118, 66, 44, 33, 26][g] ?? 26;
    const rpm = Math.max(800, speed * ratio + (tps > 0 ? tps * 6 : 0));
    return { speed: Math.round(speed), rpm, tps: Math.max(0, tps), temp: 88 + Math.round(3 * Math.sin(t / 9)), load: 20 + tps * 0.7 };
  }

  async send(cmd: string): Promise<string> {
    const out = await this.reply(cmd);
    cmdLog.add('>', cmd);
    cmdLog.add('<', out.replace(/\n/g, ' | '));
    return out;
  }

  private async reply(cmd: string): Promise<string> {
    await new Promise((r) => setTimeout(r, 35));
    const s = this.state();
    const hex = (...b: number[]) => b.map((x) => Math.round(x).toString(16).toUpperCase().padStart(2, '0')).join(' ');
    switch (cmd.toUpperCase().replace(/^(01[0-9A-F]{2})1$/, '$1')) {
      case '010C': { const v = Math.round(s.rpm * 4); return '41 0C ' + hex(v >> 8, v & 255); }
      case '010D': return '41 0D ' + hex(s.speed);
      case '0111': return '41 11 ' + hex((s.tps * 255) / 100);
      case '0105': return '41 05 ' + hex(s.temp + 40);
      case '0104': return '41 04 ' + hex((s.load * 255) / 100);
      case 'ATRV': return (s.rpm > 0 ? 14.1 + 0.2 * Math.sin(Date.now() / 3000) : 12.6).toFixed(1) + 'V';
      case 'ATI': return 'ELM327 v2.2 (simulador)';
      case 'ATDP': return 'ISO 9141-2';
      case '0110': { const v = Math.round((2 + s.rpm * s.load / 8000) * 100); return '41 10 ' + hex(v >> 8, v & 255); }
      case '010B': return '41 0B ' + hex(30 + s.load * 0.7);
      case '010F': return '41 0F ' + hex(32 + 40);
      // MIL acesa, 2 códigos; monitores: misfire/combustível/componentes ok, catalisador e sonda incompletos
      case '0101': return '41 01 82 07 65 21';
      case '0106': return '41 06 ' + hex(128 + 3);
      case '0107': return '41 07 ' + hex(128 + 6);
      case '0902': return '49 02 01 00 00 00 4A\n49 02 02 53 33 54 44\n49 02 03 36 32 56 34\n49 02 04 59 34 31 32\n49 02 05 33 34 35 36';
      case '020200': return '42 02 00 01 33';
      case '020C00': { const v = 2350 * 4; return '42 0C 00 ' + hex(v >> 8, v & 255); }
      case '020D00': return '42 0D 00 ' + hex(62);
      case '020500': return '42 05 00 ' + hex(91 + 40);
      case '020400': return '42 04 00 ' + hex(55);
      case '021100': return '42 11 00 ' + hex(40);
      case '03': return '43 01 33 03 02 00 00';
      case '07': return 'NO DATA';
      case '04': return '44';
      default: return 'OK';
    }
  }
  disconnect() {}
}
