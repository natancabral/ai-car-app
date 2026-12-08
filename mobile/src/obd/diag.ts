import { decodeDTC } from './dtc';
import { parseFreeze, parseVin, type FreezeFrame } from './info';
import { parseReadiness, type Readiness } from './readiness';
import type { Transport } from './types';

export async function readFreezeFrame(tx: Transport): Promise<FreezeFrame | null> {
  const dtc = parseFreeze(0x02, await tx.send('020200', 6000));
  const ask = async (pid: number) => parseFreeze(pid, await tx.send('02' + pid.toString(16).toUpperCase().padStart(2, '0') + '00', 6000));
  const rpm = await ask(0x0c);
  const speed = await ask(0x0d);
  const temp = await ask(0x05);
  const load = await ask(0x04);
  const tps = await ask(0x11);
  const code = dtc && dtc.length >= 2 && (dtc[0] || dtc[1]) ? decodeDTC(dtc[0], dtc[1]) : null;
  if (!code && !rpm && !speed && !temp) return null; // ECU sem freeze frame armazenado
  return {
    code,
    rpm: rpm ? (rpm[0] * 256 + rpm[1]) / 4 : undefined,
    speed: speed?.[0],
    temp: temp ? temp[0] - 40 : undefined,
    load: load ? (load[0] * 100) / 255 : undefined,
    tps: tps ? (tps[0] * 100) / 255 : undefined,
  };
}

export async function readReadinessMonitors(tx: Transport): Promise<Readiness | null> {
  return parseReadiness(await tx.send('0101', 6000));
}

export interface VehicleInfo {
  elm: string;
  protocol: string;
  vin: string | null;
}

export async function readVehicleInfo(tx: Transport): Promise<VehicleInfo> {
  const elm = await tx.send('ATI', 3000);
  const protocol = await tx.send('ATDP', 3000);
  let vin: string | null = null;
  try {
    vin = parseVin(await tx.send('0902', 10000));
  } catch {} // muitos carros antigos não suportam o PID
  return { elm, protocol, vin };
}
