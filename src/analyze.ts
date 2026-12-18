import { readId3 } from './audio/id3';
import { mp3Levels, splitBySilence } from './audio/mp3Levels';
import { readerForUri, readerForUrl, type Reader } from './audio/reader';
import { saveCover, splitAlbum } from './library';
import { getStreamUrl } from './onedrive/graph';
import type { Album } from './types';

export const needsSplit = (a: Album) => !a.builtIn && !a.analyzed && a.tracks.length === 1;

/**
 * ¿Le falta al disco algo que podamos sacar de su archivo? La portada se busca siempre (solo
 * hay que leer el principio del archivo). Separar las canciones exige leerlo entero: en los
 * discos de OneDrive eso es descargarlo, así que solo se hace si se pide (allowSplit).
 */
export function needsWork(a: Album, allowSplit: boolean): boolean {
  if (a.builtIn) return false;
  return !a.coverChecked || (needsSplit(a) && allowSplit);
}

async function openReader(album: Album): Promise<Reader | null> {
  const t = album.tracks[0];
  if (!t) return null;
  if (t.oneDriveId) return readerForUrl(await getStreamUrl(t.oneDriveId));
  const src = t.source;
  if (src && typeof src === 'object' && 'uri' in src && src.uri) return readerForUri(src.uri);
  return null;
}

/**
 * Lee la portada del MP3 y, si el disco entero está en un solo archivo, busca los silencios
 * entre canciones para separarlas. Devuelve el disco actualizado.
 */
export async function enrichAlbum(album: Album, split: boolean, onProgress: (p: number) => void): Promise<Album> {
  const reader = await openReader(album);
  if (!reader) return { ...album, coverChecked: true, analyzed: true };
  try {
    let next = { ...album };
    if (!next.coverChecked) {
      const tag = await readId3(reader.read);
      next = {
        ...next,
        cover: (await saveCover(next.id, tag.picture)) ?? next.cover,
        year: next.year ?? tag.year,
        coverChecked: true,
      };
      if (next.tracks.length === 1 && tag.lyrics && !next.tracks[0].lyrics) next.tracks = [{ ...next.tracks[0], lyrics: tag.lyrics }];
    }
    if (split && needsSplit(next)) {
      const { curve, duration } = await mp3Levels(reader.read, reader.size, onProgress);
      const starts = splitBySilence(curve);
      next =
        starts.length > 1
          ? splitAlbum(next, starts, duration)
          : { ...next, duration, analyzed: true, note: 'No he encontrado silencios claros: suena como disco completo.' };
    }
    return next;
  } finally {
    reader.close();
  }
}
