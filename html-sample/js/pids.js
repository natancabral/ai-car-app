// PIDs OBD-II, polling e cálculo de consumo. Roda no navegador e no Node (UMD simples).
(function (root) {
  const PIDS = {
    '010C': { key: 'rpm',   parse: b => (b[0] * 256 + b[1]) / 4 },
    '010D': { key: 'speed', parse: b => b[0] },
    '0111': { key: 'tps',   parse: b => b[0] * 100 / 255 },
    '0105': { key: 'temp',  parse: b => b[0] - 40 },
    '0110': { key: 'maf',   parse: b => (b[0] * 256 + b[1]) / 100 },   // g/s
    '010B': { key: 'map',   parse: b => b[0] },                        // kPa
    '010F': { key: 'iat',   parse: b => b[0] - 40 },
    '0104': { key: 'load',  parse: b => b[0] * 100 / 255 },
  };
  const FAST = ['010D', '010C', '0111'];                // lidos a cada ciclo
  const SLOW = ['0110', '010B', '010F', '0105', '0104']; // um por ciclo, em rodízio

  function hexBytes(line) {
    return (line.replace(/^\d:/, '').match(/[0-9A-F]{2}/gi) || []).map(h => parseInt(h, 16));
  }

  function parseResponse(cmd, res) {
    if (!res || /NO DATA|UNABLE|ERROR|STOPPED|\?/i.test(res)) return null;
    const id = parseInt(cmd.slice(2), 16);
    for (const l of res.split('\n')) {
      if (/SEARCHING|BUS|INIT/i.test(l)) continue;
      const b = hexBytes(l);
      const i = b.indexOf(0x41);
      if (i >= 0 && b[i + 1] === id) {
        const v = PIDS[cmd].parse(b.slice(i + 2));
        return Number.isFinite(v) ? v : null;
      }
    }
    return null;
  }

  // send(cmd) -> Promise<string>  (resposta já sem eco, linhas separadas por \n)
  class Poller {
    constructor(send) { this.send = send; this.supported = {}; this.cur = {}; this.running = false; }

    async read(cmd) {
      return parseResponse(cmd, await this.send(cmd));
    }

    async detect() {
      for (const c of [...FAST, ...SLOW]) {
        const v = await this.read(c);
        this.supported[c] = v != null;
        if (v != null) this.cur[PIDS[c].key] = v;
      }
      return this.supported;
    }

    async run(onSample) {
      this.running = true;
      const fast = FAST.filter(c => this.supported[c]);
      const slow = SLOW.filter(c => this.supported[c]);
      let k = 0, errors = 0;
      while (this.running) {
        try {
          for (const c of fast) {
            if (!this.running) break;
            const v = await this.read(c);
            if (v != null) this.cur[PIDS[c].key] = v;
          }
          if (slow.length) {
            const c = slow[k++ % slow.length];
            const v = await this.read(c);
            if (v != null) this.cur[PIDS[c].key] = v;
          }
          errors = 0;
          onSample({ t: Date.now(), ...this.cur });
        } catch (e) {
          if (++errors >= 5) throw e;
        }
      }
    }
    stop() { this.running = false; }
  }

  // Consumo estimado em L/h. Usa MAF se existir; senão estima por MAP (speed-density).
  // cfg: { disp (L), ve (0-1), afr, dens (g/L) }
  function airGs(s, cfg) {
    if (s.maf != null) return s.maf;
    if (s.map != null && s.rpm != null) {
      const T = (s.iat ?? 30) + 273.15;
      const rho = s.map * 1000 / (287 * T);              // kg/m³
      return cfg.ve * cfg.disp * (s.rpm / 120) * rho;     // g/s
    }
    return null;
  }
  function fuelLph(s, cfg) {
    const air = airGs(s, cfg);
    if (air == null) return null;
    return air / cfg.afr / cfg.dens * 3600;
  }

  const api = { PIDS, FAST, SLOW, hexBytes, parseResponse, Poller, airGs, fuelLph };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OBD = api;
})(typeof window !== 'undefined' ? window : globalThis);
