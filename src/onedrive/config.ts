import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeRedirectUri, type DiscoveryDocument } from 'expo-auth-session';

/**
 * Identificador de la app registrada en Microsoft Entra ("Application (client) ID").
 * Se puede poner de dos formas:
 *  1. En un archivo `.env` en la raíz del proyecto: EXPO_PUBLIC_ONEDRIVE_CLIENT_ID=xxxxxxxx-xxxx-...
 *  2. Pegándolo dentro de la app, en la ventana de OneDrive (se guarda en el dispositivo).
 * El de `.env` tiene prioridad.
 */
const ENV_CLIENT_ID = (process.env.EXPO_PUBLIC_ONEDRIVE_CLIENT_ID ?? '').trim();
const CLIENT_ID_KEY = 'surco.onedrive.clientId';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isValidClientId = (id: string) => GUID.test(id.trim());

export async function getClientId(): Promise<string | null> {
  if (ENV_CLIENT_ID) return ENV_CLIENT_ID;
  const stored = await AsyncStorage.getItem(CLIENT_ID_KEY);
  return stored && isValidClientId(stored) ? stored : null;
}

export const clientIdFromEnv = () => !!ENV_CLIENT_ID;

export async function setClientId(id: string | null): Promise<void> {
  if (id) await AsyncStorage.setItem(CLIENT_ID_KEY, id.trim());
  else await AsyncStorage.removeItem(CLIENT_ID_KEY);
}

/**
 * Solo cuentas Microsoft personales (OneDrive personal). Si en algún momento hace falta
 * OneDrive de empresa, cambiar `consumers` por `common` y la app registrada para "cualquier cuenta".
 */
const AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
export const discovery: DiscoveryDocument = {
  authorizationEndpoint: `${AUTHORITY}/authorize`,
  tokenEndpoint: `${AUTHORITY}/token`,
};
export const deviceCodeEndpoint = `${AUTHORITY}/devicecode`;

/** Solo lectura de archivos + offline_access para no tener que iniciar sesión cada hora. */
export const SCOPES = ['Files.Read', 'offline_access'];

/**
 * Dirección a la que Microsoft devuelve al usuario tras iniciar sesión. Hay que darla de alta
 * en Entra (Authentication → Mobile and desktop applications). La app la muestra en pantalla.
 *  - Build de desarrollo / app instalada: surco://onedrive
 *  - Expo Go: exp://<ip-del-ordenador>:8081/--/onedrive (cambia si cambia la IP)
 */
export const redirectUri = () => makeRedirectUri({ scheme: 'surco', path: 'onedrive' });
