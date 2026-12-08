import type { Transport } from './types';

const hexBytes = (line: string) =>
  (line.replace(/^\d:/, '').match(/[0-9A-F]{2}/gi) ?? []).map((h) => parseInt(h, 16));

export const decodeDTC = (b1: number, b2: number) =>
  'PCBU'[b1 >> 6] +
  ((b1 >> 4) & 3) +
  (((b1 & 0xf) << 8) | b2).toString(16).toUpperCase().padStart(3, '0');

export interface Dtc {
  code: string;
  kind: 'Confirmado' | 'Pendente';
}

export async function readDtcs(tx: Transport, isCAN: boolean): Promise<Dtc[]> {
  const out: Dtc[] = [];
  for (const [mode, kind] of [['03', 'Confirmado'], ['07', 'Pendente']] as const) {
    const res = await tx.send(mode, 10000);
    if (/NO DATA/i.test(res)) continue;
    const resp = parseInt(mode, 16) + 0x40;
    const lines = res.split('\n').filter((l) => !/SEARCHING|BUS INIT/i.test(l));
    let bytes: number[] = [];
    if (isCAN) {
      const all = lines.flatMap(hexBytes);
      const i = all.indexOf(resp);
      if (i >= 0) bytes = all.slice(i + 2);
    } else {
      for (const l of lines) {
        const bs = hexBytes(l);
        if (bs[0] === resp) bytes.push(...bs.slice(1));
      }
    }
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) continue;
      out.push({ code: decodeDTC(bytes[i], bytes[i + 1]), kind });
    }
  }
  return out;
}

export async function clearDtcs(tx: Transport): Promise<boolean> {
  return /44/.test(await tx.send('04', 10000));
}
