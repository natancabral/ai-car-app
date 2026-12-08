const hexBytes = (line: string) =>
  (line.replace(/^\d:/, '').match(/[0-9A-F]{2}/gi) ?? []).map((h) => parseInt(h, 16));

/** Interpreta a resposta do PID 0902 (VIN), em CAN (multi-quadro) ou ISO 9141-2. */
export function parseVin(res: string): string | null {
  const bytes: number[] = [];
  for (const raw of res.split('\n')) {
    const l = raw.trim();
    if (!l || /^[0-9A-F]{3}$/i.test(l) || /SEARCHING|BUS|INIT/i.test(l)) continue; // linha de tamanho (CAN)
    const b = hexBytes(l);
    bytes.push(...(b[0] === 0x49 && b[1] === 0x02 ? b.slice(3) : b));
  }
  const vin = bytes
    .filter((c) => c >= 0x30 && c <= 0x5a)
    .map((c) => String.fromCharCode(c))
    .join('')
    .replace(/[^A-HJ-NPR-Z0-9]/g, '');
  return vin.length >= 17 ? vin.slice(-17) : null;
}

export interface FreezeFrame {
  code: string | null;
  rpm?: number;
  speed?: number;
  temp?: number;
  load?: number;
  tps?: number;
}

/** Interpreta uma resposta de modo 02: "42 <pid> <frame> <dados>". */
export function parseFreeze(pid: number, res: string): number[] | null {
  if (!res || /NO DATA|UNABLE|ERROR|\?/i.test(res)) return null;
  for (const l of res.split('\n')) {
    const b = hexBytes(l);
    const i = b.indexOf(0x42);
    if (i >= 0 && b[i + 1] === pid) return b.slice(i + 3);
  }
  return null;
}
