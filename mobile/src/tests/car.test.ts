import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CarState } from '../car/bridge';
import { buildCarView } from '../car/view';
import { setLang } from '../i18n';

setLang('pt');

const base: CarState = { appReady: true, status: 'idle', sim: false, sample: { t: 0 }, alerts: [], dtcCount: null, lastDevice: null };

test('carro sem o app do celular aberto pede para abrir o app', () => {
  const v = buildCarView({ ...base, appReady: false });
  assert.equal(v.length, 1);
  assert.deepEqual(v[0].rows, [{ title: 'Desconectado', detail: 'Abra o DashMind no celular para conectar' }]);
});

test('desconectado com adaptador salvo oferece reconectar', () => {
  const v = buildCarView({ ...base, lastDevice: { id: '1', name: 'OBDII' }, reconnect: () => {} });
  assert.equal(v[0].rows[1].action, 'reconnect');
  assert.equal(v[0].rows[1].title, 'Reconectar a OBDII');
});

test('conectado mostra leituras, alertas e códigos', () => {
  const v = buildCarView({
    ...base,
    status: 'live',
    sample: { t: 1, speed: 62.4, rpm: 2100, temp: 91, volt: 14.12, gear: 0 },
    alerts: [{ id: 'mil', level: 'warn', text: 'Luz da injeção acesa' }],
    dtcCount: 2,
  });
  assert.deepEqual(v.map((s) => s.title), ['Status', 'Motor', 'Alertas']);
  const engine = Object.fromEntries(v[1].rows.map((r) => [r.title, r.detail]));
  assert.equal(engine['Velocidade'], '62 km/h');
  assert.equal(engine['Bateria'], '14.1 V');
  assert.equal(engine['Consumo'], '— L/h');
  assert.equal(engine['Marcha'], 'N');
  assert.deepEqual(v[2].rows.map((r) => r.title), ['Luz da injeção acesa', 'Códigos de falha: 2']);
});

test('conectado sem alertas', () => {
  const v = buildCarView({ ...base, status: 'live', dtcCount: 0 });
  assert.deepEqual(v[2].rows, [{ title: 'Nenhum alerta' }]);
});
