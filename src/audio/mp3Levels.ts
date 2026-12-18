/**
 * Curva de volumen de un MP3 sin decodificarlo.
 *
 * El móvil no trae un decodificador de audio que podamos usar desde JavaScript, pero cada
 * trama MP3 guarda en su "side info" la ganancia global con la que se codificó (cada paso son
 * 1,5 dB) y cuántos valores de frecuencia lleva. En un silencio la trama va casi vacía o con
 * una ganancia muy baja. Con eso basta para encontrar los huecos entre canciones de un disco
 * entero en un solo archivo, leyendo el archivo a trozos (sirve también para archivos de 1 h).
 */

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Duración de cada muestra de la curva, en segundos. */
export const WINDOW = 0.05;
/** Valor que se usa para una trama vacía (silencio digital). */
const EMPTY_DB = -150;

export type ReadRange = (offset: number, length: number) => Promise<Uint8Array>;

class Bits {
  private pos: number;
  private b: Uint8Array;
  constructor(b: Uint8Array, start: number) {
    this.b = b;
    this.pos = start * 8;
  }
  read(n: number): number {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const byte = this.b[this.pos >> 3] ?? 0;
      v = (v << 1) | ((byte >> (7 - (this.pos & 7))) & 1);
      this.pos++;
    }
    return v;
  }
  skip(n: number) {
    this.pos += n;
  }
}

/** Nivel aproximado (en "dB" relativos) de una trama: el más alto de sus gránulos y canales. */
function frameLevel(b: Uint8Array, p: number, version: number, mono: boolean, crc: boolean): number {
  const bits = new Bits(b, p + 4 + (crc ? 2 : 0));
  const ch = mono ? 1 : 2;
  const mpeg1 = version === 3;
  let best = EMPTY_DB;
  if (mpeg1) {
    bits.skip(9 + (mono ? 5 : 3) + 4 * ch);
  } else {
    bits.skip(8 + (mono ? 1 : 2));
  }
  const granules = mpeg1 ? 2 : 1;
  for (let g = 0; g < granules; g++) {
    for (let c = 0; c < ch; c++) {
      const part23 = bits.read(12);
      const bigValues = bits.read(9);
      const gain = bits.read(8);
      bits.skip(mpeg1 ? 4 : 9); // scalefac_compress
      const switching = bits.read(1);
      bits.skip(switching ? 2 + 1 + 10 + 9 : 15 + 4 + 3);
      bits.skip(mpeg1 ? 3 : 2); // preflag (solo MPEG1), scalefac_scale, count1table_select
      if (part23 > 0 && bigValues > 0) best = Math.max(best, 1.5 * (gain - 210) + Math.log2(bigValues + 1) * 3);
    }
  }
  return best;
}

/**
 * Lee el archivo entero a trozos y devuelve la curva de volumen (una muestra cada 50 ms)
 * y la duración en segundos.
 */
export async function mp3Levels(
  read: ReadRange,
  size: number,
  onProgress?: (p: number) => void,
  /** Tamaño de cada lectura. Por internet conviene más grande: menos peticiones. */
  CHUNK = 1024 * 1024,
): Promise<{ curve: number[]; duration: number }> {
  let offset = 0;
  // Salta la etiqueta ID3v2 del principio (portada, letra...).
  const head = await read(0, 10);
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    offset = 10 + ((head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9]);
  }
  const curve: number[] = [];
  let t = 0;
  let acc = EMPTY_DB;
  let accT = 0;
  let carry = new Uint8Array(0);
  while (offset < size) {
    const chunk = await read(offset, Math.min(CHUNK, size - offset));
    if (chunk.length === 0) break;
    offset += chunk.length;
    const b = new Uint8Array(carry.length + chunk.length);
    b.set(carry);
    b.set(chunk, carry.length);
    let p = 0;
    while (p + 40 <= b.length) {
      if (b[p] !== 0xff || (b[p + 1] & 0xe0) !== 0xe0) {
        p++;
        continue;
      }
      const version = (b[p + 1] >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
      const layer = (b[p + 1] >> 1) & 3; // 1 = Layer III
      const crc = (b[p + 1] & 1) === 0;
      const brIdx = b[p + 2] >> 4;
      const srIdx = (b[p + 2] >> 2) & 3;
      const pad = (b[p + 2] >> 1) & 1;
      const mono = b[p + 3] >> 6 === 3;
      if (version === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) {
        p++;
        continue;
      }
      const rate = RATES[version][srIdx];
      const kbps = (version === 3 ? BITRATES_V1 : BITRATES_V2)[brIdx];
      const samples = version === 3 ? 1152 : 576;
      const len = Math.floor(((samples / 8) * kbps * 1000) / rate) + pad;
      if (p + len > b.length) break; // la trama sigue en el siguiente trozo
      // Comprueba que detrás viene otra trama, para no confundir datos con una cabecera.
      if (p + len + 1 < b.length && (b[p + len] !== 0xff || (b[p + len + 1] & 0xe0) !== 0xe0)) {
        p++;
        continue;
      }
      acc = Math.max(acc, frameLevel(b, p, version, mono, crc));
      const dur = samples / rate;
      t += dur;
      accT += dur;
      while (accT >= WINDOW) {
        curve.push(acc);
        accT -= WINDOW;
        if (accT < WINDOW) acc = EMPTY_DB;
      }
      p += len;
    }
    carry = b.slice(p);
    onProgress?.(Math.min(1, offset / size));
  }
  return { curve, duration: t };
}

/**
 * Cuánto corta la separación. "Normal" sirve para casi todos los discos; "menos" evita trocear
 * canciones con pausas o finales falsos; "más" encuentra canciones enlazadas con huecos cortos.
 */
export type Sensitivity = 'menos' | 'normal' | 'mas';

type Rules = {
  /** Pares [dB por debajo del volumen normal, segundos mínimos de silencio], de más prudente a menos. */
  tries: [number, number][];
  /** Duración mínima de una canción, en segundos. */
  minTrack: number;
  /** Duración media mínima de las canciones encontradas, en segundos. */
  minAverage: number;
};

const RULES: Record<Sensitivity, Rules> = {
  menos: { tries: [[40, 1.2], [32, 1.2], [25, 1.5]], minTrack: 60, minAverage: 180 },
  normal: { tries: [[40, 0.5], [32, 0.5], [25, 0.6], [20, 0.7], [16, 0.8]], minTrack: 45, minAverage: 150 },
  mas: { tries: [[40, 0.3], [32, 0.35], [25, 0.4], [20, 0.5], [16, 0.6], [12, 0.8]], minTrack: 30, minAverage: 100 },
};

/** Busca huecos de silencio con un umbral dado. Devuelve el inicio (s) de cada canción. */
function cuts(curve: number[], threshold: number, minSilence: number, minTrack: number): number[] {
  const res = [0];
  let start = -1;
  const minN = Math.round(minSilence / WINDOW);
  for (let i = 0; i <= curve.length; i++) {
    const silent = i < curve.length && curve[i] < threshold;
    if (silent && start < 0) start = i;
    if (!silent && start >= 0) {
      if (i - start >= minN && start > 0 && i < curve.length) {
        const t = i * WINDOW - 0.3;
        if (t - res[res.length - 1] >= minTrack) res.push(Math.round(t * 10) / 10);
      }
      start = -1;
    }
  }
  // Una "canción" muy corta al final suele ser aplausos o el surco de salida.
  if (res.length > 1 && curve.length * WINDOW - res[res.length - 1] < minTrack) res.pop();
  return res;
}

/**
 * Prueba varios umbrales de silencio y se queda con el que encuentra más canciones
 * de duración normal. Con un solo corte en 0, no hay separación.
 */
export function splitBySilence(curve: ArrayLike<number>, sensitivity: Sensitivity = 'normal'): number[] {
  if (curve.length === 0) return [0];
  const list = Array.from(curve);
  const sorted = [...list].sort((x, y) => x - y);
  const median = sorted[Math.floor(sorted.length * 0.5)];
  const duration = list.length * WINDOW;
  const rules = RULES[sensitivity];
  let best = [0];
  for (const [below, silence] of rules.tries) {
    const c = cuts(list, median - below, silence, rules.minTrack);
    if (duration / c.length >= rules.minAverage && c.length > best.length) best = c;
  }
  return best;
}
