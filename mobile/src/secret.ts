import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Provider } from './llm';

// Cada provedor tem a sua chave. A do Claude mantém o nome antigo para não perder quem já cadastrou.
const keyName = (p: Provider) => (p === 'anthropic' ? 'anthropic_api_key' : `${p}_api_key`);

/** As chaves ficam no armazenamento seguro do celular (Keychain/Keystore), nunca no banco, no backup nem no log. */
export async function getApiKey(p: Provider): Promise<string> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(keyName(p)) ?? '';
    return (await SecureStore.getItemAsync(keyName(p))) ?? '';
  } catch {
    return '';
  }
}

export async function setApiKey(p: Provider, v: string): Promise<void> {
  try {
    const t = v.trim();
    if (Platform.OS === 'web') return void (t ? globalThis.localStorage?.setItem(keyName(p), t) : globalThis.localStorage?.removeItem(keyName(p)));
    if (t) await SecureStore.setItemAsync(keyName(p), t);
    else await SecureStore.deleteItemAsync(keyName(p));
  } catch {}
}
