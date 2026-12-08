import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { pt } from './pt';

export type Lang = 'en' | 'pt' | 'es' | 'fr';
export type Key = keyof typeof en;

export interface LangInfo {
  id: Lang;
  /** nome na própria língua (mostrado ao lado da bandeira) */
  name: string;
  /** locale BCP-47 usado no reconhecimento e na leitura de voz */
  speech: string;
  /** nome em inglês, usado para instruir a IA a responder neste idioma */
  aiName: string;
  /** locale para datas e números */
  locale: string;
}

export const LANGS: LangInfo[] = [
  { id: 'en', name: 'English', speech: 'en-US', aiName: 'English', locale: 'en-US' },
  { id: 'pt', name: 'Português', speech: 'pt-BR', aiName: 'Brazilian Portuguese', locale: 'pt-BR' },
  { id: 'es', name: 'Español', speech: 'es-ES', aiName: 'Spanish', locale: 'es-ES' },
  { id: 'fr', name: 'Français', speech: 'fr-FR', aiName: 'French', locale: 'fr-FR' },
];

export const DEFAULT_LANG: Lang = 'en';

const DICTS: Record<Lang, Record<Key, string>> = { en, pt, es, fr };

let current: Lang = DEFAULT_LANG;

export const getLang = () => current;
export const langInfo = (l: Lang = current): LangInfo => LANGS.find((x) => x.id === l) ?? LANGS[0];

/** Define o idioma atual. Chamado uma vez por renderização do App; as telas leem `t()` diretamente. */
export function setLang(l: Lang) {
  current = DICTS[l] ? l : DEFAULT_LANG;
}

/** Traduz uma chave no idioma atual, trocando {nome} pelos parâmetros. Cai para o inglês se faltar. */
export function t(key: Key, params?: Record<string, string | number>): string {
  const raw = DICTS[current][key] ?? en[key] ?? key;
  return params ? raw.replace(/\{(\w+)\}/g, (_m, k: string) => (k in params ? String(params[k]) : `{${k}}`)) : raw;
}

export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'pt' || v === 'es' || v === 'fr';
