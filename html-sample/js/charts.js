// Gráficos em canvas, sem dependências (funciona offline, dentro do carro).
(function (root) {
  const css = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();

  function niceScale(min, max, n = 4) {
    if (min === max) { max = min + 1; }
    const span = max - min, raw = span / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
    return { lo, hi, ticks };
  }

  class Base {
    constructor(host, opts) {
      this.host = host; this.o = Object.assign({ dec: 0, unit: '', colorVar: '--series-1' }, opts);
      this.canvas = document.createElement('canvas');
      this.canvas.setAttribute('role', 'img');
      this.canvas.setAttribute('aria-label', this.o.label || '');
      this.tip = document.createElement('div'); this.tip.className = 'tip'; this.tip.hidden = true;
      host.append(this.canvas, this.tip);
      this.hover = null;
      new ResizeObserver(() => this.draw()).observe(host);
      this.canvas.addEventListener('mousemove', e => this.onMove(e));
      this.canvas.addEventListener('touchmove', e => this.onMove(e.touches[0]), { passive: true });
      this.canvas.addEventListener('mouseleave', () => { this.hover = null; this.draw(); });
      this.canvas.addEventListener('touchend', () => { this.hover = null; this.draw(); });
    }
    setup() {
      const dpr = window.devicePixelRatio || 1;
      const w = this.host.clientWidth, h = this.host.clientHeight;
      this.canvas.width = w * dpr; this.canvas.height = h * dpr;
      this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
      const ctx = this.canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.W = w; this.H = h; this.pad = { l: 46, r: 12, t: 10, b: 22 };
      this.c = {
        color: css(this.host, this.o.colorVar), grid: css(this.host, '--grid'), axis: css(this.host, '--axis'),
        muted: css(this.host, '--muted'), ink: css(this.host, '--ink'), surface: css(this.host, '--surface'),
      };
      return ctx;
    }
    fmt(v) { return v == null ? '—' : v.toFixed(this.o.dec).replace('.', ',') + (this.o.unit ? ' ' + this.o.unit : ''); }
    showTip(x, y, html) {
      this.tip.hidden = false; this.tip.innerHTML = html;
      const tw = this.tip.offsetWidth;
      this.tip.style.left = Math.min(this.W - tw - 4, Math.max(4, x + 10)) + 'px';
      this.tip.style.top = Math.max(2, y - 34) + 'px';
    }
    yAxis(ctx, sc) {
      const { l, r, t, b } = this.pad, ph = this.H - t - b;
      ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      this.yOf = v => t + ph - (v - sc.lo) / (sc.hi - sc.lo) * ph;
      for (const v of sc.ticks) {
        const y = Math.round(this.yOf(v)) + 0.5;
        ctx.strokeStyle = (this.o.zero && v === 0) ? this.c.axis : this.c.grid; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(l, y); ctx.lineTo(this.W - r, y); ctx.stroke();
        ctx.fillStyle = this.c.muted; ctx.fillText(String(v).replace('.', ','), l - 6, y);
      }
    }
  }

  // Série temporal. pts: [[t_ms, valor|null], ...]; janela [t0, t1] em ms.
  class LineChart extends Base {
    setData(pts, t0, t1) { this.pts = pts; this.t0 = t0; this.t1 = t1; this.draw(); }
    onMove(e) {
      if (!this.pts || !this.pts.length) return;
      const rect = this.canvas.getBoundingClientRect(), x = e.clientX - rect.left;
      const { l, r } = this.pad, pw = this.W - l - r;
      const t = this.t0 + (x - l) / pw * (this.t1 - this.t0);
      let best = null, bd = 1e12;
      for (const p of this.pts) { if (p[1] == null) continue; const d = Math.abs(p[0] - t); if (d < bd) { bd = d; best = p; } }
      this.hover = best; this.draw();
    }
    draw() {
      if (!this.host.clientWidth) return;
      const ctx = this.setup(), { l, r, t, b } = this.pad, pw = this.W - l - r, ph = this.H - t - b;
      ctx.clearRect(0, 0, this.W, this.H);
      const vals = (this.pts || []).filter(p => p[1] != null).map(p => p[1]);
      let lo = this.o.min ?? (vals.length ? Math.min(...vals) : 0), hi = this.o.max ?? (vals.length ? Math.max(...vals) : 1);
      if (this.o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      if (this.o.min == null && this.o.min !== 0 && !this.o.zero) lo = Math.min(lo, vals.length ? lo : 0);
      const sc = niceScale(lo, hi);
      this.yAxis(ctx, sc);
      const xOf = tt => l + (tt - this.t0) / (this.t1 - this.t0) * pw;
      // eixo x: -janela … agora
      const win = Math.round((this.t1 - this.t0) / 1000);
      ctx.fillStyle = this.c.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left'; ctx.fillText('-' + win + ' s', l, this.H - 6);
      ctx.textAlign = 'center'; ctx.fillText('-' + Math.round(win / 2) + ' s', l + pw / 2, this.H - 6);
      ctx.textAlign = 'right'; ctx.fillText('agora', this.W - r, this.H - 6);
      // linha
      ctx.strokeStyle = this.c.color; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.save(); ctx.beginPath(); ctx.rect(l, t - 2, pw, ph + 4); ctx.clip();
      ctx.beginPath(); let pen = false;
      for (const p of this.pts || []) {
        if (p[1] == null) { pen = false; continue; }
        const x = xOf(p[0]), y = this.yOf(Math.min(sc.hi, Math.max(sc.lo, p[1])));
        if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
      }
      ctx.stroke(); ctx.restore();
      if (!vals.length) { ctx.fillStyle = this.c.muted; ctx.textAlign = 'center'; ctx.fillText('sem dados', l + pw / 2, t + ph / 2); }
      // hover
      if (this.hover) {
        const x = xOf(this.hover[0]), y = this.yOf(Math.min(sc.hi, Math.max(sc.lo, this.hover[1])));
        ctx.strokeStyle = this.c.axis; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, t); ctx.lineTo(Math.round(x) + 0.5, t + ph); ctx.stroke();
        ctx.fillStyle = this.c.color; ctx.strokeStyle = this.c.surface; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); ctx.stroke();
        this.showTip(x, y, `<b>${this.fmt(this.hover[1])}</b> <span>${((this.hover[0] - this.t1) / 1000).toFixed(1).replace('.', ',')} s</span>`);
      } else this.tip.hidden = true;
    }
  }

  // Dispersão x/y (ex.: velocidade × RPM mostra as marchas como faixas).
  class ScatterChart extends Base {
    setData(pts) { this.pts = pts; this.draw(); }
    onMove(e) {
      if (!this.pts || !this.pts.length) return;
      const rect = this.canvas.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top;
      let best = null, bd = 18 * 18;
      for (const p of this.pts) { const dx = this.xOf(p[0]) - mx, dy = this.yOf(p[1]) - my, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = p; } }
      this.hover = best; this.draw();
    }
    draw() {
      if (!this.host.clientWidth) return;
      const ctx = this.setup(), { l, r, t, b } = this.pad, pw = this.W - l - r;
      ctx.clearRect(0, 0, this.W, this.H);
      const xs = (this.pts || []).map(p => p[0]), ys = (this.pts || []).map(p => p[1]);
      const sx = niceScale(0, Math.max(60, ...xs, 1), 4), sy = niceScale(0, Math.max(3000, ...ys, 1), 4);
      this.yAxis(ctx, sy);
      this.xOf = v => l + (v - sx.lo) / (sx.hi - sx.lo) * pw;
      ctx.fillStyle = this.c.muted; ctx.textBaseline = 'alphabetic';
      sx.ticks.forEach((v, i) => { ctx.textAlign = i === 0 ? 'left' : i === sx.ticks.length - 1 ? 'right' : 'center'; ctx.fillText(v + (i === sx.ticks.length - 1 ? ' km/h' : ''), this.xOf(v), this.H - 6); });
      ctx.fillStyle = this.c.color; ctx.globalAlpha = 0.45;
      for (const p of this.pts || []) { ctx.beginPath(); ctx.arc(this.xOf(p[0]), this.yOf(p[1]), 3, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      if (this.hover) {
        const x = this.xOf(this.hover[0]), y = this.yOf(this.hover[1]);
        ctx.fillStyle = this.c.color; ctx.strokeStyle = this.c.surface; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.stroke();
        const ratio = this.hover[0] > 5 ? ' · ' + (this.hover[1] / this.hover[0]).toFixed(0) + ' rpm por km/h' : '';
        this.showTip(x, y, `<b>${this.hover[0]} km/h</b> <span>${this.hover[1]} rpm${ratio}</span>`);
      } else this.tip.hidden = true;
    }
  }

  root.Charts = { LineChart, ScatterChart };
})(window);
