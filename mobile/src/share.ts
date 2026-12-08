import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { userError } from './errors-core';
import { t } from './i18n';
import type { SampleRow, TripRow } from './db';

const COLS: (keyof SampleRow)[] = ['t', 'speed', 'rpm', 'tps', 'temp', 'load', 'volt', 'lph', 'accel', 'stft', 'ltft', 'gear'];

export function tripCsv(rows: SampleRow[]): string {
  const head = ['tempo_iso', 'velocidade_kmh', 'rpm', 'acelerador_pct', 'temp_c', 'carga_pct', 'tensao_v', 'consumo_l_h', 'aceleracao_ms2', 'stft_pct', 'ltft_pct', 'marcha'];
  const f = (v: number | null) => (v == null ? '' : String(Math.round(v * 100) / 100));
  return [head.join(','), ...rows.map((r) => [new Date(r.t).toISOString(), ...COLS.slice(1).map((c) => f(r[c]))].join(','))].join('\n');
}

/** Salva um arquivo de texto e abre a folha de compartilhamento (ou baixa, na web). */
export async function shareText(name: string, content: string, mime = 'text/plain'): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(content);
  if (!(await Sharing.isAvailableAsync())) throw userError(t('err.shareNA'));
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name });
}

export const csvName = (t: TripRow) => `trip-${new Date(t.started_at).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;

/** Abre o seletor de arquivos e devolve o texto do arquivo escolhido (null se cancelar). */
export async function pickTextFile(): Promise<string | null> {
  const DocumentPicker = await import('expo-document-picker');
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  const { uri } = r.assets[0];
  if (Platform.OS === 'web') return (await fetch(uri)).text();
  return new File(uri).text();
}
