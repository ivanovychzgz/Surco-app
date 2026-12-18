import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { Id3 } from './audio/id3';
import { findInCatalog, type CatalogEntry } from './catalog';
import { isLyricsFile, matchLyrics } from './lyrics';
import type { DriveItem } from './onedrive/graph';
import type { Album, Side, Track } from './types';
import { colorFor } from './theme';

const KEY = 'surco.albums.v1';

export const demoAlbum: Album = {
  id: 'demo',
  title: 'Sesiones de prueba',
  artist: 'Surco',
  color: '#d9a441',
  builtIn: true,
  tracks: [
    { name: 'Amanecer', source: require('../assets/audio/demo-1.wav') },
    { name: 'Lluvia lenta', source: require('../assets/audio/demo-2.wav') },
    { name: 'Tranvía', source: require('../assets/audio/demo-3.wav') },
    { name: 'Último tren', source: require('../assets/audio/demo-4.wav') },
  ],
};

/** Cara de cada pista: la que trae, o la cara A para la primera mitad (redondeando hacia arriba). */
export function trackSide(album: Album, index: number): Side {
  const t = album.tracks[index];
  if (album.tracks.some((x) => x.side)) return t?.side ?? 'A';
  return index < Math.ceil(album.tracks.length / 2) ? 'A' : 'B';
}

/** Pistas de una cara, con su posición en el disco entero. */
export function sideEntries(album: Album, side: Side): { track: Track; index: number }[] {
  return album.tracks.map((track, index) => ({ track, index })).filter((e) => trackSide(album, e.index) === side);
}

export function sideTracks(album: Album, side: Side): Track[] {
  return sideEntries(album, side).map((e) => e.track);
}

/** Identifica el archivo de una pista: varias canciones pueden compartir el mismo MP3. */
export function fileKey(t: Track | undefined): string | null {
  if (!t) return null;
  if (t.oneDriveId) return `od:${t.oneDriveId}`;
  if (typeof t.source === 'number') return `asset:${t.source}`;
  if (t.source && typeof t.source === 'object' && 'uri' in t.source && t.source.uri) return `uri:${t.source.uri}`;
  return null;
}

/** Segundo en que acaba una pista dentro de su archivo (si la siguiente comparte el archivo). */
export function trackEnd(album: Album, index: number): number | undefined {
  const t = album.tracks[index];
  const next = album.tracks[index + 1];
  if (t?.start == null || !next || next.start == null || fileKey(next) !== fileKey(t)) return undefined;
  return next.start;
}

export async function loadAlbums(): Promise<Album[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    // Un análisis interrumpido (la app se cerró) se vuelve a intentar.
    return raw ? (JSON.parse(raw) as Album[]).map((a) => (a.note?.startsWith('Buscando') ? { ...a, note: undefined, analyzed: false } : a)) : [];
  } catch {
    return [];
  }
}

export async function saveAlbums(albums: Album[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(albums.filter((a) => !a.builtIn)));
}

export type PickedFile = { uri: string; name: string };

export const isAudioName = (name: string) => /\.(mp3|m4a|aac|flac|wav|ogg|opus|wma)$/i.test(name);
const isMp3 = (name: string) => /\.mp3$/i.test(name);

/** Quita la extensión y los números de pista del principio: "01 - Canción.mp3" → "Canción". */
export function trackNameFromFile(name: string): string {
  return (
    name
      .replace(/\.[^.]+$/, '')
      .replace(/^\s*\d+\s*[-_.)]?\s*/, '')
      .trim() || name
  );
}

/**
 * Ordena un nombre como los de YouTube: "Artista - Disco Full Album 1991 [4K]" → artista, disco y año.
 */
export function nameParts(file: string): { artist?: string; title: string; year?: string } {
  let s = file.normalize('NFC').replace(/\.[a-z0-9]{2,4}$/i, '');
  const year = s.match(/\b(19[5-9]\d|20[0-3]\d)\b/)?.[1];
  s = s
    .replace(/[[(].*?[\])]/g, ' ')
    .replace(/\b(full\s*album|full|album\s*completo|remaster(ed)?|official|audio|hd|hq|\d+k\d*\s*fps|\d+k|\d+fps|19[5-9]\d|20[0-3]\d)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const m = s.split(/\s+[-–—]\s+/);
  return m.length > 1 ? { artist: m[0].trim(), title: m.slice(1).join(' - ').trim(), year } : { title: s || file, year };
}

/** "Artista - Álbum" → { artist, title }. Si no hay guion, todo es el título. */
export function splitArtistTitle(name: string): { artist?: string; title: string } {
  const { artist, title } = nameParts(name);
  return { artist, title };
}

/** Nombre provisional de una canción separada sin título conocido. */
const genericName = (i: number, seconds: number) => `Pista ${i + 1} · ${mmss(seconds)}`;
export const isGenericName = (name: string) => /^Pista \d+ · \d+:\d{2}$/.test(name);

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * Reparte un disco de un solo archivo en canciones. Si el catálogo tiene la lista y coincide
 * con el número de huecos encontrados, se usan los nombres de verdad.
 */
export function splitAlbum(album: Album, starts: number[], duration: number, found?: { names: string[]; sides?: Side[] }): Album {
  const base = album.tracks[0];
  const entry = findInCatalog(album.title, album.artist);
  const catalogNames = entry ? [...entry.A, ...entry.B] : [];
  const names = found && found.names.length === starts.length ? found.names : catalogNames.length === starts.length ? catalogNames : [];
  const useNames = names.length === starts.length;
  const half = names === catalogNames && useNames ? entry!.A.length : Math.ceil(starts.length / 2);
  const tracks: Track[] = starts.map((start, i) => ({
    name: useNames ? names[i] : genericName(i, (starts[i + 1] ?? duration) - start),
    source: base.source,
    oneDriveId: base.oneDriveId,
    start,
    side: found?.sides?.[i] ?? (i < half ? 'A' : 'B'),
  }));
  return { ...album, tracks, duration, analyzed: true, note: undefined };
}

/** Si el disco está en el catálogo y su archivo es el disco entero, se separa sin analizarlo. */
function applyCatalog(album: Album, entry: CatalogEntry | undefined): Album {
  if (!entry) return album;
  const named = { ...album, title: entry.title, artist: entry.artist, year: entry.year ? String(entry.year) : album.year, color: colorFor(entry.title) };
  if (album.tracks.length !== 1 || !entry.starts) return named;
  const base = album.tracks[0];
  const names = [...entry.A, ...entry.B];
  const tracks: Track[] = [];
  names.forEach((name, i) => {
    const start = entry.starts![i];
    if (start == null) return; // esa canción no está en el archivo
    tracks.push({ name, source: base.source, oneDriveId: base.oneDriveId, start, side: i < entry.A.length ? 'A' : 'B', lyrics: base.lyrics });
  });
  return { ...named, tracks, analyzed: true };
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Guarda la portada que trae el MP3 junto al disco y devuelve su dirección. */
export async function saveCover(albumId: string, picture: Id3['picture']): Promise<string | undefined> {
  if (!picture || picture.data.length < 100) return undefined;
  if (Platform.OS === 'web') {
    // En la web se guarda dentro de la lista de discos: solo si no es enorme.
    return picture.data.length < 400 * 1024 ? `data:${picture.mime};base64,${bytesToBase64(picture.data)}` : undefined;
  }
  try {
    const dir = new Directory(Paths.document, 'discos', albumId);
    dir.create({ intermediates: true, idempotent: true });
    const file = new File(dir, /png/i.test(picture.mime) ? 'portada.png' : 'portada.jpg');
    if (file.exists) file.delete();
    file.create();
    await file.write(picture.data);
    return file.uri;
  } catch {
    return undefined;
  }
}

async function readText(uri: string): Promise<string> {
  if (Platform.OS === 'web') return (await fetch(uri)).text();
  return new File(uri).text();
}

/**
 * Crea un disco a partir de archivos elegidos por el usuario: canciones y, si las hay, letras
 * (.lrc o .txt). En el móvil copia el audio a la carpeta de la app para que no se pierda
 * cuando el sistema limpie la caché.
 */
export async function createAlbum(files: PickedFile[], title: string, artist: string, tag: Id3 = {}): Promise<Album> {
  const id = `${Date.now()}`;
  const audio = files.filter((f) => isAudioName(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const lyricFiles = await Promise.all(
    files.filter((f) => isLyricsFile(f.name)).map(async (f) => ({ name: f.name, text: await readText(f.uri).catch(() => '') })),
  );
  let tracks: Track[];
  if (Platform.OS === 'web') {
    tracks = audio.map((f) => ({ name: trackNameFromFile(f.name), source: { uri: f.uri } }));
  } else {
    const dir = new Directory(Paths.document, 'discos', id);
    dir.create({ intermediates: true, idempotent: true });
    tracks = [];
    for (const f of audio) {
      const src = new File(f.uri);
      await src.copy(dir);
      const copied = new File(dir, src.name);
      tracks.push({ name: trackNameFromFile(f.name), source: { uri: copied.uri } });
    }
  }
  const finalTitle = title.trim() || 'Disco sin título';
  let album: Album = {
    id,
    title: finalTitle,
    artist: artist.trim() || 'Desconocido',
    year: tag.year,
    color: colorFor(finalTitle),
    tracks,
    cover: await saveCover(id, tag.picture),
    coverChecked: true,
  };
  // Un solo MP3: probablemente el disco entero. La letra de su etiqueta vale si no se separa.
  if (tracks.length === 1 && tag.lyrics) tracks[0].lyrics = tag.lyrics;
  album = applyCatalog(album, findInCatalog(finalTitle, artist, audio[0]?.name));
  if (album.tracks.length === 1 && !isMp3(audio[0]?.name ?? '')) album.analyzed = true; // solo sabemos analizar MP3
  return attachLyrics(album, lyricFiles);
}

/** Pone a cada canción la letra que le corresponda entre los archivos dados. */
export function attachLyrics(album: Album, files: { name: string; text: string }[]): Album {
  if (!files.length) return album;
  const found = matchLyrics(
    album.tracks.map((t) => t.name),
    album.artist,
    files,
  );
  return { ...album, tracks: album.tracks.map((t, i) => (found[i] ? { ...t, lyrics: found[i] } : t)) };
}

const newId = () => `od-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Un disco con varias canciones de OneDrive (por ejemplo, una carpeta con un álbum). */
export function albumFromOneDrive(files: DriveItem[], title: string, artist: string): Album {
  const sorted = [...files].sort(
    (a, b) => (a.audio?.track ?? 0) - (b.audio?.track ?? 0) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  const tracks: Track[] = sorted.map((f) => ({ name: f.audio?.title || trackNameFromFile(f.name), oneDriveId: f.id }));
  const finalTitle = title.trim() || 'Disco sin título';
  const album: Album = { id: newId(), title: finalTitle, artist: artist.trim() || 'Desconocido', color: colorFor(finalTitle), tracks, oneDrive: true };
  return tracks.length === 1 ? applyCatalog(album, findInCatalog(finalTitle, artist, sorted[0].name)) : { ...album, analyzed: true };
}

/**
 * Un disco por archivo, para colecciones como la de Ivan (un MP3 por LP). El título y el artista
 * salen de las etiquetas del MP3 si OneDrive las tiene; si no, del nombre "Artista - Álbum.mp3".
 */
export function albumFromOneDriveFile(file: DriveItem): Album {
  const fromName = nameParts(file.name);
  const title = file.audio?.album || fromName.title;
  const artist = file.audio?.albumArtist || file.audio?.artist || fromName.artist || 'Desconocido';
  const album: Album = {
    id: newId(),
    title,
    artist,
    year: fromName.year,
    color: colorFor(title),
    tracks: [{ name: title, oneDriveId: file.id }],
    oneDrive: true,
    analyzed: !isMp3(file.name),
  };
  return applyCatalog(album, findInCatalog(title, artist, file.name));
}

export function deleteAlbumFiles(album: Album): void {
  if (Platform.OS === 'web' || album.builtIn) return;
  try {
    const dir = new Directory(Paths.document, 'discos', album.id);
    if (dir.exists) dir.delete();
  } catch {
    // Si no se puede borrar la carpeta, el disco igual desaparece de la estantería.
  }
}

/**
 * Curva de volumen del archivo de un disco (la que sale al buscar los silencios). Se guarda para
 * poder volver a separar las canciones con otra sensibilidad sin leer otra vez el archivo entero,
 * que en OneDrive sería descargarlo de nuevo. Medio dB de precisión: ~140 KB por hora de música.
 */
const levelsInMemory = new Map<string, { curve: Int16Array; duration: number }>();

export function saveLevels(albumId: string, curve: number[], duration: number): void {
  const packed = Int16Array.from(curve, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 2))));
  levelsInMemory.set(albumId, { curve: packed, duration });
  if (Platform.OS === 'web') return;
  try {
    const dir = new Directory(Paths.document, 'discos', albumId);
    dir.create({ intermediates: true, idempotent: true });
    const file = new File(dir, 'niveles.bin');
    if (file.exists) file.delete();
    file.create();
    const head = new Float64Array([duration]);
    const bytes = new Uint8Array(8 + packed.byteLength);
    bytes.set(new Uint8Array(head.buffer), 0);
    bytes.set(new Uint8Array(packed.buffer), 8);
    file.writeSync(bytes);
  } catch {
    // Sin la curva guardada, volver a separar leerá el archivo otra vez.
  }
}

export async function loadLevels(albumId: string): Promise<{ curve: number[]; duration: number } | null> {
  const unpack = (v: Int16Array) => Array.from(v, (x) => x / 2);
  const mem = levelsInMemory.get(albumId);
  if (mem) return { curve: unpack(mem.curve), duration: mem.duration };
  if (Platform.OS === 'web') return null;
  try {
    const file = new File(new Directory(Paths.document, 'discos', albumId), 'niveles.bin');
    if (!file.exists) return null;
    const bytes = await file.bytes();
    const copy = bytes.slice(); // alineado para leerlo como números
    const duration = new Float64Array(copy.buffer, 0, 1)[0];
    const curve = new Int16Array(copy.buffer, 8, (copy.byteLength - 8) >> 1);
    levelsInMemory.set(albumId, { curve, duration });
    return { curve: unpack(curve), duration };
  } catch {
    return null;
  }
}

/** Deja un disco ya separado como estaba al importarlo: un solo archivo, una sola pista. */
export function unsplitAlbum(album: Album): Album {
  const base = album.tracks[0];
  if (!base || album.tracks.length === 1) return album;
  const same = album.tracks.every((t) => fileKey(t) === fileKey(base));
  if (!same) return album; // canciones en archivos separados: no hay nada que volver a separar
  return { ...album, tracks: [{ name: album.title, source: base.source, oneDriveId: base.oneDriveId }], analyzed: false, titlesChecked: false };
}
