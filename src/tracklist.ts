import { WINDOW } from './audio/mp3Levels';
import { pickCandidate, simple } from './coverSearch';
import type { Side } from './types';

/**
 * Lista de canciones de un disco sacada de catálogos públicos (iTunes, Deezer y MusicBrainz,
 * sin clave). Sirve para poner el título de verdad a cada canción separada y, cuando los
 * silencios no bastan, para colocar los cortes con la duración de cada canción.
 */
export type Tracklist = { names: string[]; durations: number[]; sides?: Side[]; source?: string };

async function json(url: string, headers?: Record<string, string>): Promise<any> {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

const valid = (l: Tracklist | null): l is Tracklist => !!l && Array.isArray(l.names) && l.names.length > 1 && l.durations.every((d) => d > 0);

async function fromItunes(title: string, artist: string): Promise<Tracklist | null> {
  const term = encodeURIComponent(`${artist} ${title}`.trim());
  const data = await json(`https://itunes.apple.com/search?term=${term}&entity=album&limit=15`);
  const albums = (data?.results ?? []).map((r: any) => ({ id: r.collectionId, title: r.collectionName ?? '', artist: r.artistName ?? '' }));
  const hit = pickCandidate(albums, title, artist) as { id: number } | undefined;
  if (!hit?.id) return null;
  const songs = (await json(`https://itunes.apple.com/lookup?id=${hit.id}&entity=song&limit=200`))?.results ?? [];
  const tracks = songs
    .filter((r: any) => r.wrapperType === 'track' && r.kind !== 'music-video')
    .sort((a: any, b: any) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.trackNumber ?? 0) - (b.trackNumber ?? 0));
  return { names: tracks.map((t: any) => String(t.trackName ?? '')), durations: tracks.map((t: any) => (t.trackTimeMillis ?? 0) / 1000) };
}

async function fromDeezer(title: string, artist: string): Promise<Tracklist | null> {
  const q = encodeURIComponent(`${artist} ${title}`.trim());
  const data = await json(`https://api.deezer.com/search/album?q=${q}&limit=15`);
  const albums = (data?.data ?? []).map((r: any) => ({ id: r.id, title: r.title ?? '', artist: r.artist?.name ?? '' }));
  const hit = pickCandidate(albums, title, artist) as { id: number } | undefined;
  if (!hit?.id) return null;
  const tracks = (await json(`https://api.deezer.com/album/${hit.id}/tracks?limit=200`))?.data ?? [];
  return { names: tracks.map((t: any) => String(t.title ?? '')), durations: tracks.map((t: any) => Number(t.duration ?? 0)) };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * MusicBrainz: hasta tres ediciones que coincidan, primero las de vinilo (traen las caras A1,
 * A2… B1…). Pide no más de una consulta por segundo, o responde con error.
 */
async function fromMusicBrainz(title: string, artist: string): Promise<Tracklist[]> {
  const headers = { 'User-Agent': 'Surco/1.0 ( https://github.com/ivanovychzgz )', Accept: 'application/json' };
  const esc = (s: string) => s.replace(/["\\]/g, ' ');
  const q = encodeURIComponent(`release:"${esc(title)}"${artist && !/^desconocido$/i.test(artist) ? ` AND artist:"${esc(artist)}"` : ''}`);
  const data = await json(`https://musicbrainz.org/ws/2/release/?query=${q}&fmt=json&limit=25`, headers);
  const releases = (data?.releases ?? []).map((r: any) => ({
    id: r.id as string,
    title: r.title ?? '',
    artist: (r['artist-credit'] ?? []).map((c: any) => c.name).join(' '),
    vinyl: (r.media ?? []).some((m: any) => /vinyl/i.test(m.format ?? '')),
  }));
  const ok = releases.filter((r: any) => pickCandidate([r], title, artist));
  const chosen = [...ok.filter((r: any) => r.vinyl), ...ok.filter((r: any) => !r.vinyl)].slice(0, 3);
  const out: Tracklist[] = [];
  for (const hit of chosen) {
    await wait(1100);
    try {
      const rel = await json(`https://musicbrainz.org/ws/2/release/${hit.id}?inc=recordings&fmt=json`, headers);
      const tracks = (rel?.media ?? []).flatMap((m: any) => m.tracks ?? []);
      const sides = tracks.map((t: any) => String(t.number ?? '').charAt(0).toUpperCase());
      // Solo si es un LP de dos caras (A y B); con más discos, las caras se reparten por la mitad.
      const twoSides = sides.every((x: string) => x === 'A' || x === 'B') && sides.includes('B');
      out.push({
        names: tracks.map((t: any) => String(t.title ?? '')),
        durations: tracks.map((t: any) => (t.length ?? t.recording?.length ?? 0) / 1000),
        sides: twoSides ? (sides as Side[]) : undefined,
        source: 'MusicBrainz',
      });
    } catch {
      // Esa edición no responde: se prueba con la siguiente.
    }
  }
  return out;
}

/**
 * Busca la lista de canciones en todos los catálogos y devuelve todas las que encuentre (de
 * ediciones distintas: vinilo, CD, remasterizada…), para quedarse luego con la que encaje con
 * el archivo. 'offline' si ningún catálogo respondió (se vuelve a intentar más tarde).
 */
export async function findTracklists(title: string, artist: string): Promise<Tracklist[] | 'offline'> {
  if (!simple(title)) return [];
  let answered = false;
  const found: Tracklist[] = [];
  const sources: (() => Promise<Tracklist[]>)[] = [
    () => fromMusicBrainz(title, artist),
    async () => [{ ...(await fromItunes(title, artist)), source: 'iTunes' } as Tracklist],
    async () => [{ ...(await fromDeezer(title, artist)), source: 'Deezer' } as Tracklist],
  ];
  for (const source of sources) {
    try {
      const lists = await source();
      answered = true;
      found.push(...lists.filter((l) => valid(l)));
    } catch {
      // Sin conexión o el servicio no responde: se prueba con el siguiente.
    }
  }
  return answered ? found : 'offline';
}

export type Fit = { starts: number[]; names: string[]; sides?: Side[] };

/**
 * Junta la lista de canciones con el archivo:
 * 1. Si los silencios dieron tantas canciones como tiene la lista, se usan esos cortes y sus títulos.
 * 2. Si no, y la lista dura lo mismo que el archivo, se colocan los cortes con la duración de cada
 *    canción, buscando el punto más silencioso cerca de donde debería acabar cada una.
 * Las ediciones digitales a veces añaden canciones extra al final: se prueban también sin ellas.
 */
export function fitTracklist(list: Tracklist, silenceStarts: number[], curve: number[] | null, duration: number): Fit | null {
  const total = (n: number) => list.durations.slice(0, n).reduce((a, b) => a + b, 0);
  // El vinilo deja huecos entre caras y al principio: se admite algo de margen.
  const fits = (n: number) => !duration || Math.abs(duration - total(n)) <= Math.max(25, duration * 0.04);
  const counts: number[] = [];
  for (let n = list.names.length; n >= 2; n--) if (n === list.names.length || (duration && fits(n))) counts.push(n);
  const pick = (n: number, starts: number[]): Fit => ({ starts, names: list.names.slice(0, n), sides: list.sides?.slice(0, n) });
  for (const n of counts) if (silenceStarts.length === n) return pick(n, silenceStarts);
  if (!curve || !curve.length || !duration) return null;
  for (const n of counts) {
    if (!fits(n)) continue;
    const starts = alignByDurations(curve, list.durations.slice(0, n));
    if (starts) return pick(n, starts);
  }
  return null;
}

/** Coloca cada corte en el punto más bajo de la curva cerca de donde la duración dice que va. */
function alignByDurations(curve: number[], durs: number[]): number[] | null {
  const sorted = [...curve].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const smooth = (i: number) => {
    // Media de ~0,5 s para no engancharse en un golpe suelto de silencio dentro de una canción.
    let s = 0;
    let c = 0;
    for (let k = i - 5; k <= i + 5; k++) if (k >= 0 && k < curve.length) (s += curve[k]), c++;
    return s / Math.max(1, c);
  };
  // La primera canción empieza cuando empieza a sonar algo.
  let first = curve.findIndex((v) => v > median - 30);
  if (first < 0) first = 0;
  const starts = [Math.max(0, Math.round((first * WINDOW - 0.3) * 10) / 10)];
  let quiet = 0;
  let prev = starts[0];
  const RANGE = 12; // segundos a cada lado
  for (let i = 0; i < durs.length - 1; i++) {
    const expected = prev + durs[i];
    const lo = Math.max(0, Math.round((expected - RANGE) / WINDOW));
    const hi = Math.min(curve.length - 1, Math.round((expected + RANGE) / WINDOW));
    if (lo >= hi) return null;
    let best = lo;
    for (let k = lo; k <= hi; k++) if (smooth(k) < smooth(best)) best = k;
    // Final del hueco: donde vuelve a sonar.
    let end = best;
    while (end < hi && curve[end] < median - 16) end++;
    if (smooth(best) < median - 12) quiet++;
    const t = Math.round((end * WINDOW - 0.3) * 10) / 10;
    starts.push(t);
    prev = t;
  }
  // Si casi ningún corte cae en un hueco de verdad, la lista no corresponde a este archivo.
  return quiet >= Math.ceil((durs.length - 1) * 0.6) ? starts : null;
}
