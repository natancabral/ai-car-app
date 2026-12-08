export interface Transport {
  /** Envia um comando AT/OBD e devolve a resposta sem eco, linhas separadas por \n. */
  send(cmd: string, timeoutMs?: number): Promise<string>;
  disconnect(): Promise<void> | void;
}

export interface Sample {
  t: number;
  rpm?: number;
  speed?: number; // km/h
  tps?: number; // %
  temp?: number; // °C
  load?: number; // %
  volt?: number; // tensão da bateria (ATRV)
  maf?: number; // g/s
  map?: number; // kPa
  iat?: number; // °C, temperatura do ar de admissão
  stft?: number; // % ajuste de combustível curto prazo
  ltft?: number; // % ajuste de combustível longo prazo
  mil?: number; // 1 = luz da injeção acesa
  lph?: number; // consumo estimado, L/h
  gear?: number | null; // marcha estimada (0 = neutro/parado)
  accel?: number; // m/s², derivada da velocidade
}

export type Status = 'idle' | 'scanning' | 'connecting' | 'initializing' | 'live' | 'reconnecting' | 'error';

export interface SavedDevice {
  id: string;
  name: string;
}

export interface Found {
  id: string;
  name: string;
  rssi: number | null;
}
