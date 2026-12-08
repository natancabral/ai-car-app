import { AppError } from './errors-core';
import { t } from './i18n';

export type Provider = 'anthropic' | 'openai' | 'gemini' | 'openrouter';

export interface ProviderInfo {
  id: Provider;
  label: string;
  /** modelo sugerido (editável: os nomes mudam com frequência) */
  defaultModel: string;
  keyHint: string;
  keyUrl: string;
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'anthropic', label: 'Claude', defaultModel: 'claude-opus-5-5', keyHint: 'sk-ant-…', keyUrl: 'console.anthropic.com' },
  { id: 'openai', label: 'OpenAI', defaultModel: 'gpt-4o', keyHint: 'sk-…', keyUrl: 'platform.openai.com/api-keys' },
  { id: 'gemini', label: 'Gemini', defaultModel: 'gemini-2.5-pro', keyHint: 'AIza…', keyUrl: 'aistudio.google.com/apikey' },
  { id: 'openrouter', label: 'OpenRouter', defaultModel: 'openrouter/auto', keyHint: 'sk-or-…', keyUrl: 'openrouter.ai/keys' },
];

export const providerInfo = (p: Provider) => PROVIDERS.find((x) => x.id === p)!;

export interface LlmRequest {
  provider: Provider;
  model: string;
  apiKey: string;
  system: string;
  user: string;
  /** JSON Schema do resultado. Claude o aplica à risca; nos demais ele vai no prompt e o JSON é validado depois. */
  schema: object;
}

function httpError(provider: Provider, status: number, body: string): AppError {
  const who = providerInfo(provider).label;
  const tech = `${who} · HTTP ${status}\n${body.slice(0, 800)}`;
  if (status === 401 || status === 403) return new AppError(t('llm.http401', { who }), tech);
  if (status === 404) return new AppError(t('llm.http404', { who }), tech);
  if (status === 429) return new AppError(t('llm.http429', { who }), tech);
  if (status === 402 || /credit|billing|quota/i.test(body)) return new AppError(t('llm.http402', { who }), tech);
  if (status >= 500 || status === 529) return new AppError(t('llm.http5xx', { who }), tech);
  return new AppError(t('llm.httpOther', { who }), tech);
}

/** Extrai o primeiro objeto JSON de um texto, tolerando ```json … ``` e texto antes/depois. */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(t);
  } catch {}
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('sem JSON na resposta');
}

const schemaPrompt = (schema: object) =>
  `\n\nResponda SOMENTE com um objeto JSON válido (sem texto antes ou depois, sem markdown) que siga exatamente este JSON Schema:\n${JSON.stringify(schema)}`;

interface Call {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  /** devolve o texto da resposta (ou null se vazia) e o motivo de parada */
  read: (data: any) => { text: string | null; stop?: string };
}

function build(r: LlmRequest): Call {
  switch (r.provider) {
    case 'anthropic':
      return {
        url: 'https://api.anthropic.com/v1/messages',
        headers: { 'x-api-key': r.apiKey, 'anthropic-version': '2023-06-01' },
        body: {
          model: r.model,
          max_tokens: 16000,
          system: r.system,
          output_config: { effort: 'medium', format: { type: 'json_schema', schema: r.schema } },
          messages: [{ role: 'user', content: r.user }],
        },
        read: (d) => ({ text: d.content?.find((b: any) => b.type === 'text')?.text ?? null, stop: d.stop_reason === 'refusal' ? 'refusal' : d.stop_reason === 'max_tokens' ? 'length' : undefined }),
      };
    case 'gemini':
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(r.model)}:generateContent`,
        headers: { 'x-goog-api-key': r.apiKey },
        body: {
          systemInstruction: { parts: [{ text: r.system + schemaPrompt(r.schema) }] },
          contents: [{ role: 'user', parts: [{ text: r.user }] }],
          generationConfig: { responseMimeType: 'application/json' },
        },
        read: (d) => {
          const c = d.candidates?.[0];
          const text = (c?.content?.parts ?? []).map((p: any) => p.text ?? '').join('') || null;
          return { text, stop: c?.finishReason === 'MAX_TOKENS' ? 'length' : c?.finishReason === 'SAFETY' ? 'refusal' : d.promptFeedback?.blockReason ? 'refusal' : undefined };
        },
      };
    case 'openai':
    case 'openrouter':
      return {
        url: r.provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions',
        headers: { authorization: `Bearer ${r.apiKey}`, ...(r.provider === 'openrouter' ? { 'x-title': 'DashMind' } : {}) },
        body: {
          model: r.model,
          messages: [
            { role: 'system', content: r.system + schemaPrompt(r.schema) },
            { role: 'user', content: r.user },
          ],
          response_format: { type: 'json_object' },
        },
        read: (d) => {
          const c = d.choices?.[0];
          return { text: c?.message?.content ?? null, stop: c?.finish_reason === 'length' ? 'length' : c?.finish_reason === 'content_filter' ? 'refusal' : undefined };
        },
      };
  }
}

/** Chama o provedor escolhido e devolve o JSON da resposta (sem validar o formato — quem chama normaliza). */
export async function callLlm(r: LlmRequest): Promise<unknown> {
  const who = providerInfo(r.provider).label;
  const call = build(r);
  let res: Response;
  try {
    res = await fetch(call.url, { method: 'POST', headers: { 'content-type': 'application/json', ...call.headers }, body: JSON.stringify(call.body) });
  } catch (e) {
    throw new AppError(t('llm.offline'), (e as Error).message);
  }
  const raw = await res.text();
  if (!res.ok) throw httpError(r.provider, res.status, raw);

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AppError(t('llm.badResponse', { who }), raw.slice(0, 500));
  }
  const { text, stop } = call.read(data);
  if (stop === 'refusal') throw new AppError(t('llm.refusal', { who }), raw.slice(0, 800));
  if (!text || stop === 'length') throw new AppError(t('llm.incomplete', { who }), `stop: ${stop ?? 'no text'}`);
  try {
    return extractJson(text);
  } catch (e) {
    throw new AppError(t('llm.notJson', { who }), `${(e as Error).message}\n${text.slice(0, 500)}`);
  }
}

/** Pedido mínimo para testar se a chave e o modelo funcionam. */
export async function testConnection(provider: Provider, model: string, apiKey: string): Promise<void> {
  await callLlm({
    provider,
    model,
    apiKey,
    system: 'Reply only with the requested JSON.',
    user: 'Reply {"ok": true}',
    schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false },
  });
}
