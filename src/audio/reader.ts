import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import type { ReadRange } from './mp3Levels';

export type Reader = { read: ReadRange; size: number; close: () => void };

/** Lector a trozos de un archivo del móvil (o, en la web, de una URL local del navegador). */
export async function readerForUri(uri: string): Promise<Reader> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return {
      size: blob.size,
      read: async (o, l) => new Uint8Array(await blob.slice(o, o + l).arrayBuffer()),
      close: () => {},
    };
  }
  const handle = new File(uri).open();
  return {
    size: handle.size ?? 0,
    read: async (o, l) => {
      handle.offset = o;
      return handle.readBytes(l);
    },
    close: () => handle.close(),
  };
}

/** Lector a trozos de una URL que admite peticiones parciales (los enlaces de descarga de OneDrive). */
export async function readerForUrl(url: string, headers: Record<string, string> = {}): Promise<Reader> {
  const f = (Platform.OS === 'web' ? fetch : expoFetch) as typeof fetch;
  const get = async (o: number, l: number) => {
    const res = await f(url, { headers: { ...headers, Range: `bytes=${o}-${o + l - 1}` } });
    if (!res.ok) throw new Error(`No se pudo leer el archivo (${res.status})`);
    return { res, bytes: new Uint8Array(await res.arrayBuffer()) };
  };
  const first = await get(0, 16);
  const total = Number(first.res.headers.get('content-range')?.split('/')[1]);
  return {
    size: Number.isFinite(total) ? total : first.bytes.length,
    read: async (o, l) => (await get(o, l)).bytes,
    close: () => {},
  };
}

/**
 * Lector de un archivo de OneDrive que aguanta un análisis largo: el enlace de descarga caduca
 * (más o menos a la hora) y en el móvil la conexión se corta a veces. Si una lectura falla, se
 * pide un enlace nuevo y se reintenta unas cuantas veces antes de rendirse.
 */
export async function readerForOneDrive(open: () => Promise<{ uri: string; headers?: Record<string, string> }>): Promise<Reader> {
  const fresh = async () => {
    const src = await open();
    return readerForUrl(src.uri, src.headers);
  };
  let current = await fresh();
  const read: ReadRange = async (o, l) => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, 1000 * attempt));
          current = await fresh();
        }
        return await current.read(o, l);
      } catch (e) {
        lastError = e;
      }
    }
    throw lastError;
  };
  return { size: current.size, read, close: () => current.close() };
}
