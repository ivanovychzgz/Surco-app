import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthRequest, exchangeCodeAsync, refreshAsync, ResponseType } from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { deviceCodeEndpoint, discovery, getClientId, redirectUri, SCOPES } from './config';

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

async function saveTokens(t: { access_token: string; refresh_token?: string; expires_in?: number }) {
  accessToken = t.access_token;
  expiresAt = Date.now() + (t.expires_in ?? 3600) * 1000;
  if (t.refresh_token) await store.set(REFRESH_KEY, t.refresh_token);
}

const form = (params: Record<string, string>) =>
  Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

async function postForm(url: string, params: Record<string, string>) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form(params),
  });
  return { ok: res.ok, body: (await res.json()) as Record<string, any> };
}

export type DeviceCode = {
  userCode: string;
  verificationUri: string;
  /** Espera a que el usuario meta el código en la web de Microsoft. Devuelve false si se cancela o caduca. */
  wait: () => Promise<boolean>;
  cancel: () => void;
};

/**
 * Inicio de sesión con código (OAuth "device code"): la app enseña un código, el usuario lo escribe en
 * microsoft.com/link desde cualquier navegador y la app recibe el token. No usa dirección de vuelta,
 * así que evita los problemas de redirección del navegador en Android y funciona igual en Expo Go.
 * Requiere "Allow public client flows" = Yes en la app de Entra.
 */
export async function startDeviceSignIn(): Promise<DeviceCode> {
  const clientId = await requireClientId();
  const { ok, body } = await postForm(deviceCodeEndpoint, { client_id: clientId, scope: SCOPES.join(' ') });
  if (!ok) throw new Error(body.error_description ?? body.error ?? 'Microsoft no dio un código');
  let cancelled = false;
  const deadline = Date.now() + (body.expires_in ?? 900) * 1000;
  let interval = (body.interval ?? 5) * 1000;
  const wait = async () => {
    while (!cancelled && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, interval));
      if (cancelled) return false;
      const res = await postForm(discovery.tokenEndpoint!, {
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        client_id: clientId,
        device_code: body.device_code,
      });
      if (res.ok) {
        await saveTokens(res.body as { access_token: string; refresh_token?: string; expires_in?: number });
        return true;
      }
      const err = res.body.error;
      if (err === 'authorization_pending') continue;
      if (err === 'slow_down') {
        interval += 5000;
        continue;
      }
      if (err === 'expired_token' || err === 'authorization_declined') return false;
      throw new Error(res.body.error_description ?? err ?? 'Error al iniciar sesión');
    }
    return false;
  };
  return {
    userCode: body.user_code,
    verificationUri: body.verification_uri ?? 'https://microsoft.com/link',
    wait,
    cancel: () => {
      cancelled = true;
    },
  };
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
