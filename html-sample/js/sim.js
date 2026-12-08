// Simulador de percurso: gera amostras como se viessem do carro (para testar sem adaptador).
(function (root) {
  const GEAR_KMH_PER_KRPM = [7, 13, 20, 27, 34];
  // fases: acelera/freia até "to" (km/h) com "a" (m/s²), ou segura por "hold" segundos
  const ROUTE = [
    { to: 50, a: 2.2 }, { hold: 6 }, { to: 90, a: 1.3 }, { hold: 10 },
    { to: 0, a: -2.6 }, { hold: 4 },
    { to: 100, a: 2.4 }, { hold: 8 }, { to: 40, a: -1.6 }, { to: 70, a: 0.9 },
    { to: 0, a: -3.0 }, { hold: 5 },
  ];

  function createSim(onSample, intervalMs = 250) {
    let v = 0, phase = 0, holdLeft = 0, gear = 0, temp = 55, last = Date.now(), timer = null;
    const noise = (n) => (Math.random() - 0.5) * n;

    function step() {
      const now = Date.now(), dt = (now - last) / 1000; last = now;
      const ph = ROUTE[phase];
      let a = 0;
      if (ph.hold != null) {
        if (holdLeft <= 0) holdLeft = ph.hold;
        holdLeft -= dt; a = noise(0.15);
        if (holdLeft <= 0) { holdLeft = 0; phase = (phase + 1) % ROUTE.length; }
      } else {
        a = ph.a;
        v += a * dt * 3.6;
        if ((a > 0 && v >= ph.to) || (a < 0 && v <= ph.to)) { v = ph.to; phase = (phase + 1) % ROUTE.length; }
      }
      v = Math.max(0, v);

      let rpm = Math.max(800, v / GEAR_KMH_PER_KRPM[gear] * 1000);
      if (rpm > 3300 && gear < 4) gear++;
      if (rpm < 1500 && gear > 0 && v > 5) gear--;
      if (v < 3) gear = 0;
      rpm = Math.max(800, v / GEAR_KMH_PER_KRPM[gear] * 1000) + noise(40);

      const tps = Math.min(100, Math.max(0, 6 + a * 11 + v * 0.1 + noise(2)));
      const map = 28 + tps * 0.72;
      const iat = 32;
      temp = Math.min(90, temp + dt * 0.4);
      const rho = map * 1000 / (287 * (iat + 273.15));
      let maf = 0.75 * 2.0 * (rpm / 120) * rho;
      if (a < -0.5 && rpm > 1500) maf *= 0.25;              // corte de injeção em desaceleração
      maf += noise(0.2);

      onSample({
        t: now, speed: Math.round(v), rpm: Math.round(rpm), tps: +tps.toFixed(1),
        temp: Math.round(temp), maf: +Math.max(0.3, maf).toFixed(2), map: Math.round(map), iat,
      });
    }
    return {
      start() { last = Date.now(); timer = setInterval(step, intervalMs); },
      stop() { clearInterval(timer); timer = null; },
    };
  }

  const api = { createSim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sim = api;
})(typeof window !== 'undefined' ? window : globalThis);
