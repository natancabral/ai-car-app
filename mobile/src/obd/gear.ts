/** RPM por km/h em cada marcha. Valores aproximados — ajuste por Configurações se a marcha vier errada. */
export const DEFAULT_RATIOS = [118, 66, 44, 33, 26];

/** Estima a marcha pela relação RPM/velocidade. null = embreagem pisada / neutro; 0 = parado. */
export function estimateGear(speed: number, rpm: number, ratios: number[] = DEFAULT_RATIOS): number | null {
  if (speed < 4) return 0;
  const r = rpm / speed;
  let best = -1;
  let bestErr = Infinity;
  ratios.forEach((x, i) => {
    const err = Math.abs(Math.log(r / x));
    if (err < bestErr) {
      bestErr = err;
      best = i;
    }
  });
  return bestErr < 0.14 ? best + 1 : null;
}
