import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { analyzeTrip, modelOf, normalizeTrip } from '../ai';
import type { TripSummary } from '../analysis';
import { AppError } from '../errors-core';
import { callLlm, extractJson, PROVIDERS, testConnection, type Provider } from '../llm';
import { setLang } from '../i18n';

setLang('pt'); // estes testes verificam textos em português

const summary = { fonte: 'carro', distancia_km: 12 } as unknown as TripSummary;
const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));

type Spy = { url?: string; init?: RequestInit };
const mock = (status: number, body: unknown, spy?: Spy) => {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (spy) { spy.url = url; spy.init = init; }
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
};
const OK = {
  nota_geral: 7, resumo: 'ok',
  consumo: { avaliacao: 'bom', explicacao: 'x', dicas: [] },
  conducao: { pe_pesado: 'leve', aceleracao: 'x', frenagem: 'x', evidencias: [] },
  combustivel: { suspeita_ruim: 'inconclusivo', confianca: 'baixa', evidencias: [], observacao: 'x' },
  saude_motor: { alertas: [] }, recomendacoes: [],
};
const text = JSON.stringify(OK);
const sent = (spy: Spy) => ({ h: spy.init!.headers as Record<string, string>, b: JSON.parse(spy.init!.body as string) });

test('Claude: JSON schema estrito, sem temperature/thinking, modelo configurável', async () => {
  const spy: Spy = {};
  mock(200, { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] }, spy);
  const a = await analyzeTrip(summary, { provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'sk-ant-x' });
  assert.equal(a.nota_geral, 7);
  const { h, b } = sent(spy);
  assert.equal(spy.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(h['x-api-key'], 'sk-ant-x');
  assert.equal(h['anthropic-version'], '2023-06-01');
  assert.equal(b.model, 'claude-opus-5-5');
  assert.equal(b.output_config.format.type, 'json_schema');
  assert.equal(b.output_config.format.schema.additionalProperties, false);
  assert.equal(b.temperature, undefined);
  assert.equal(b.thinking, undefined);
  assert.match(b.messages[0].content, /distancia_km/);
});

test('OpenAI: chat completions, Bearer, json_object e schema no prompt', async () => {
  const spy: Spy = {};
  mock(200, { choices: [{ message: { content: text }, finish_reason: 'stop' }] }, spy);
  const a = await analyzeTrip(summary, { provider: 'openai', model: 'gpt-4o', apiKey: 'sk-oa' });
  assert.equal(a.consumo.avaliacao, 'bom');
  const { h, b } = sent(spy);
  assert.equal(spy.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(h.authorization, 'Bearer sk-oa');
  assert.equal(b.response_format.type, 'json_object');
  assert.equal(b.messages[0].role, 'system');
  assert.match(b.messages[0].content, /JSON Schema/);
  assert.equal(b.temperature, undefined);
});

test('OpenRouter: endpoint próprio e mesma estrutura', async () => {
  const spy: Spy = {};
  mock(200, { choices: [{ message: { content: '```json\n' + text + '\n```' } }] }, spy);
  const a = await analyzeTrip(summary, { provider: 'openrouter', model: 'openrouter/auto', apiKey: 'sk-or' });
  assert.equal(a.nota_geral, 7); // tolera cerca de markdown
  assert.equal(spy.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(sent(spy).h.authorization, 'Bearer sk-or');
});

test('Gemini: chave no header (não na URL), responseMimeType json', async () => {
  const spy: Spy = {};
  mock(200, { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }, spy);
  const a = await analyzeTrip(summary, { provider: 'gemini', model: 'gemini-2.5-pro', apiKey: 'AIza-k' });
  assert.equal(a.nota_geral, 7);
  const { h, b } = sent(spy);
  assert.equal(spy.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent');
  assert.ok(!spy.url!.includes('AIza-k'));
  assert.equal(h['x-goog-api-key'], 'AIza-k');
  assert.equal(b.generationConfig.responseMimeType, 'application/json');
  assert.ok(b.systemInstruction.parts[0].text.includes('JSON Schema'));
});

test('erros de cada provedor viram mensagens em português', async () => {
  for (const p of PROVIDERS.map((x) => x.id) as Provider[]) {
    const cfg = { provider: p, model: 'm', apiKey: 'k' };
    mock(401, { error: 'x' });
    await assert.rejects(analyzeTrip(summary, cfg), (e: AppError) => e instanceof AppError && /chave/i.test(e.friendly) && /401/.test(e.technical));
    mock(404, '{}');
    await assert.rejects(analyzeTrip(summary, cfg), (e: AppError) => /modelo/i.test(e.friendly));
    mock(429, '{}');
    await assert.rejects(analyzeTrip(summary, cfg), (e: AppError) => /limite|cr[eé]ditos/i.test(e.friendly));
  }
  mock(200, { stop_reason: 'refusal', content: [] });
  await assert.rejects(analyzeTrip(summary, { provider: 'anthropic', model: 'm', apiKey: 'k' }), (e: AppError) => /recusou/i.test(e.friendly));
  mock(200, { choices: [{ message: { content: '{"nota' }, finish_reason: 'length' }] });
  await assert.rejects(analyzeTrip(summary, { provider: 'openai', model: 'm', apiKey: 'k' }), (e: AppError) => /incompleta/i.test(e.friendly));
  mock(200, { choices: [{ message: { content: 'não consigo' } }] });
  await assert.rejects(analyzeTrip(summary, { provider: 'openai', model: 'm', apiKey: 'k' }), (e: AppError) => /JSON/i.test(e.friendly));
  globalThis.fetch = (async () => { throw new TypeError('Network request failed'); }) as typeof fetch;
  await assert.rejects(analyzeTrip(summary, { provider: 'gemini', model: 'm', apiKey: 'k' }), (e: AppError) => /internet/i.test(e.friendly));
});

test('JSON incompleto do modelo é completado com valores seguros', () => {
  const a = normalizeTrip({ resumo: 'só isso', nota_geral: '8', consumo: { dicas: ['a', 5] } });
  assert.equal(a.nota_geral, 8);
  assert.deepEqual(a.consumo.dicas, ['a', '5']);
  assert.equal(a.combustivel.suspeita_ruim, 'inconclusivo');
  assert.deepEqual(a.recomendacoes, []);
  assert.equal(normalizeTrip(null).resumo, 'Sem resumo.');
  assert.equal(normalizeTrip({ nota_geral: 99 }).nota_geral, 10);
});

test('extractJson e testConnection', async () => {
  assert.deepEqual(extractJson('Claro! {"a":1} espero ter ajudado'), { a: 1 });
  assert.throws(() => extractJson('nada'));
  mock(200, { content: [{ type: 'text', text: '{"ok":true}' }] });
  await testConnection('anthropic', 'm', 'k');
  mock(401, '{}');
  await assert.rejects(testConnection('openai', 'm', 'bad'), /chave/i);
});

test('modelo: o escolhido ou o padrão do provedor', () => {
  assert.equal(modelOf('openai', {}), 'gpt-4o');
  assert.equal(modelOf('openai', { openai: '  gpt-5  ' }), 'gpt-5');
  assert.equal(modelOf('anthropic', { anthropic: '' }), 'claude-opus-5-5');
});
