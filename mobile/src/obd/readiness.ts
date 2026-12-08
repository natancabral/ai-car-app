const hexBytes = (line: string) =>
  (line.replace(/^\d:/, '').match(/[0-9A-F]{2}/gi) ?? []).map((h) => parseInt(h, 16));

/** Identificador do monitor; o nome exibido vem do idioma atual (chave `mon.<id>`). */
export type MonitorId = 'misfire' | 'fuel' | 'components' | 'catalyst' | 'catalystHeated' | 'evap' | 'secondaryAir' | 'o2' | 'o2heater' | 'egr';

export interface Monitor {
  name: MonitorId;
  complete: boolean;
}

export interface Readiness {
  mil: boolean;
  dtcCount: number;
  monitors: Monitor[];
  /** true quando todos os monitores suportados estão completos (pronto para vistoria) */
  ready: boolean;
}

// C = monitores suportados (a gasolina), D = incompletos (1 = ainda não concluído)
const SPARK: [bit: number, name: MonitorId][] = [
  [0, 'catalyst'],
  [1, 'catalystHeated'],
  [2, 'evap'],
  [3, 'secondaryAir'],
  [5, 'o2'],
  [6, 'o2heater'],
  [7, 'egr'],
];
// B: bits 0–2 suportados (falha de combustão, combustível, componentes), 4–6 incompletos
const CONTINUOUS: [bit: number, name: MonitorId][] = [
  [0, 'misfire'],
  [1, 'fuel'],
  [2, 'components'],
];

/** Interpreta a resposta do PID 0101 (modo 01). */
export function parseReadiness(res: string): Readiness | null {
  for (const l of res.split('\n')) {
    const b = hexBytes(l);
    const i = b.indexOf(0x41);
    if (i < 0 || b[i + 1] !== 0x01 || b.length < i + 6) continue;
    const [A, B, C, D] = b.slice(i + 2, i + 6);
    const monitors: Monitor[] = [];
    for (const [bit, name] of CONTINUOUS) if (B & (1 << bit)) monitors.push({ name, complete: !(B & (1 << (bit + 4))) });
    for (const [bit, name] of SPARK) if (C & (1 << bit)) monitors.push({ name, complete: !(D & (1 << bit)) });
    return { mil: !!(A & 0x80), dtcCount: A & 0x7f, monitors, ready: monitors.every((m) => m.complete) };
  }
  return null;
}
