import { Platform } from 'react-native';
import { memoryStore } from './memoryStore';
import { openSqlite } from './sqlite';

export type { DtcLogRow, PerfRow, SampleRow, Store, TripPatch, TripRow } from './dbTypes';
import type { Store } from './dbTypes';

let store: Promise<Store> | null = null;
export function getStore(): Promise<Store> {
  return (store ??= openSqlite().catch((e) => {
    if (Platform.OS !== 'web') console.warn('[DashMind] SQLite indisponível, usando memória:', e);
    return memoryStore();
  }));
}
