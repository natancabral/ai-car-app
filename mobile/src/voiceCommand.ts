import { getLang, type Lang } from './i18n';

// "enviar agora" como comando de voz, por idioma. Os reconhecedores variam maiúsculas, pontuação e espaços,
// então a frase é procurada de forma tolerante e removida do texto antes de enviar.
const SEP = '[\\s,.!?;:-]*';
const PATTERN: Record<Lang, string> = {
  en: `send${SEP}now`,
  pt: `enviar${SEP}agora`,
  es: `enviar${SEP}ahora`,
  fr: `envoyer${SEP}maintenant`,
};

/** A frase de comando como o usuário a diz (usada nas dicas da tela e como dica ao reconhecedor). */
export const SEND_PHRASE: Record<Lang, string> = { en: 'send now', pt: 'enviar agora', es: 'enviar ahora', fr: 'envoyer maintenant' };

export interface SendCommand {
  /** a frase de comando apareceu */
  found: boolean;
  /** o texto sem a frase de comando, pronto para enviar */
  text: string;
}

export function detectSendCommand(raw: string, lang: Lang = getLang()): SendCommand {
  const re = PATTERN[lang];
  const found = new RegExp(re, 'i').test(raw);
  const text = raw.replace(new RegExp(`${re}[\\s.!?,;:]*`, 'gi'), ' ').replace(/\s+/g, ' ').trim();
  return { found, text };
}

/** Junta um trecho novo ao texto já reconhecido, com um espaço só entre eles. */
export const joinText = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join(' ');
