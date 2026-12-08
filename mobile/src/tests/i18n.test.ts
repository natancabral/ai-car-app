import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeDtc } from '../obd/dtc-descriptions';
import { LANGS, getLang, setLang, t, type Key, type Lang } from '../i18n';
import { en } from '../i18n/en';
import { es } from '../i18n/es';
import { fr } from '../i18n/fr';
import { pt } from '../i18n/pt';
import { detectSendCommand, SEND_PHRASE } from '../voiceCommand';
import { userError } from '../errors-core';

const DICTS: Record<Lang, Record<string, string>> = { en, pt, es, fr };
const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('inglês é o idioma padrão', () => {
  assert.equal(getLang(), 'en');
  assert.equal(LANGS[0].id, 'en');
  assert.equal(t('dash.disconnect'), 'Disconnect');
});

test('os 4 idiomas têm as mesmas chaves, sem textos vazios', () => {
  const keys = Object.keys(en).sort();
  assert.ok(keys.length > 300, `só ${keys.length} chaves`);
  for (const [lang, d] of Object.entries(DICTS)) {
    assert.deepEqual(Object.keys(d).sort(), keys, `chaves de ${lang}`);
    for (const k of keys) assert.ok(d[k].trim().length > 0, `${lang}.${k} vazio`);
  }
});

test('os {parâmetros} são os mesmos em todos os idiomas', () => {
  for (const k of Object.keys(en)) {
    const base = params(en[k as Key]);
    for (const lang of ['pt', 'es', 'fr'] as const) assert.equal(params(DICTS[lang][k]), base, `${lang}.${k}`);
  }
});

test('traduções realmente diferem do inglês (não é cópia)', () => {
  // textos longos de interface precisam estar traduzidos nos 3 idiomas
  const long = Object.keys(en).filter((k) => en[k as Key].length > 40);
  for (const lang of ['pt', 'es', 'fr'] as const) {
    const same = long.filter((k) => DICTS[lang][k] === en[k as Key]);
    assert.deepEqual(same, [], `${lang} sem tradução: ${same.join(', ')}`);
  }
});

test('t() troca parâmetros e muda com o idioma', () => {
  setLang('pt');
  assert.equal(t('connect.connecting', { name: 'Vgate' }), 'Conectando a Vgate…');
  setLang('es');
  assert.equal(t('connect.connecting', { name: 'Vgate' }), 'Conectando con Vgate…');
  setLang('fr');
  assert.equal(t('connect.connecting', { name: 'Vgate' }), 'Connexion à Vgate…');
  setLang('en');
  assert.equal(t('connect.connecting', { name: 'Vgate' }), 'Connecting to Vgate…');
  assert.equal(t('perf.best', {}), 'best {v} s'); // parâmetro ausente fica visível, não some
  setLang('xx' as Lang); // idioma inválido volta ao padrão
  assert.equal(getLang(), 'en');
});

test('comando "enviar agora" em cada idioma', () => {
  assert.deepEqual(detectSendCommand('what is the temperature, send now.', 'en'), { found: true, text: 'what is the temperature,' });
  assert.deepEqual(detectSendCommand('qual a temperatura? Enviar agora', 'pt'), { found: true, text: 'qual a temperatura?' });
  assert.deepEqual(detectSendCommand('¿cómo está el motor? enviar ahora', 'es'), { found: true, text: '¿cómo está el motor?' });
  assert.deepEqual(detectSendCommand('quelle est la température envoyer maintenant', 'fr'), { found: true, text: 'quelle est la température' });
  // a frase de um idioma não dispara em outro
  assert.equal(detectSendCommand('enviar agora', 'en').found, false);
  assert.equal(detectSendCommand('send now', 'pt').found, false);
  for (const l of LANGS) assert.equal(detectSendCommand(SEND_PHRASE[l.id], l.id).found, true, l.id);
});

test('códigos de falha traduzidos, inclusive os gerados por padrão', () => {
  setLang('en');
  assert.equal(describeDtc('P0133').desc, 'O2 sensor bank 1, sensor 1 (upstream of the catalyst): slow response');
  assert.equal(describeDtc('P0302').desc, 'Cylinder 2 misfire');
  assert.equal(describeDtc('P0420').desc, 'Catalyst efficiency below threshold (bank 1)');
  assert.match(describeDtc('P1500').desc, /Manufacturer-specific/);
  assert.match(describeDtc('P0999').desc, /no description in the app/);
  setLang('es');
  assert.equal(describeDtc('P0133').desc, 'Sonda lambda banco 1, sensor 1 (antes del catalizador): respuesta lenta');
  assert.equal(describeDtc('P0171').desc, 'Mezcla pobre (banco 1)');
  assert.match(describeDtc('U0100').desc, /Pérdida de comunicación/);
  setLang('fr');
  assert.equal(describeDtc('P0302').desc, 'Ratés d’allumage au cylindre 2');
  assert.match(describeDtc('P0133').desc, /Sonde lambda banc 1, capteur 1 \(avant le catalyseur\)/);
  assert.match(describeDtc('P0420').hint ?? '', /sonde arrière/);
  setLang('pt');
  assert.match(describeDtc('P0133').desc, /Sonda lambda banco 1, sensor 1/);
  // gravidade não muda com o idioma
  assert.equal(describeDtc('P0300').severity, 'alta');
  setLang('en');
});

test('todo código descrito em português tem tradução em en/es/fr', () => {
  for (const lang of ['en', 'es', 'fr'] as const) {
    setLang(lang);
    for (const code of ['P0100', 'P0128', 'P0230', 'P0341', 'P0456', 'P0507', 'P0563', 'P0755', 'U0155', 'P0136', 'P0167', 'P0312', 'P0212', 'P0362']) {
      setLang('pt');
      const pt = describeDtc(code).desc;
      setLang(lang);
      assert.notEqual(describeDtc(code).desc, pt, `${lang} ${code}`);
    }
  }
  setLang('en');
});

test('userError mantém a mensagem já traduzida', () => {
  const e = userError('Mensagem pronta');
  assert.equal(e.friendly, 'Mensagem pronta');
  assert.equal(e.technical, 'Mensagem pronta');
});
