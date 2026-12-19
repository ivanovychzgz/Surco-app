import type { AudioSource } from 'expo-audio';

export type Side = 'A' | 'B';

export type Track = {
  name: string;
  /** Audio local o incluido en la app. Las pistas de OneDrive no lo llevan: se pide un enlace al reproducir. */
  source?: AudioSource;
  /** Id del archivo en OneDrive (Microsoft Graph). */
  oneDriveId?: string;
  /**
   * Segundo en que empieza la canción dentro de su archivo. Lo llevan las canciones de un disco
   * que está entero en un solo MP3 (separadas por los silencios o por el catálogo).
   */
  start?: number;
  /** Cara del LP. Si ninguna pista la lleva, la cara A es la primera mitad. */
  side?: Side;
  /** Letra (.lrc con tiempos o .txt sin ellos) que el usuario tiene junto a sus canciones. */
  lyrics?: string;
};

export type Album = {
  id: string;
  title: string;
  artist: string;
  year?: string;
  /** Color de la etiqueta y de la funda, generado a partir del título. */
  color: string;
  /** Portada: la que trae el MP3 (guardada en la app) o ninguna, y entonces se dibuja una. */
  cover?: string;
  tracks: Track[];
  builtIn?: boolean;
  /** El audio está en OneDrive y se reproduce por streaming. */
  oneDrive?: boolean;
  /** Duración total del archivo, cuando el disco entero está en un solo MP3. */
  duration?: number;
  /** Ya se buscó la portada dentro del MP3. */
  coverChecked?: boolean;
  /** Ya se buscó la portada en internet (cuando el MP3 no traía ninguna). */
  coverSearched?: boolean;
  /** Ya se buscaron los silencios entre canciones (con o sin éxito). */
  analyzed?: boolean;
  /** Ya se leyó el archivo entero con esta versión (la curva de volumen debería estar guardada). */
  levelsRead?: boolean;
  /** Ya se buscaron en internet los títulos de las canciones (con o sin éxito). */
  titlesChecked?: boolean;
  /** Aviso para la contraportada, por ejemplo "Buscando las canciones…". */
  note?: string;
};

/** Intensidad del "sonido de vinilo": 0 apagado, 3 fuerte. */
export type Ambience = 0 | 1 | 2 | 3;

export type Rpm = 33 | 45;
