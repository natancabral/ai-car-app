export interface FuelCfg {
  /** cilindrada em litros */
  disp: number;
  /** rendimento volumétrico (0–1), usado quando não há sensor MAF */
  ve: number;
  /** relação ar/combustível (gasolina ≈ 14,7; com etanol, menor) */
  afr: number;
  /** densidade do combustível, g/L */
  dens: number;
}

export const DEFAULT_FUEL: FuelCfg = { disp: 2.0, ve: 0.75, afr: 13.8, dens: 750 };

interface AirInputs {
  maf?: number;
  map?: number;
  rpm?: number;
  iat?: number;
}

/** Massa de ar em g/s: MAF se existir; senão estimada por MAP (speed-density). */
export function airGs(s: AirInputs, cfg: FuelCfg): number | null {
  if (s.maf != null) return s.maf;
  if (s.map != null && s.rpm != null) {
    const T = (s.iat ?? 30) + 273.15;
    const rho = (s.map * 1000) / (287 * T); // kg/m³
    return cfg.ve * cfg.disp * (s.rpm / 120) * rho; // 4 tempos: 1 admissão a cada 2 voltas
  }
  return null;
}

/** Consumo instantâneo em L/h. */
export function fuelLph(s: AirInputs, cfg: FuelCfg): number | null {
  const air = airGs(s, cfg);
  return air == null ? null : (air / cfg.afr / cfg.dens) * 3600;
}

/** km/L instantâneo (null parado). */
export function kmPerL(speed: number, lph: number): number | null {
  return speed >= 3 && lph > 0.05 ? speed / lph : null;
}
