import type { AudioSource } from 'expo-audio';

export type Track = {
  name: string;
  /** Audio local o incluido en la app. Las pistas de OneDrive no lo llevan: se pide un enlace al reproducir. */
  source?: AudioSource;
  /** Id del archivo en OneDrive (Microsoft Graph). */
  oneDriveId?: string;
};

export type Album = {
  id: string;
  title: string;
  artist: string;
  /** Color de la etiqueta y de la funda, generado a partir del título. */
  color: string;
  tracks: Track[];
  builtIn?: boolean;
  /** El audio está en OneDrive y se reproduce por streaming. */
  oneDrive?: boolean;
};

export type Side = 'A' | 'B';

/** Intensidad del "sonido de vinilo": 0 apagado, 3 fuerte. */
export type Ambience = 0 | 1 | 2 | 3;
