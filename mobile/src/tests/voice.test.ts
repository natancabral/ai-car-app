import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { askAssistant, buildContext } from '../assistant';
import { detectSendCommand, joinText } from '../voiceCommand';
import { setLang } from '../i18n';

setLang('pt'); // estes testes verificam textos em português

test('"enviar agora" é detectado e removido, com qualquer pontuação ou caixa', () => {
  assert.deepEqual(detectSendCommand('Qual o consumo agora? Enviar agora.'), { found: true, text: 'Qual o consumo agora?' });
  assert.deepEqual(detectSendCommand('como está a temperatura enviar agora'), { found: true, text: 'como está a temperatura' });
  assert.deepEqual(detectSendCommand('ENVIAR, AGORA!'), { found: true, text: '' });
  assert.deepEqual(detectSendCommand('enviar agora quanto rodei hoje'), { found: true, text: 'quanto rodei hoje' });
  assert.equal(detectSendCommand('quero enviar a mensagem depois').found, false);
  assert.equal(detectSendCommand('o carro está agora a 80').found, false);
});

test('joinText junta trechos sem espaços sobrando', () => {
  assert.equal(joinText('olá ', ' mundo'), 'olá mundo');
  assert.equal(joinText('', 'só isso'), 'só isso');
});

test('contexto: sem conexão, simulador e carro', () => {
  const trip = { distanceKm: 12.34, fuelL: 1.5, maxSpeed: 90, movingMs: 600_000 };
  assert.deepEqual(buildContext({ connected: false, sim: false, sample: { t: 0 }, trip, dtcs: null }), { situacao: 'sem_conexao' });
  const c = buildContext({ connected: true, sim: false, sample: { t: 1, speed: 60, rpm: 2500.4, lph: 6, temp: 90, volt: 14.04, gear: 3, mil: 1 }, trip, dtcs: [{ code: 'P0133', kind: 'Confirmado' }] });
  assert.equal(c.situacao, 'carro_conectado');
  assert.equal(c.ao_vivo!.consumo_instantaneo_km_l, 10);
  assert.equal(c.ao_vivo!.rpm, 2500);
  assert.equal(c.ao_vivo!.luz_da_injecao_acesa, true);
  assert.equal(c.viagem_atual!.km_por_l, 8.2);
  assert.match(c.falhas_lidas![0].significado, /Sonda lambda/);
});

const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));

test('assistente: envia pergunta + contexto + conversa e devolve só o texto', async () => {
  let body: any;
  globalThis.fetch = (async (_u: string, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"resposta":"A temperatura está em 90 graus."}' } }] }), { status: 200 });
  }) as typeof fetch;
  const ctx = buildContext({ connected: true, sim: false, sample: { t: 1, temp: 90 }, trip: { distanceKm: 1, fuelL: 0.1, maxSpeed: 50, movingMs: 60_000 }, dtcs: null });
  const a = await askAssistant('Como está a temperatura?', ctx, [{ q: 'oi', a: 'olá' }], { provider: 'openai', model: 'gpt-4o', apiKey: 'k' });
  assert.equal(a, 'A temperatura está em 90 graus.');
  const user = body.messages[1].content as string;
  assert.match(user, /Pergunta do motorista: Como está a temperatura\?/);
  assert.match(user, /temperatura_motor_c":90/);
  assert.match(user, /Motorista: oi\nAssistente: olá/);
  assert.match(body.messages[0].content, /voz alta/);
  assert.match(body.messages[0].content, /QUALQUER assunto/); // não se limita ao carro
  assert.doesNotMatch(body.messages[0].content, /não for sobre o carro/);
});

test('assistente: resposta vazia vira erro', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"resposta":""}' } }] }), { status: 200 })) as typeof fetch;
  await assert.rejects(askAssistant('oi', { situacao: 'sem_conexao' }, [], { provider: 'openai', model: 'm', apiKey: 'k' }), /vazio/);
});
