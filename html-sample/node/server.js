#!/usr/bin/env node
// Servidor sem dependências: lê o ELM327 (Wi-Fi/TCP) ou simula, e transmite as amostras
// ao painel via Server-Sent Events. Também serve o painel e grava um CSV por sessão.
//
//   node server.js --sim                        # sem carro
//   node server.js --host 192.168.0.10 --port 35000   # adaptador Wi-Fi
//   opções: --http 3000  --no-log
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const OBD = require('../js/pids.js');
const { createSim } = require('../js/sim.js');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const flag = n => args.includes('--' + n);
const HTTP_PORT = +opt('http', 3000);
const ROOT = path.join(__dirname, '..');

const clients = new Set();
let csv = null, status = 'iniciando';
const COLS = ['t', 'speed', 'rpm', 'tps', 'temp', 'maf', 'map', 'iat', 'load'];

function emit(s) {
  const line = 'data: ' + JSON.stringify(s) + '\n\n';
  for (const c of clients) c.write(line);
  if (csv) csv.write(COLS.map(k => s[k] ?? '').join(',') + '\n');
}

function openCsv() {
  if (flag('no-log')) return;
  const dir = path.join(__dirname, 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'viagem-' + new Date().toISOString().replace(/[:.]/g, '-') + '.csv');
  csv = fs.createWriteStream(f);
  csv.write(COLS.join(',') + '\n');
  console.log('Gravando em', f);
}

// ---- cliente ELM327 por TCP ----
class ElmTcp {
  constructor(host, port) { this.host = host; this.port = port; this.buf = ''; this.waiter = null; this.q = Promise.resolve(); }
  connect() {
    return new Promise((resolve, reject) => {
      this.sock = net.connect(this.port, this.host, resolve);
      this.sock.on('error', reject);
      this.sock.on('data', d => {
        this.buf += d.toString('latin1');
        if (this.buf.includes('>') && this.waiter) { const w = this.waiter; this.waiter = null; w(this.buf.replace('>', '')); this.buf = ''; }
      });
    });
  }
  send(cmd, timeout = 6000) {
    const run = () => new Promise((resolve, reject) => {
      this.buf = '';
      const timer = setTimeout(() => { this.waiter = null; reject(new Error('Timeout em ' + cmd)); }, timeout);
      this.waiter = txt => {
        clearTimeout(timer);
        resolve(txt.replace(/\r/g, '\n').split('\n').map(s => s.trim()).filter(Boolean).filter(s => s.toUpperCase() !== cmd.toUpperCase()).join('\n'));
      };
      this.sock.write(cmd + '\r');
    });
    this.q = this.q.then(run, run);
    return this.q;
  }
}

async function startElm() {
  const host = opt('host', '192.168.0.10'), port = +opt('port', 35000);
  const elm = new ElmTcp(host, port);
  status = `conectando a ${host}:${port}`; console.log(status);
  await elm.connect();
  await elm.send('ATZ', 4000);
  for (const c of ['ATE0', 'ATL0', 'ATH0', 'ATS1', 'ATSP0']) await elm.send(c);
  const r = await elm.send('0100', 15000);
  if (/UNABLE|ERROR|NO DATA|STOPPED/i.test(r)) throw new Error('Carro não respondeu (chave em ON?)');
  console.log('Protocolo:', await elm.send('ATDP'));
  const poller = new OBD.Poller(c => elm.send(c, 4000));
  const sup = await poller.detect();
  console.log('Sensores:', Object.entries(sup).filter(([, v]) => v).map(([c]) => OBD.PIDS[c].key).join(', '));
  status = 'ok';
  await poller.run(emit);
}

// ---- HTTP ----
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.csv': 'text/csv' };
http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*' });
    res.write(': ok\n\n');
    clients.add(res); req.on('close', () => clients.delete(res));
    return;
  }
  if (url === '/api/status') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ status, clients: clients.size })); }
  const file = path.normalize(path.join(ROOT, url === '/' ? 'index.html' : url));
  if (!file.startsWith(ROOT + path.sep) || file.startsWith(path.join(ROOT, 'node'))) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('não encontrado'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(HTTP_PORT, () => console.log(`Painel em http://localhost:${HTTP_PORT}  (escolha "Servidor Node" na fonte)`));

openCsv();
if (flag('sim')) { status = 'simulador'; createSim(emit).start(); console.log('Modo simulador'); }
else startElm().catch(e => { status = 'erro: ' + e.message; console.error(e.message); process.exit(1); });
