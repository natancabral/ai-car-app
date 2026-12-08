import type { TripSummary } from './analysis';
import { langInfo } from './i18n';
import { callLlm, providerInfo, type Provider } from './llm';

export interface AiConfig {
  provider: Provider;
  model: string;
  apiKey: string;
}

/** Nome do modelo efetivo: o escolhido pelo usuário ou o padrão do provedor. */
export const modelOf = (provider: Provider, models: Partial<Record<Provider, string>>) => models[provider]?.trim() || providerInfo(provider).defaultModel;

/** Acrescenta ao prompt a instrução do idioma da resposta (o prompt em si é só instrução; o idioma vem do app). */
export const withLang = (prompt: string) => `${prompt}\n\nIMPORTANT: write every text value of your answer in ${langInfo().aiName}. Keep the JSON keys and enum values exactly as specified.`;

export interface Analysis {
  resumo: string;
  nota_geral: number;
  consumo: { avaliacao: string; explicacao: string; dicas: string[] };
  conducao: { pe_pesado: string; aceleracao: string; frenagem: string; evidencias: string[] };
  combustivel: { suspeita_ruim: string; confianca: string; evidencias: string[]; observacao: string };
  saude_motor: { alertas: string[] };
  recomendacoes: string[];
}

// ---------- helpers de schema/normalização (valem para as duas análises) ----------
const str = { type: 'string' } as const;
const strs = { type: 'array', items: str } as const;
export const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const arr = (items: unknown) => ({ type: 'array', items });
export { str, strs };

export const s = (v: unknown, d = ''): string => (typeof v === 'string' ? v : v == null ? d : String(v));
export const a = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => s(x)) : []);
export const o = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
export const n = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) ? Number(v) : d);

const SCHEMA = obj({
  resumo: str,
  nota_geral: { type: 'integer', description: 'Nota de 0 a 10 para a condução econômica e suave' },
  consumo: obj({ avaliacao: { type: 'string', enum: ['otimo', 'bom', 'regular', 'alto', 'inconclusivo'] }, explicacao: str, dicas: strs }),
  conducao: obj({ pe_pesado: { type: 'string', enum: ['nenhum', 'leve', 'moderado', 'forte', 'inconclusivo'] }, aceleracao: str, frenagem: str, evidencias: strs }),
  combustivel: obj({
    suspeita_ruim: { type: 'string', enum: ['baixa', 'media', 'alta', 'inconclusivo'] },
    confianca: { type: 'string', enum: ['baixa', 'media', 'alta'] },
    evidencias: strs,
    observacao: str,
  }),
  saude_motor: obj({ alertas: strs }),
  recomendacoes: strs,
});

/** Preenche o que faltar: modelos sem JSON estrito às vezes omitem campos. */
export function normalizeTrip(raw: unknown): Analysis {
  const r = o(raw);
  const c = o(r.consumo);
  const d = o(r.conducao);
  const f = o(r.combustivel);
  return {
    resumo: s(r.resumo, 'Sem resumo.'),
    nota_geral: Math.max(0, Math.min(10, Math.round(n(r.nota_geral)))),
    consumo: { avaliacao: s(c.avaliacao, 'inconclusivo'), explicacao: s(c.explicacao), dicas: a(c.dicas) },
    conducao: { pe_pesado: s(d.pe_pesado, 'inconclusivo'), aceleracao: s(d.aceleracao), frenagem: s(d.frenagem), evidencias: a(d.evidencias) },
    combustivel: { suspeita_ruim: s(f.suspeita_ruim, 'inconclusivo'), confianca: s(f.confianca, 'baixa'), evidencias: a(f.evidencias), observacao: s(f.observacao) },
    saude_motor: { alertas: a(o(r.saude_motor).alertas) },
    recomendacoes: a(r.recomendacoes),
  };
}

export const CAR = 'carro de passeio a gasolina (OBD-II genérico, lido por adaptador ELM327)';

export const COMMON_RULES = `- Use somente os números recebidos. Cite valores concretos nas evidências (ex.: "tempo acima de 4000 rpm: 12%").
- O consumo é uma ESTIMATIVA (o carro pode não ter sensor MAF); trate como indicativo e diga isso quando relevante. Referência aproximada para um carro de passeio a gasolina de porte médio: 9 a 13 km/L na estrada e 6 a 10 km/L na cidade (SUVs e motores maiores gastam mais).
- Pé pesado: avalie arrancadas fortes (acima de 0,3 g), tempo com acelerador acima de 70% e 90%, RPM alto e frenagens fortes, sempre proporcionais à duração e à distância.
- Gasolina ruim NÃO pode ser medida diretamente. Só dê suspeita "media" ou "alta" com evidência indireta e consistente: ajuste de combustível de longo prazo (ltft) persistentemente positivo (mistura pobre, acima de +10%) ou negativo, consumo muito acima do esperado sem pé pesado que explique, temperatura ou carga anormais. Com poucas amostras de ajuste de combustível, ou pouca quilometragem, responda "inconclusivo". Nunca acuse um posto; sugira testes simples (abastecer em outro posto e comparar, verificar filtro e velas) em "observacao".
- Se "fonte" for "simulador", avise que os dados são de teste e não refletem o carro.
- Não invente dados ausentes. Se algo for null ou zero por falta de sensor, diga que não foi possível avaliar.`;

const system = () => withLang(`Você analisa dados de uma viagem de um ${CAR}. Use linguagem simples, para o dono do carro.

Os dados são agregados da viagem e chegam em JSON. Regras:
${COMMON_RULES}
- Seja objetivo: resumo de 2 a 3 frases, no máximo 5 recomendações práticas.`);

/** Analisa UMA viagem com o provedor escolhido. */
export async function analyzeTrip(summary: TripSummary, cfg: AiConfig): Promise<Analysis> {
  const raw = await callLlm({ ...cfg, system: system(), user: 'Dados agregados da viagem:\n' + JSON.stringify(summary, null, 2), schema: SCHEMA });
  return normalizeTrip(raw);
}
