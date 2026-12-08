import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeDTC, readDtcs } from '../obd/dtc';
import { describeDtc } from '../obd/dtc-descriptions';
import { airGs, fuelLph, kmPerL, DEFAULT_FUEL } from '../obd/fuel';
import { estimateGear } from '../obd/gear';
import { parseFreeze, parseVin } from '../obd/info';
import { parsePid } from '../obd/pids';
import { parseReadiness } from '../obd/readiness';
import type { Transport } from '../obd/types';
import { setLang } from '../i18n';

setLang('pt'); // estes testes verificam textos em português

const tx = (map: Record<string, string>): Transport => ({ send: async (c) => map[c] ?? 'NO DATA', disconnect: () => {} });

test('parsePid decodifica os PIDs principais', () => {
  assert.equal(parsePid('010C', '41 0C 1A F8'), (0x1a * 256 + 0xf8) / 4);
  assert.equal(parsePid('010D', '41 0D 3C'), 60);
  assert.equal(parsePid('0105', '41 05 7B'), 83);
  assert.equal(Math.round(parsePid('0111', '41 11 FF')!), 100);
  assert.equal(parsePid('0106', '41 06 80'), 0);
  assert.ok(parsePid('0107', '41 07 8C')! > 8 && parsePid('0107', '41 07 8C')! < 10);
  assert.equal(parsePid('0101', '41 01 82 07 65 21'), 1);
  assert.equal(parsePid('0101', '41 01 02 07 65 21'), 0);
});

test('parsePid ignora erros e lixo', () => {
  assert.equal(parsePid('010C', 'NO DATA'), null);
  assert.equal(parsePid('010C', 'SEARCHING...\n41 0C 0B B8'), 750);
  assert.equal(parsePid('010C', '41 0D 3C'), null); // PID diferente
});

test('parsePid lê a tensão (ATRV)', () => {
  assert.equal(parsePid('ATRV', '12.6V'), 12.6);
  assert.equal(parsePid('ATRV', '14.1 V'), 14.1);
  assert.equal(parsePid('ATRV', '?'), null);
});

test('decodeDTC e readDtcs (CAN e ISO 9141-2)', async () => {
  assert.equal(decodeDTC(0x01, 0x33), 'P0133');
  assert.equal(decodeDTC(0xc1, 0x00), 'U0100');
  const iso = tx({ '03': '43 01 33 03 02 00 00', '07': 'NO DATA' });
  assert.deepEqual((await readDtcs(iso, false)).map((x) => x.code), ['P0133', 'P0302']);
  const can = await readDtcs(tx({ '03': '43 02 01 33 03 02 00', '07': '47 01 04 20' }), true);
  assert.deepEqual(can.map((x) => `${x.code}/${x.kind}`), ['P0133/Confirmado', 'P0302/Confirmado', 'P0420/Pendente']);
});

test('descrições de códigos', () => {
  assert.match(describeDtc('P0133').desc, /Sonda lambda banco 1, sensor 1.*resposta lenta/);
  assert.match(describeDtc('P0302').desc, /cilindro 2/);
  assert.equal(describeDtc('P0420').severity, 'media');
  assert.match(describeDtc('P1500').desc, /fabricante/);
  assert.match(describeDtc('P0999').desc, /sem descrição/);
});

test('consumo: MAF e MAP', () => {
  // 10 g/s de ar, AFR 13,8, 750 g/L → ~3,48 L/h
  const maf = fuelLph({ maf: 10 }, DEFAULT_FUEL)!;
  assert.ok(Math.abs(maf - 3.478) < 0.01, String(maf));
  // marcha lenta 800 rpm, MAP 35 kPa, 30 °C: consumo plausível (0,5–1,5 L/h)
  const idle = fuelLph({ map: 35, rpm: 800, iat: 30 }, DEFAULT_FUEL)!;
  assert.ok(idle > 0.4 && idle < 1.6, String(idle));
  assert.equal(airGs({}, DEFAULT_FUEL), null);
  assert.equal(kmPerL(0, 1), null);
  assert.equal(kmPerL(60, 6), 10);
});

test('marcha estimada', () => {
  assert.equal(estimateGear(0, 800), 0);
  assert.equal(estimateGear(20, 20 * 118), 1);
  assert.equal(estimateGear(100, 2600), 5);
  assert.equal(estimateGear(50, 50 * 90), null); // entre marchas / embreagem
});

test('prontidão (monitores)', () => {
  const r = parseReadiness('41 01 82 07 65 21')!;
  assert.equal(r.mil, true);
  assert.equal(r.dtcCount, 2);
  assert.equal(r.ready, false);
  assert.deepEqual(r.monitors.filter((m) => !m.complete).map((m) => m.name), ['catalyst', 'o2']);
  const ok = parseReadiness('41 01 00 07 65 00')!;
  assert.equal(ok.ready, true);
  assert.equal(parseReadiness('NO DATA'), null);
});

test('VIN em ISO 9141-2 e CAN', () => {
  const iso = '49 02 01 00 00 00 4A\n49 02 02 53 33 54 44\n49 02 03 36 32 56 34\n49 02 04 59 34 31 32\n49 02 05 33 34 35 36';
  assert.equal(parseVin(iso), 'JS3TD62V4Y4123456');
  const can = '014\n0: 49 02 01 4A 53 33\n1: 54 44 36 32 56 34 59\n2: 34 31 32 33 34 35 36';
  assert.equal(parseVin(can), 'JS3TD62V4Y4123456');
  assert.equal(parseVin('NO DATA'), null);
});

test('freeze frame', () => {
  assert.deepEqual(parseFreeze(0x0c, '42 0C 00 24 A0'), [0x24, 0xa0]);
  assert.equal(parseFreeze(0x0c, 'NO DATA'), null);
});

test('respostas sem espaços (ATS0) também são lidas', async () => {
  assert.equal(parsePid('010C', '410C1AF8'), (0x1a * 256 + 0xf8) / 4);
  assert.equal(parsePid('010D', '410D3C'), 60);
  const d = await readDtcs(tx({ '03': '430133030200', '07': 'NO DATA' }), false);
  assert.deepEqual(d.map((x) => x.code), ['P0133', 'P0302']);
});
