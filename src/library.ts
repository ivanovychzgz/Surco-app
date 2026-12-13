import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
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
  return name.replace(/\.[^.]+$/, '').replace(/^\s*\d+\s*[-_.)]?\s*/, '').trim() || name;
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

export function deleteAlbumFiles(album: Album): void {
  if (Platform.OS === 'web' || album.builtIn) return;
  try {
    const dir = new Directory(Paths.document, 'discos', album.id);
    if (dir.exists) dir.delete();
  } catch {
    // Si no se puede borrar la carpeta, el disco igual desaparece de la estantería.
  }
}
