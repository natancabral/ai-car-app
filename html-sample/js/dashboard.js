(function () {
  const $ = id => document.getElementById(id);
  const num = (v, d = 0) => v == null || !Number.isFinite(v) ? '—' : v.toFixed(d).replace('.', ',');
  const logEl = $('log');
  const log = m => { logEl.textContent += m + '\n'; logEl.scrollTop = 1e9; };
  const setStatus = m => $('status').textContent = m;

  const cfg = () => ({ disp: +$('cDisp').value || 2, ve: +$('cVe').value || 0.75, afr: +$('cAfr').value || 13.8, dens: +$('cDens').value || 750 });

  // ---------- estado da viagem ----------
  const MAX = 20000;
  let samples, trip;
  function resetTrip() {
    samples = [];
    trip = { dist: 0, fuel: 0, maxAcc: null, maxBrk: null, maxSpd: 0, armed: false, t0: 0, r60: null, r100: null, last60: null, last100: null, best60: null, best100: null };
  }
  resetTrip();

  function onSample(raw) {
    const s = Object.assign({}, raw);
    const prev = samples[samples.length - 1];
    const cf = cfg();
    s.lph = OBD.fuelLph(s, cf);
    // aceleração: variação da velocidade numa janela de ~1 s (suaviza a resolução de 1 km/h)
    let ref = null;
    for (let i = samples.length - 1; i >= 0; i--) { if (s.t - samples[i].t >= 1000) { ref = samples[i]; break; } }
    s.acc = ref && s.speed != null && ref.speed != null ? (s.speed - ref.speed) / 3.6 / ((s.t - ref.t) / 1000) : null;
    s.l100 = s.lph != null && s.speed >= 5 ? s.lph / s.speed * 100 : null;
    if (prev) {
      const dt = Math.min(2, (s.t - prev.t) / 1000);
      if (s.speed != null) trip.dist += s.speed / 3.6 * dt / 1000;
      if (s.lph != null) trip.fuel += s.lph * dt / 3600;
    }
    if (s.acc != null) {
      if (trip.maxAcc == null || s.acc > trip.maxAcc) trip.maxAcc = s.acc;
      if (trip.maxBrk == null || s.acc < trip.maxBrk) trip.maxBrk = s.acc;
    }
    if (s.speed != null) {
      trip.maxSpd = Math.max(trip.maxSpd, s.speed);
      if (s.speed <= 2) { trip.armed = true; trip.t0 = s.t; trip.r60 = trip.r100 = null; }
      else if (trip.armed) {
        const el = (s.t - trip.t0) / 1000;
        if (s.speed >= 60 && trip.r60 == null) { trip.r60 = el; trip.last60 = el; trip.best60 = Math.min(trip.best60 ?? 1e9, el); }
        if (s.speed >= 100 && trip.r100 == null) { trip.r100 = el; trip.last100 = el; trip.best100 = Math.min(trip.best100 ?? 1e9, el); trip.armed = false; }
      }
    }
    samples.push(s);
    if (samples.length > MAX) samples.shift();
    schedule();
  }

  // ---------- gráficos ----------
  const L = Charts.LineChart, S = Charts.ScatterChart;
  const charts = {
    speed: new L($('chSpeed'), { label: 'Velocidade', unit: 'km/h', colorVar: '--series-1', min: 0 }),
    rpm:   new L($('chRpm'),   { label: 'Rotação', unit: 'rpm', colorVar: '--series-2', min: 0 }),
    acc:   new L($('chAcc'),   { label: 'Aceleração', unit: 'm/s²', colorVar: '--series-3', dec: 2, zero: true }),
    lph:   new L($('chLph'),   { label: 'Consumo instantâneo', unit: 'L/h', colorVar: '--series-4', dec: 1, min: 0 }),
    l100:  new L($('chL100'),  { label: 'Consumo por distância', unit: 'L/100km', colorVar: '--series-5', dec: 1, min: 0, max: 30 }),
    tps:   new L($('chTps'),   { label: 'Acelerador', unit: '%', colorVar: '--series-7', min: 0, max: 100 }),
    temp:  new L($('chTemp'),  { label: 'Temperatura', unit: '°C', colorVar: '--series-8', min: 40 }),
    gear:  new S($('chGear'),  { label: 'Velocidade por rotação', colorVar: '--series-1' }),
  };

  let queued = false;
  function schedule() { if (!queued) { queued = true; requestAnimationFrame(render); } }

  function render() {
    queued = false;
    const last = samples[samples.length - 1];
    const winMs = +$('win').value * 1000;
    const t1 = last ? last.t : Date.now(), t0 = t1 - winMs;
    const view = samples.filter(s => s.t >= t0);
    const series = k => view.map(s => [s.t, s[k] ?? null]);
    for (const k of ['speed', 'rpm', 'acc', 'lph', 'l100', 'tps', 'temp']) charts[k].setData(series(k), t0, t1);
    charts.gear.setData(samples.filter(s => s.speed > 3 && s.rpm).slice(-2500).map(s => [s.speed, s.rpm]));

    if (last) {
      $('kSpeed').textContent = num(last.speed);
      $('kRpm').textContent = num(last.rpm);
      $('kAcc').textContent = num(last.acc, 2);
      if (last.l100 != null) { $('kInst').innerHTML = num(last.l100, 1) + ' <small>L/100 km</small>'; $('kInstL').textContent = 'Consumo instantâneo'; }
      else { $('kInst').innerHTML = num(last.lph, 1) + ' <small>L/h</small>'; $('kInstL').textContent = 'Consumo instantâneo (parado)'; }
      $('kTemp').textContent = num(last.temp);
    }
    $('kAvg').textContent = trip.dist > 0.05 ? num(trip.fuel / trip.dist * 100, 1) : '—';
    $('kDist').textContent = num(trip.dist, 2);
    $('kFuel').textContent = num(trip.fuel, 3);
    $('t60').textContent = num(trip.last60, 1); $('b60').textContent = num(trip.best60, 1);
    $('t100').textContent = num(trip.last100, 1); $('b100').textContent = num(trip.best100, 1);
    $('maxAcc').textContent = num(trip.maxAcc, 2); $('maxBrk').textContent = num(trip.maxBrk, 2);
    $('maxSpd').textContent = num(trip.maxSpd);
    $('rows').innerHTML = samples.slice(-12).reverse().map(s =>
      `<tr><td>${new Date(s.t).toLocaleTimeString('pt-BR')}</td><td>${num(s.speed)}</td><td>${num(s.rpm)}</td><td>${num(s.acc, 2)}</td><td>${num(s.lph, 1)}</td><td>${num(s.l100, 1)}</td><td>${num(s.tps)}</td><td>${num(s.temp)}</td></tr>`).join('');
  }

  // ---------- fontes de dados ----------
  let active = null; // { stop() }

  async function startSource(kind) {
    if (kind === 'sim') {
      const sim = Sim.createSim(onSample);
      sim.start();
      setStatus('Simulando um percurso (dados fictícios).');
      return { stop: () => sim.stop() };
    }
    if (kind === 'ble') {
      const ble = new BleElm(log);
      setStatus('Procurando adaptador…');
      const proto = await ble.connect(() => stopSource('Adaptador desconectado.'));
      setStatus('Detectando sensores do carro…');
      const poller = new OBD.Poller(c => ble.send(c, 4000));
      const sup = await poller.detect();
      const names = Object.entries(sup).filter(([, v]) => v).map(([c]) => OBD.PIDS[c].key);
      if (!names.length) throw new Error('Nenhum sensor respondeu. Chave em ON?');
      setStatus('Conectado (' + proto + '). Sensores: ' + names.join(', ') + (sup['0110'] ? '' : ' · sem MAF: consumo estimado por MAP'));
      poller.run(onSample).catch(e => stopSource('Erro: ' + e.message));
      return { stop: () => { poller.stop(); ble.disconnect(); } };
    }
    if (kind === 'server') {
      const base = ($('serverUrl').value || 'http://localhost:3000').replace(/\/$/, '');
      const es = new EventSource(base + '/stream');
      es.onopen = () => setStatus('Conectado ao servidor ' + base);
      es.onmessage = e => onSample(JSON.parse(e.data));
      es.onerror = () => setStatus('Servidor indisponível em ' + base + ' (tentando reconectar…)');
      return { stop: () => es.close() };
    }
  }

  function stopSource(msg) {
    if (active) { try { active.stop(); } catch {} active = null; }
    $('btnStart').textContent = 'Iniciar';
    $('btnStart').disabled = false;
    if (msg) setStatus(msg);
  }

  $('btnStart').onclick = async () => {
    if (active) return stopSource('Parado.');
    $('btnStart').disabled = true;
    try {
      active = await startSource($('source').value);
      $('btnStart').textContent = 'Parar';
    } catch (e) { setStatus('Erro: ' + e.message); log('ERRO: ' + e.message); }
    $('btnStart').disabled = false;
  };

  $('source').onchange = () => { $('serverUrl').hidden = $('source').value !== 'server'; };
  $('serverUrl').value = location.protocol.startsWith('http') ? location.origin : 'http://localhost:3000';
  $('btnReset').onclick = () => { resetTrip(); render(); };
  $('win').onchange = render;

  $('btnCsv').onclick = () => {
    const cols = ['t', 'speed', 'rpm', 'acc', 'tps', 'temp', 'maf', 'map', 'iat', 'lph', 'l100'];
    const csv = [cols.join(',')].concat(samples.map(s => cols.map(c => s[c] == null ? '' : s[c]).join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'viagem-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.csv';
    a.click();
  };

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => Object.values(charts).forEach(c => c.draw()));
  render();
})();
