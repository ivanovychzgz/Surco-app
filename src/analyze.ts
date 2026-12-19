import { readId3 } from './audio/id3';
import { mp3Levels, splitBySilence, type Sensitivity } from './audio/mp3Levels';
import { readerForOneDrive, readerForUri, type Reader } from './audio/reader';
import { fileKey, isGenericName, loadLevels, saveCover, saveLevels, splitAlbum, unsplitAlbum } from './library';
import { findTracklists, fitTracklist } from './tracklist';
import { findCoverOnline } from './coverSearch';
import { getStreamSource } from './onedrive/graph';
import type { Album } from './types';

export const needsSplit = (a: Album) => !a.builtIn && !a.analyzed && a.tracks.length === 1;

/**
 * ¿Le falta al disco algo que podamos sacar de su archivo? La portada (solo hay que leer el
 * principio del archivo) y, si el disco entero está en un solo MP3, las canciones. Esto se hace
 * nada más importarlo, también con los de OneDrive: el archivo se lee a trozos sin guardarlo.
 */
export const needsCover = (a: Album) => !a.builtIn && !a.cover && (!a.coverChecked || !a.coverSearched);

/**
 * Disco separado (o sin silencios claros) cuyas canciones aún no tienen título: se busca la
 * lista de canciones en internet. Los del catálogo o con títulos propios no lo necesitan.
 */
export function needsTitles(a: Album): boolean {
  if (a.builtIn || !a.analyzed || a.titlesChecked || !a.tracks.length) return false;
  const key = fileKey(a.tracks[0]);
  if (!a.tracks.every((t) => fileKey(t) === key)) return false; // una canción por archivo
  return a.tracks.length === 1 ? !!a.duration : a.tracks.every((t) => isGenericName(t.name));
}

export function needsWork(a: Album): boolean {
  if (a.builtIn) return false;
  return needsCover(a) || needsSplit(a) || needsTitles(a);
}

/**
 * Pone los títulos de verdad a las canciones de un disco separado. Si los silencios dieron otro
 * número de canciones, recoloca los cortes con la duración de cada una (usando la curva de
 * volumen guardada). Si no hay conexión, lo deja para otra vez.
 */
async function withTitles(album: Album, levels: { curve: number[]; duration: number } | null): Promise<Album> {
  const lists = await findTracklists(album.title, album.artist);
  if (lists === 'offline') return album;
  const done = { ...album, titlesChecked: true };
  const who = `«${album.title}»${album.artist && !/^desconocido$/i.test(album.artist) ? ` de ${album.artist}` : ''}`;
  if (!lists.length) {
    return { ...done, note: `No he encontrado la lista de canciones de ${who} en internet. Revisa que el título y el artista sean los del disco.` };
  }
  const duration = levels?.duration ?? album.duration ?? 0;
  const silenceStarts = album.tracks.length > 1 ? album.tracks.map((t) => t.start ?? 0) : [0];
  for (const list of lists) {
    const fit = fitTracklist(list, silenceStarts, levels?.curve ?? null, duration);
    if (fit) {
      const whole = unsplitAlbum(album);
      return { ...splitAlbum({ ...whole, note: undefined }, fit.starts, duration, fit), titlesChecked: true };
    }
  }
  // La lista existe pero no cuadra con los cortes y no tenemos la curva de volumen de este
  // archivo (se separó con una versión anterior): se vuelve a leer una vez para colocar los
  // cortes con las duraciones.
  if (!levels && !album.levelsRead) {
    return { ...unsplitAlbum(album), analyzed: false, titlesChecked: false, note: undefined };
  }
  const l = lists[0];
  const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const listLen = l.durations.reduce((a, b) => a + b, 0);
  return {
    ...done,
    note: `He encontrado ${who} (${l.names.length} canciones, ${mins(listLen)}), pero no encaja con tu archivo (${mins(duration)}${album.tracks.length > 1 ? `, ${album.tracks.length} cortes` : ''}). Prueba otra sensibilidad en el menú y «Volver a separar».`,
  };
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
    const id = t.oneDriveId;
    return readerForOneDrive(() => getStreamSource(id));
  }
  const src = t.source;
  if (src && typeof src === 'object' && 'uri' in src && src.uri) return readerForUri(src.uri);
  return null;
}

/**
 * Lee la portada del MP3 y, si el disco entero está en un solo archivo, busca los silencios
 * entre canciones para separarlas. Devuelve el disco actualizado.
 */
export async function enrichAlbum(album: Album, sensitivity: Sensitivity, onProgress: (p: number) => void): Promise<Album> {
  const wantsSplit = needsSplit(album);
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
      // Por internet se lee a trozos de 4 MB: menos peticiones a OneDrive.
      const chunk = album.tracks[0]?.oneDriveId ? 4 * 1024 * 1024 : 1024 * 1024;
      const { curve, duration } = await mp3Levels(reader.read, reader.size, onProgress, chunk);
      saveLevels(album.id, curve, duration);
      next = { ...next, levelsRead: true };
      next = applySplit(next, splitBySilence(curve, sensitivity), duration);
      if (needsTitles(next)) next = await withTitles(next, { curve, duration });
    } else if (wantsSplit) {
      next = { ...next, analyzed: true };
    } else if (needsTitles(next)) {
      next = await withTitles(next, await loadLevels(album.id));
    }
    return next;
  } finally {
    reader?.close();
  }
}

function applySplit(album: Album, starts: number[], duration: number): Album {
  return starts.length > 1
    ? splitAlbum(album, starts, duration)
    : { ...album, duration, analyzed: true, note: 'No he encontrado silencios claros: suena como disco completo.' };
}

/**
 * Vuelve a separar las canciones de un disco con otra sensibilidad. Si ya se leyó su archivo,
 * es instantáneo (se usa la curva guardada). Si no, devuelve el disco sin separar y marcado como
 * pendiente, para que el análisis normal lo lea de nuevo.
 */
export async function resplitAlbum(album: Album, sensitivity: Sensitivity): Promise<Album | null> {
  const whole = unsplitAlbum(album);
  if (whole.tracks.length !== 1) return null; // canciones en archivos separados
  const levels = await loadLevels(album.id);
  if (!levels) return { ...whole, analyzed: false, note: undefined };
  const next = applySplit({ ...whole, note: undefined }, splitBySilence(levels.curve, sensitivity), levels.duration);
  // Los títulos (y, si hace falta, los cortes por duraciones) se vuelven a buscar después.
  return next.tracks.length > 1 || next.duration ? { ...next, titlesChecked: false } : next;
}
