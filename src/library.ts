import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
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

/** Reparte las pistas en dos caras, como un LP: la cara A lleva la mitad (redondeando hacia arriba). */
export function sideTracks(album: Album, side: Side): Track[] {
  const half = Math.ceil(album.tracks.length / 2);
  return side === 'A' ? album.tracks.slice(0, half) : album.tracks.slice(half);
}

export async function loadAlbums(): Promise<Album[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Album[]) : [];
  } catch {
    return [];
  }
}

export async function saveAlbums(albums: Album[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(albums.filter((a) => !a.builtIn)));
}

export type PickedFile = { uri: string; name: string };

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
 * Crea un disco a partir de archivos elegidos por el usuario. En el móvil los copia
 * a la carpeta de documentos de la app para que no se pierdan cuando el sistema limpie la caché.
 */
export async function createAlbum(files: PickedFile[], title: string, artist: string): Promise<Album> {
  const id = `${Date.now()}`;
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  let tracks: Track[];
  if (Platform.OS === 'web') {
    tracks = sorted.map((f) => ({ name: trackNameFromFile(f.name), source: { uri: f.uri } }));
  } else {
    const dir = new Directory(Paths.document, 'discos', id);
    dir.create({ intermediates: true, idempotent: true });
    tracks = [];
    for (const f of sorted) {
      const src = new File(f.uri);
      await src.copy(dir);
      const copied = new File(dir, src.name);
      tracks.push({ name: trackNameFromFile(f.name), source: { uri: copied.uri } });
    }
  }
  const finalTitle = title.trim() || 'Disco sin título';
  return { id, title: finalTitle, artist: artist.trim() || 'Desconocido', color: colorFor(finalTitle), tracks };
}

/** "Artista - Álbum" → { artist, title }. Si no hay guion, todo es el título. */
export function splitArtistTitle(name: string): { artist?: string; title: string } {
  const base = name.replace(/\.[^.]+$/, '').trim();
  const m = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { title: base };
}

const newId = () => `od-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Un disco con varias canciones de OneDrive (por ejemplo, una carpeta con un álbum). */
export function albumFromOneDrive(files: DriveItem[], title: string, artist: string): Album {
  const sorted = [...files].sort(
    (a, b) => (a.audio?.track ?? 0) - (b.audio?.track ?? 0) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  const tracks: Track[] = sorted.map((f) => ({ name: f.audio?.title || trackNameFromFile(f.name), oneDriveId: f.id }));
  const finalTitle = title.trim() || 'Disco sin título';
  return { id: newId(), title: finalTitle, artist: artist.trim() || 'Desconocido', color: colorFor(finalTitle), tracks, oneDrive: true };
}

/**
 * Un disco por archivo, para colecciones como la de Ivan (un MP3 por LP). El título y el artista
 * salen de las etiquetas del MP3 si OneDrive las tiene; si no, del nombre "Artista - Álbum.mp3".
 */
export function albumFromOneDriveFile(file: DriveItem): Album {
  const fromName = splitArtistTitle(file.name);
  const title = file.audio?.album || fromName.title;
  const artist = file.audio?.albumArtist || file.audio?.artist || fromName.artist || 'Desconocido';
  return {
    id: newId(),
    title,
    artist,
    color: colorFor(title),
    tracks: [{ name: title, oneDriveId: file.id }],
    oneDrive: true,
  };
}

export function deleteAlbumFiles(album: Album): void {
  if (Platform.OS === 'web' || album.builtIn || album.oneDrive) return;
  try {
    const dir = new Directory(Paths.document, 'discos', album.id);
    if (dir.exists) dir.delete();
  } catch {
    // Si no se puede borrar la carpeta, el disco igual desaparece de la estantería.
  }
}
