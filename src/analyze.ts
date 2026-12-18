import { readId3 } from './audio/id3';
import { mp3Levels, splitBySilence } from './audio/mp3Levels';
import { readerForUri, readerForUrl, type Reader } from './audio/reader';
import { saveCover, splitAlbum } from './library';
import { findCoverOnline } from './coverSearch';
import { getStreamSource } from './onedrive/graph';
import type { Album } from './types';

export const needsSplit = (a: Album) => !a.builtIn && !a.analyzed && a.tracks.length === 1;

/**
 * ¿Le falta al disco algo que podamos sacar de su archivo? La portada se busca siempre (solo
 * hay que leer el principio del archivo). Separar las canciones exige leerlo entero: en los
 * discos de OneDrive eso es descargarlo, así que solo se hace si se pide (allowSplit).
 */
export const needsCover = (a: Album) => !a.builtIn && !a.cover && (!a.coverChecked || !a.coverSearched);

export function needsWork(a: Album, allowSplit: boolean): boolean {
  if (a.builtIn) return false;
  return needsCover(a) || (needsSplit(a) && allowSplit);
}

/**
 * Portada: primero la que trae el MP3 (solo hay que leer su principio) y, si no trae ninguna,
 * la de los catálogos de iTunes o Deezer. Un fallo al leer el archivo no impide buscarla fuera.
 */
async function withCover(album: Album, reader: Reader | null): Promise<Album> {
  let next = album;
  if (!next.coverChecked && reader) {
    try {
      const tag = await readId3(reader.read);
      next = {
        ...next,
        cover: (await saveCover(next.id, tag.picture)) ?? next.cover,
        year: next.year ?? tag.year,
        coverChecked: true,
      };
      if (next.tracks.length === 1 && tag.lyrics && !next.tracks[0].lyrics) next.tracks = [{ ...next.tracks[0], lyrics: tag.lyrics }];
    } catch {
      // Archivo ilegible ahora mismo: se vuelve a intentar la próxima vez.
    }
  }
  if (!next.cover && !next.coverSearched) {
    const found = await findCoverOnline(next.title, next.artist);
    const cover = found ? await saveCover(next.id, found) : undefined;
    // Si no hubo suerte por falta de conexión se reintenta en otra ocasión; si no existe, no.
    next = { ...next, cover: cover ?? next.cover, coverSearched: !!cover || (await online()) };
  }
  return next;
}

async function online(): Promise<boolean> {
  try {
    return (await fetch('https://itunes.apple.com/search?term=a&limit=1')).ok;
  } catch {
    return false;
  }
}

async function openReader(album: Album): Promise<Reader | null> {
  const t = album.tracks[0];
  if (!t) return null;
  if (t.oneDriveId) {
    const src = await getStreamSource(t.oneDriveId);
    return readerForUrl(src.uri, src.headers);
  }
  const src = t.source;
  if (src && typeof src === 'object' && 'uri' in src && src.uri) return readerForUri(src.uri);
  return null;
}

/**
 * Lee la portada del MP3 y, si el disco entero está en un solo archivo, busca los silencios
 * entre canciones para separarlas. Devuelve el disco actualizado.
 */
export async function enrichAlbum(album: Album, split: boolean, onProgress: (p: number) => void): Promise<Album> {
  const wantsSplit = split && needsSplit(album);
  let reader: Reader | null = null;
  try {
    if (!album.coverChecked || wantsSplit) {
      try {
        reader = await openReader(album);
      } catch (e) {
        if (wantsSplit) throw e; // sin archivo no se pueden separar las canciones
      }
    }
    let next = await withCover(album, reader);
    if (!reader && !album.coverChecked && !wantsSplit && !album.tracks[0]?.oneDriveId) next = { ...next, coverChecked: true };
    if (wantsSplit && reader) {
      const { curve, duration } = await mp3Levels(reader.read, reader.size, onProgress);
      const starts = splitBySilence(curve);
      next =
        starts.length > 1
          ? splitAlbum(next, starts, duration)
          : { ...next, duration, analyzed: true, note: 'No he encontrado silencios claros: suena como disco completo.' };
    } else if (wantsSplit) {
      next = { ...next, analyzed: true };
    }
    return next;
  } finally {
    reader?.close();
  }
}
