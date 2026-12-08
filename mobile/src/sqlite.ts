import type { Store } from './dbTypes';

/** Na web o SQLite (wasm) não é empacotado: o banco cai para a memória em `getStore`. */
export async function openSqlite(): Promise<Store> {
  throw new Error('SQLite indisponível nesta plataforma');
}
