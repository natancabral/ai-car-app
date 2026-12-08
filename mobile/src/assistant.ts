import { modelOf, o, obj, s, str, withLang } from './ai';
import { userError } from './errors-core';
import { t } from './i18n';
import type { AiConfig } from './ai';
import { describeDtc } from './obd/dtc-descriptions';
import type { Dtc } from './obd/dtc';
import type { Sample } from './obd/types';
import type { Store } from './dbTypes';
import { callLlm } from './llm';
import type { Settings } from './settings';

export { modelOf };

export interface Turn {
  q: string;
  a: string;
}

export interface AssistantContext {
  situacao: 'carro_conectado' | 'simulador' | 'sem_conexao';
  ao_vivo?: Record<string, number | string | boolean | null>;
  viagem_atual?: Record<string, number>;
  falhas_lidas?: { codigo: string; significado: string; tipo: string }[];
  historico?: Record<string, unknown>;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

interface Live {
  connected: boolean;
  sim: boolean;
  sample: Sample;
  trip: { distanceKm: number; fuelL: number; maxSpeed: number; movingMs: number };
  dtcs: Dtc[] | null;
}

/** Foto do carro neste instante, em números, para o assistente responder com dados reais. */
export function buildContext(l: Live): AssistantContext {
  if (!l.connected) return { situacao: 'sem_conexao' };
  const x = l.sample;
  const kmpl = x.lph && x.speed && x.speed >= 3 ? r1(x.speed / x.lph) : null;
  return {
    situacao: l.sim ? 'simulador' : 'carro_conectado',
    ao_vivo: {
      velocidade_kmh: x.speed ?? null,
      rpm: x.rpm != null ? Math.round(x.rpm) : null,
      marcha: x.gear == null ? null : x.gear === 0 ? 'neutro/parado' : x.gear,
      acelerador_pct: x.tps != null ? Math.round(x.tps) : null,
      temperatura_motor_c: x.temp ?? null,
      bateria_v: x.volt != null ? r1(x.volt) : null,
      carga_motor_pct: x.load != null ? Math.round(x.load) : null,
      consumo_instantaneo_km_l: kmpl,
      consumo_instantaneo_l_h: x.lph != null ? r1(x.lph) : null,
      ajuste_combustivel_longo_prazo_pct: x.ltft != null ? r1(x.ltft) : null,
      luz_da_injecao_acesa: x.mil == null ? null : !!x.mil,
    },
    viagem_atual: {
      distancia_km: r1(l.trip.distanceKm),
      litros: r1(l.trip.fuelL),
      km_por_l: l.trip.fuelL > 0.05 ? r1(l.trip.distanceKm / l.trip.fuelL) : 0,
      velocidade_maxima_kmh: l.trip.maxSpeed,
      minutos_em_movimento: Math.round(l.trip.movingMs / 60000),
    },
    falhas_lidas: l.dtcs?.map((d) => ({ codigo: d.code, significado: describeDtc(d.code).desc, tipo: d.kind })),
  };
}

/** Totais baratos do histórico (só a tabela de viagens, sem ler amostras), para perguntas como "quanto rodei?". */
export async function quickHistory(store: Store): Promise<Record<string, unknown> | undefined> {
  const trips = (await store.listTrips()).filter((t) => !t.sim && t.distance_km > 0.3);
  if (!trips.length) return undefined;
  const km = trips.reduce((t, x) => t + x.distance_km, 0);
  const l = trips.reduce((t, x) => t + x.fuel_l, 0);
  return {
    viagens_gravadas: trips.length,
    km_total: r1(km),
    litros_total: r1(l),
    km_por_l_medio: l > 1 ? r1(km / l) : null,
    ultimas_viagens: trips.slice(0, 5).map((t) => ({ data: new Date(t.started_at).toISOString().slice(0, 10), km: r1(t.distance_km), km_por_l: t.fuel_l > 0.05 ? r1(t.distance_km / t.fuel_l) : null })),
  };
}

const system = () => withLang(`Você é o assistente de voz do app DashMind, que acompanha o carro do motorista (a gasolina, OBD-II genérico). Você pode responder sobre QUALQUER assunto, não só o carro. Responda de forma falada: o texto pode ser lido em voz alta.

Regras:
- Frases curtas e naturais, sem markdown, listas, emojis ou símbolos. Diga números com a unidade ("90 graus", "13,9 volts").
- Normalmente 1 a 4 frases. Se a velocidade do carro estiver acima de 5 km/h, o motorista está dirigindo: no máximo 2 frases, direto ao ponto.
- Quando a pergunta for sobre o carro, use os dados do contexto (JSON) e cite os valores. Se o dado não existir, diga que não tem essa informação em vez de inventar. Consumo é estimativa. Para outros assuntos, o contexto do carro pode ser ignorado.
- Sobre o carro, não faça diagnóstico definitivo; diga o que costuma causar e o que verificar. Se houver sinal de risco (temperatura acima de 105 graus, bateria abaixo de 11,8 volts com motor ligado, luz da injeção piscando), recomende parar em local seguro.
- Gasolina ruim não se mede direto; só indique suspeita com base em ajuste de combustível ou consumo anormal, e com cautela.
- Se não souber algo ou for um fato recente que você não conhece, diga isso com honestidade.`);

/** Pergunta ao provedor de IA escolhido, com o estado atual do carro como contexto. */
export async function askAssistant(question: string, ctx: AssistantContext, history: Turn[], cfg: AiConfig): Promise<string> {
  const convo = history.slice(-4).map((t) => `Motorista: ${t.q}\nAssistente: ${t.a}`).join('\n');
  const user = `${convo ? `Conversa recente:\n${convo}\n\n` : ''}Pergunta do motorista: ${question}\n\nContexto do carro agora (JSON):\n${JSON.stringify(ctx)}`;
  const raw = await callLlm({ ...cfg, system: system(), user, schema: obj({ resposta: str }) });
  const answer = s(o(raw).resposta).trim();
  if (!answer) throw userError(t('voice.emptyAnswer'));
  return answer;
}

export const aiConfig = (st: Settings, apiKey: string): AiConfig => ({ provider: st.aiProvider, model: modelOf(st.aiProvider, st.aiModels), apiKey });
