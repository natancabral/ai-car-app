import { useCallback, useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { showError } from './errors';
import { t } from './i18n';
import { BleElm, cancelConnection, scan, stopScan } from './obd/ble';
import { getStore, type PerfRow } from './db';
import { readFreezeFrame, readReadinessMonitors, readVehicleInfo, type VehicleInfo } from './obd/diag';
import { clearDtcs, readDtcs, type Dtc } from './obd/dtc';
import { DEFAULT_RATIOS, estimateGear } from './obd/gear';
import type { FreezeFrame } from './obd/info';
import { fuelLph } from './obd/fuel';
import type { Readiness } from './obd/readiness';
import { PerfTracker, type PerfKind, type PerfResult } from './perf';
import { Recorder } from './recorder';
import { Poller } from './obd/pids';
import { SimElm } from './obd/sim';
import type { Found, Sample, SavedDevice, Status, Transport } from './obd/types';
import type { Settings } from './settings';
import { load, remove, save } from './store';

const HISTORY = 90;
const RETRY_DELAYS = [2000, 5000, 10000];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Trip {
  startedAt: number;
  distanceKm: number;
  /** tempo com o carro em movimento, em ms */
  movingMs: number;
  maxSpeed: number;
  fuelL: number;
  /** picos de aceleração e frenagem, em g */
  maxG: number;
  maxBrakeG: number;
}

const newTrip = (): Trip => ({ startedAt: Date.now(), distanceKm: 0, movingMs: 0, maxSpeed: 0, fuelL: 0, maxG: 0, maxBrakeG: 0 });

export interface PerfState {
  active: PerfKind[];
  /** resultados desta sessão (mais recente primeiro) */
  results: PerfResult[];
  /** melhores tempos reais, salvos no banco */
  best: Partial<Record<PerfKind, PerfRow>>;
}

export interface Diagnostics {
  freeze?: FreezeFrame | null;
  readiness?: Readiness | null;
  info?: VehicleInfo;
}

export function useObd(settings: Settings, settingsLoaded: boolean) {
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [found, setFound] = useState<Found[]>([]);
  const [sample, setSample] = useState<Sample>({ t: 0 });
  const [speedHist, setSpeedHist] = useState<number[]>([]);
  const [trip, setTrip] = useState<Trip>(newTrip);
  const [perf, setPerf] = useState<PerfState>({ active: [], results: [], best: {} });
  const [diag, setDiag] = useState<Diagnostics>({});
  const [dtcs, setDtcs] = useState<Dtc[] | null>(null);
  const [protocol, setProtocol] = useState('');
  const [sim, setSim] = useState(false);
  const [lastDevice, setLastDevice] = useState<SavedDevice | null>(null);
  /** dispositivo sendo conectado agora (para o card "Conectando a…") */
  const [target, setTarget] = useState<SavedDevice | null>(null);

  const tx = useRef<Transport | null>(null);
  const poller = useRef<Poller | null>(null);
  const isCAN = useRef(false);
  const tripRef = useRef<Trip>(trip);
  const tracker = useRef(new PerfTracker());
  const recorder = useRef<Recorder | null>(null);
  const elmVersion = useRef('');
  const protoNum = useRef<string | undefined>(undefined);
  const [hz, setHz] = useState(0);
  const hzWin = useRef({ t: 0, n: 0 });
  const simRef = useRef(false);
  const lastHist = useRef(0);
  const lastT = useRef<number | null>(null);
  const perfActive = useRef('');
  const diagLock = useRef<Promise<void>>(Promise.resolve());
  /** true quando o usuário pediu para desconectar/cancelar: não reconecta */
  const userStopped = useRef(false);
  /** evita tratar a mesma queda duas vezes (poller + evento de desconexão) */
  const recovering = useRef(false);
  const autoTried = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    load<{ device: SavedDevice | null }>('lastDevice', { device: null }).then((v) => setLastDevice(v.device));
  }, []);

  const fail = (e: unknown, title?: string) => {
    setStatus('error');
    setMessage(showError(e, title));
  };

  const startScan = useCallback(async () => {
    userStopped.current = false;
    setFound([]);
    setStatus('scanning');
    setMessage(t('obd.scanning'));
    try {
      await scan((d) =>
        setFound((l) => (l.some((x) => x.id === d.id) ? l : [...l, d].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999)))),
      );
      setStatus((s) => (s === 'scanning' ? 'idle' : s));
      setMessage('');
    } catch (e) {
      fail(e);
    }
  }, []);

  const onSample = useCallback((raw: Sample) => {
    const cfg = settingsRef.current;
    const s: Sample = { ...raw };
    // consumo estimado e marcha
    const lph = fuelLph(s, { disp: cfg.disp, ve: cfg.ve, afr: 13.8, dens: 750 });
    if (lph != null) s.lph = lph;
    if (s.speed != null && s.rpm != null) s.gear = estimateGear(s.speed, s.rpm, DEFAULT_RATIOS);
    setSample(s);
    // taxa real de atualização (ciclos de leitura por segundo)
    const w = hzWin.current;
    w.n++;
    if (!w.t) w.t = s.t;
    else if (s.t - w.t >= 2000) {
      setHz((w.n * 1000) / (s.t - w.t));
      w.t = s.t;
      w.n = 0;
    }
    recorder.current?.push(s);
    if (s.speed == null) return;
    const sp = s.speed;

    // viagem: integra distância e combustível pelos intervalos reais entre amostras
    const tr = tripRef.current;
    const dt = lastT.current != null ? s.t - lastT.current : 0;
    lastT.current = s.t;
    if (dt > 0 && dt < 5000) {
      tr.distanceKm += (sp * dt) / 3_600_000;
      tr.movingMs += sp > 0 ? dt : 0;
      if (s.lph != null) tr.fuelL += (s.lph * dt) / 3_600_000;
    }
    tr.maxSpeed = Math.max(tr.maxSpeed, sp);
    const g = (s.accel ?? 0) / 9.81;
    tr.maxG = Math.max(tr.maxG, g);
    tr.maxBrakeG = Math.max(tr.maxBrakeG, -g);
    setTrip({ ...tr });

    if (s.t - lastHist.current > 400) {
      lastHist.current = s.t;
      setSpeedHist((h) => [...h.slice(-(HISTORY - 1)), sp]);
    }

    // medições de desempenho: durante uma, lê só velocidade/RPM/acelerador para amostrar mais rápido
    const pt = tracker.current;
    const done = pt.push(s.t, sp);
    poller.current && (poller.current.fastOnly = pt.running);
    if (done.length || pt.active.join() !== perfActive.current) {
      perfActive.current = pt.active.join();
      setPerf((p) => ({ ...p, active: [...pt.active], results: [...pt.results] }));
    }
    for (const r of done) {
      if (settingsRef.current.haptics && Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      getStore()
        .then(async (st) => {
          await st.addPerf({ kind: r.kind, seconds: r.seconds, meters: r.meters, at: r.at }, simRef.current);
          const best = await st.bestPerf();
          setPerf((p) => ({ ...p, best }));
        })
        .catch(() => {});
    }
  }, []);

  /** Inicializa o ELM327, detecta os PIDs e começa a leitura. Lança erro se falhar. */
  const start = useCallback(
    async (transport: Transport, simulated: boolean, quiet: boolean, preferProto?: string) => {
      tx.current = transport;
      setSim(simulated);
      if (!quiet) {
        setStatus('initializing');
        setMessage(t('obd.initializing'));
      }
      if (transport instanceof BleElm) {
        const r = await transport.init(preferProto ?? protoNum.current);
        protoNum.current = r.protoNum;
        isCAN.current = r.isCAN;
        elmVersion.current = r.version;
        setProtocol(r.protocol);
      } else {
        setProtocol('ISO 9141-2');
      }
      if (!quiet) setMessage(t('obd.detecting'));
      const p = new Poller(transport);
      poller.current = p;
      await p.detect();
      lastT.current = null;
      tracker.current = new PerfTracker();
      simRef.current = simulated;
      if (!recorder.current?.id) {
        tripRef.current = newTrip();
        setTrip({ ...tripRef.current });
        const rec = new Recorder(() => {
          const cur = tripRef.current;
          return { distance_km: cur.distanceKm, moving_ms: Math.round(cur.movingMs), max_speed: cur.maxSpeed, fuel_l: cur.fuelL, max_g: cur.maxG, max_brake_g: cur.maxBrakeG };
        });
        recorder.current = rec;
        await rec.start(simulated);
      }
      getStore().then((st) => st.bestPerf()).then((best) => setPerf((p) => ({ ...p, best }))).catch(() => {});
      setStatus('live');
      setMessage('');
      p.run(onSample).catch((e) => lost.current(e));
    },
    [onSample],
  );

  /** Abre a conexão BLE com um dispositivo e devolve o transporte pronto para o init. */
  const open = useCallback(async (dev: SavedDevice) => {
    const adapter = new BleElm();
    adapter.onDisconnect = () => lost.current(new Error('Adapter disconnected.'));
    await adapter.connect(dev.id);
    return adapter;
  }, []);

  /** Queda de conexão durante o uso: tenta reconectar sozinho antes de desistir. */
  const lost = useRef<(e: unknown) => void>(() => {});
  lost.current = async (e: unknown) => {
    if (userStopped.current || recovering.current) return;
    recovering.current = true;
    poller.current?.stop();
    const dev = lastDevice;
    try {
      if (!sim && dev && settingsRef.current.autoReconnect) {
        setStatus('reconnecting');
        for (let i = 0; i < RETRY_DELAYS.length; i++) {
          setMessage(t('obd.reconnecting', { i: i + 1, n: RETRY_DELAYS.length }));
          await wait(RETRY_DELAYS[i]);
          if (userStopped.current) return;
          try {
            await tx.current?.disconnect();
            await start(await open(dev), false, true);
            return;
          } catch {}
        }
      }
      await tx.current?.disconnect();
      await recorder.current?.finish();
      recorder.current = null;
      fail(e, t('err.lostTitle'));
    } finally {
      recovering.current = false;
    }
  };

  const connectTo = useCallback(
    async (dev: SavedDevice) => {
      userStopped.current = false;
      stopScan();
      setTarget(dev);
      setStatus('connecting');
      setMessage(t('connect.connecting', { name: dev.name }));
      let adapter: BleElm | null = null;
      try {
        adapter = await open(dev);
        if (userStopped.current) return void adapter.disconnect();
        setSpeedHist([]);
        const saved = await load<{ n: string | null }>('proto:' + dev.id, { n: null });
        await start(adapter, false, false, saved.n ?? undefined);
        setLastDevice(dev);
        save('lastDevice', { device: dev });
        if (protoNum.current) save('proto:' + dev.id, { n: protoNum.current });
      } catch (e) {
        await adapter?.disconnect();
        if (!userStopped.current) fail(e);
      } finally {
        setTarget(null);
      }
    },
    [open, start],
  );

  const connect = useCallback(
    (id: string) => connectTo({ id, name: found.find((d) => d.id === id)?.name ?? 'adaptador' }),
    [connectTo, found],
  );

  // Ao abrir o app: conecta sozinho no último adaptador usado
  useEffect(() => {
    if (!settingsLoaded || autoTried.current || !lastDevice) return;
    autoTried.current = true;
    if (Platform.OS !== 'web' && settings.autoConnect && status === 'idle') connectTo(lastDevice);
  }, [settingsLoaded, lastDevice, settings.autoConnect, status, connectTo]);

  /** "Escolher outro": aborta a conexão automática em andamento. */
  const cancelConnect = useCallback(async () => {
    userStopped.current = true;
    if (target) cancelConnection(target.id);
    await tx.current?.disconnect();
    setTarget(null);
    setStatus('idle');
    setMessage('');
  }, [target]);

  const connectSim = useCallback(async () => {
    userStopped.current = false;
    stopScan();
    setSpeedHist([]);
    try {
      await start(new SimElm(), true, false);
    } catch (e) {
      fail(e);
    }
  }, [start]);

  /** Encena a conexão: aparece o adaptador na lista, "conecta" e abre o painel simulado. */
  const simulateConnection = useCallback(async () => {
    userStopped.current = false;
    setFound([]);
    setStatus('scanning');
    setMessage(t('obd.scanning'));
    await wait(900);
    setFound([{ id: 'sim-1', name: 'TV-Box 4K', rssi: -88 }]);
    await wait(700);
    setFound((l) => [{ id: 'sim-2', name: 'VGATE iCar Pro BLE', rssi: -54 }, ...l]);
    await wait(1200);
    setStatus('connecting');
    setMessage(t('connect.connecting', { name: 'VGATE iCar Pro BLE' }));
    await wait(1100);
    await connectSim();
  }, [connectSim]);

  const disconnect = useCallback(async () => {
    userStopped.current = true;
    poller.current?.stop();
    await tx.current?.disconnect();
    tx.current = null;
    await recorder.current?.finish();
    recorder.current = null;
    setStatus('idle');
    setMessage('');
    setSample({ t: 0 });
    setDtcs(null);
    setDiag({});
    setPerf((p) => ({ ...p, active: [], results: [] }));
  }, []);

  const forgetDevice = useCallback(async () => {
    setLastDevice(null);
    await remove('lastDevice');
  }, []);

  const resetTrip = useCallback(() => {
    tripRef.current = newTrip();
    setTrip({ ...tripRef.current });
    lastT.current = null;
  }, []);

  /** Pausa o polling, executa um comando de diagnóstico e retoma. */
  const withPaused = useCallback(
    async <T,>(fn: (t: Transport) => Promise<T>): Promise<T | undefined> => {
      if (!tx.current) return undefined;
      // um comando de diagnóstico por vez (toques rápidos não devem sobrepor)
      const prev = diagLock.current;
      let release!: () => void;
      diagLock.current = new Promise<void>((r) => (release = r));
      await prev;
      try {
        if (!tx.current) return undefined;
        await poller.current?.stopAndWait();
        return await fn(tx.current);
      } finally {
        if (tx.current) poller.current?.run(onSample).catch((e) => lost.current(e));
        release();
      }
    },
    [onSample],
  );

  const logDtcs = useCallback((rows: Dtc[], cleared = false) => {
    const at = Date.now();
    const entries = cleared ? [{ at, code: '-', kind: 'Apagado' as const }] : rows.map((d) => ({ at, code: d.code, kind: d.kind }));
    if (entries.length && !simRef.current) getStore().then((st) => st.addDtcLog(entries)).catch(() => {});
  }, []);

  const readCodes = useCallback(async () => {
    const r = await withPaused((t) => readDtcs(t, isCAN.current));
    if (r) {
      setDtcs(r);
      logDtcs(r);
    }
  }, [withPaused, logDtcs]);

  const clearCodes = useCallback(async () => {
    const ok = await withPaused(async (t) => {
      const res = await clearDtcs(t);
      if (res) logDtcs([], true);
      setDtcs(await readDtcs(t, isCAN.current));
      return res;
    });
    return !!ok;
  }, [withPaused, logDtcs]);

  const readFreeze = useCallback(async () => {
    const r = await withPaused((t) => readFreezeFrame(t));
    setDiag((d) => ({ ...d, freeze: r ?? null }));
  }, [withPaused]);

  const readReadiness = useCallback(async () => {
    const r = await withPaused((t) => readReadinessMonitors(t));
    setDiag((d) => ({ ...d, readiness: r ?? null }));
  }, [withPaused]);

  const readInfo = useCallback(async () => {
    const r = await withPaused((t) => readVehicleInfo(t));
    if (r) setDiag((d) => ({ ...d, info: { ...r, elm: elmVersion.current || r.elm } }));
  }, [withPaused]);

  useEffect(
    () => () => {
      userStopped.current = true;
      poller.current?.stop();
    },
    [],
  );

  return {
    status, message, found, sample, speedHist, hz, perf, trip, dtcs, diag, protocol, sim, lastDevice, target,
    startScan, connect, connectTo, cancelConnect, connectSim, simulateConnection, disconnect, readCodes, clearCodes, readFreeze, readReadiness, readInfo, forgetDevice, resetTrip,
  };
}
