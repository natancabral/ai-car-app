import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, Characteristic, Device } from 'react-native-ble-plx';
import { AppError, userError } from '../errors-core';
import { t } from '../i18n';
import { cmdLog } from './log';
import type { Found, Transport } from './types';

// btoa/atob existem no Hermes (RN ≥ 0.74)
const toB64 = (s: string) => btoa(s);
const fromB64 = (s: string) => atob(s);

let manager: BleManager | null = null;
export const ble = () => {
  if (!manager) {
    try {
      manager = new BleManager();
    } catch (e) {
      throw new AppError(
        t('err.noBle'),
        `${(e as Error).message}\nplatform: ${Platform.OS}\nLikely cause: running in Expo Go or on the web.`,
      );
    }
  }
  return manager;
};

export async function ensurePermissions(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const api = Number(Platform.Version);
  const perms =
    api >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const r = await PermissionsAndroid.requestMultiple(perms);
  if (Object.values(r).some((v) => v !== PermissionsAndroid.RESULTS.GRANTED)) {
    throw userError(t('err.btPermission'));
  }
}

export async function scan(onFound: (d: Found) => void, ms = 10000): Promise<void> {
  await ensurePermissions();
  const m = ble();
  const st = await m.state();
  if (st !== 'PoweredOn') throw userError(t('err.btOff'));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      m.stopDeviceScan();
      resolve();
    }, ms);
    m.startDeviceScan(null, { allowDuplicates: false }, (err, d) => {
      if (err) {
        clearTimeout(timer);
        m.stopDeviceScan();
        return reject(err);
      }
      if (d) onFound({ id: d.id, name: d.name ?? d.localName ?? t('obd.noName'), rssi: d.rssi });
    });
  });
}

export const stopScan = () => manager?.stopDeviceScan();

/** Aborta uma conexão em andamento (ou ativa) com o dispositivo. */
export const cancelConnection = (id: string) => manager?.cancelDeviceConnection(id).catch(() => {});

/** Transporte ELM327 sobre BLE: acha sozinho as características de notify/write. */
export class BleElm implements Transport {
  private dev!: Device;
  private writeChar!: Characteristic;
  private buffer = '';
  private waiter: ((s: string) => void) | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  onDisconnect?: () => void;

  async connect(id: string) {
    stopScan();
    this.dev = await ble().connectToDevice(id, { timeout: 15000 });
    await this.dev.discoverAllServicesAndCharacteristics();
    let notify: Characteristic | undefined;
    let write: Characteristic | undefined;
    for (const s of await this.dev.services()) {
      for (const c of await s.characteristics()) {
        if (!notify && (c.isNotifiable || c.isIndicatable)) notify = c;
        if (!write && (c.isWritableWithResponse || c.isWritableWithoutResponse) && !c.isNotifiable) write = c;
      }
      if (notify && write) break;
    }
    if (!write && notify && (notify.isWritableWithResponse || notify.isWritableWithoutResponse)) write = notify;
    if (!write || !notify) throw userError(t('err.notElm'));
    this.writeChar = write;
    notify.monitor((err, c) => {
      if (err || !c?.value) return;
      this.buffer += fromB64(c.value);
      if (this.buffer.includes('>') && this.waiter) {
        const txt = this.buffer.replace('>', '');
        this.buffer = '';
        const w = this.waiter;
        this.waiter = null;
        w(txt);
      }
    });
    this.dev.onDisconnected(() => this.onDisconnect?.());
  }

  /**
   * Inicializa o ELM327 e devolve { protocolo, isCAN, versão, número do protocolo }.
   * `preferProto` (ex.: '3') pula a busca automática, que em ISO 9141-2 leva vários segundos.
   */
  async init(preferProto?: string) {
    const version = (await this.send('ATZ', 4000)).split('\n').pop() ?? '';
    // sem eco/espaços/headers = menos bytes por resposta; ATAT2 = timeout adaptativo agressivo
    for (const c of ['ATE0', 'ATL0', 'ATH0', 'ATS0', 'ATAT2']) await this.send(c);
    const probe = async (p: string) => {
      await this.send('ATSP' + p);
      return this.send('0100', 20000); // dispara a detecção do protocolo
    };
    const bad = (r: string) => /UNABLE|ERROR|STOPPED|NO DATA/i.test(r);
    let r = await probe(preferProto ?? '0');
    if (preferProto && bad(r)) r = await probe('0'); // protocolo salvo não serviu: volta à busca automática
    if (/UNABLE|ERROR|STOPPED/i.test(r)) throw userError(t('err.carNoResponse'));
    const num = (await this.send('ATDPN')).replace(/[^0-9A-F]/gi, '');
    return { protocol: await this.send('ATDP'), isCAN: /^A?6/i.test(num), version, protoNum: num.replace(/^A/i, '') };
  }

  send(cmd: string, timeoutMs = 6000): Promise<string> {
    const run = () => this.exec(cmd, timeoutMs);
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p;
  }

  private async exec(cmd: string, timeoutMs: number): Promise<string> {
    this.buffer = '';
    cmdLog.add('>', cmd);
    const reply = new Promise<string>((resolve, reject) => {
      this.waiter = resolve;
      setTimeout(() => {
        if (this.waiter === resolve) {
          this.waiter = null;
          cmdLog.add('!', 'timeout em ' + cmd);
          reject(new Error('Timeout: ' + cmd));
        }
      }, timeoutMs);
    });
    const data = cmd + '\r';
    for (let i = 0; i < data.length; i += 20) {
      const chunk = toB64(data.slice(i, i + 20));
      if (this.writeChar.isWritableWithoutResponse) await this.writeChar.writeWithoutResponse(chunk);
      else await this.writeChar.writeWithResponse(chunk);
    }
    const out = (await reply)
      .replace(/\r/g, '\n')
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s && s.toUpperCase() !== cmd.toUpperCase())
      .join('\n');
    cmdLog.add('<', out.replace(/\n/g, ' | '));
    return out;
  }

  async disconnect() {
    try {
      await this.dev?.cancelConnection();
    } catch {}
  }
}
