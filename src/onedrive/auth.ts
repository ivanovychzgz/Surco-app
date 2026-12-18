import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthRequest, exchangeCodeAsync, refreshAsync, ResponseType } from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { discovery, getClientId, redirectUri, SCOPES } from './config';

WebBrowser.maybeCompleteAuthSession();

const REFRESH_KEY = 'surco.onedrive.refreshToken';

/** El refresh token va al almacén cifrado del sistema; en web (solo pruebas) a AsyncStorage. */
const store = {
  get: (k: string) => (Platform.OS === 'web' ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) => (Platform.OS === 'web' ? AsyncStorage.setItem(k, v) : SecureStore.setItemAsync(k, v)),
  del: (k: string) => (Platform.OS === 'web' ? AsyncStorage.removeItem(k) : SecureStore.deleteItemAsync(k)),
};

let accessToken: string | null = null;
let expiresAt = 0;
let refreshing: Promise<string | null> | null = null;

export class NotSignedInError extends Error {
  constructor() {
    super('No has iniciado sesión en OneDrive');
  }
}

async function requireClientId(): Promise<string> {
  const id = await getClientId();
  if (!id) throw new Error('Falta el client ID de la app de Microsoft');
  return id;
}

/** Abre la pantalla de inicio de sesión de Microsoft. Devuelve false si el usuario la cierra. */
export async function signIn(): Promise<boolean> {
  const clientId = await requireClientId();
  const uri = redirectUri();
  const request = new AuthRequest({
    clientId,
    scopes: SCOPES,
    redirectUri: uri,
    responseType: ResponseType.Code,
    usePKCE: true,
    extraParams: { prompt: 'select_account' },
  });
  const result = await request.promptAsync(discovery);
  if (result.type !== 'success') {
    if (result.type === 'error') throw new Error(result.error?.description ?? result.params.error_description ?? 'Error al iniciar sesión');
    return false;
  }
  const tokens = await exchangeCodeAsync(
    { clientId, code: result.params.code, redirectUri: uri, extraParams: { code_verifier: request.codeVerifier ?? '' } },
    discovery,
  );
  accessToken = tokens.accessToken;
  expiresAt = Date.now() + (tokens.expiresIn ?? 3600) * 1000;
  if (tokens.refreshToken) await store.set(REFRESH_KEY, tokens.refreshToken);
  return true;
}

export async function isSignedIn(): Promise<boolean> {
  return !!accessToken || !!(await store.get(REFRESH_KEY));
}

export async function signOut(): Promise<void> {
  accessToken = null;
  expiresAt = 0;
  await store.del(REFRESH_KEY);
}

async function refresh(): Promise<string | null> {
  const refreshToken = await store.get(REFRESH_KEY);
  if (!refreshToken) return null;
  try {
    const clientId = await requireClientId();
    const tokens = await refreshAsync({ clientId, refreshToken, scopes: SCOPES }, discovery);
    accessToken = tokens.accessToken;
    expiresAt = Date.now() + (tokens.expiresIn ?? 3600) * 1000;
    // Microsoft rota el refresh token: hay que guardar el nuevo.
    if (tokens.refreshToken) await store.set(REFRESH_KEY, tokens.refreshToken);
    return accessToken;
  } catch {
    // Token caducado o revocado: toca volver a iniciar sesión.
    await signOut();
    return null;
  }
}

/** Token válido para Microsoft Graph; lo renueva solo si queda menos de un minuto. */
export async function getAccessToken(): Promise<string> {
  if (accessToken && Date.now() < expiresAt - 60_000) return accessToken;
  refreshing ??= refresh().finally(() => {
    refreshing = null;
  });
  const token = await refreshing;
  if (!token) throw new NotSignedInError();
  return token;
}
