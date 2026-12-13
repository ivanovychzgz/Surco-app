import type { AudioSource } from 'expo-audio';

export type Track = {
  name: string;
  source: AudioSource;
};

export type Album = {
  id: string;
  title: string;
  artist: string;
  /** Color de la etiqueta y de la funda, generado a partir del título. */
  color: string;
  tracks: Track[];
  builtIn?: boolean;
};

export type Side = 'A' | 'B';

/** Intensidad del "sonido de vinilo": 0 apagado, 3 fuerte. */
export type Ambience = 0 | 1 | 2 | 3;
