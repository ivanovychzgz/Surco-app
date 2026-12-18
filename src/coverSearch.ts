import { plain } from './catalog';

export type Picture = { mime: string; data: Uint8Array };

/** Nombre reducido para comparar: sin acentos, signos ni coletillas como "(Remastered)" o "[Deluxe]". */
export const simple = (s: string) =>
  plain(s)
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(remaster(ed)?|deluxe|edition|expanded|version|full album|lp|hq|hd|\d{4})\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '')
    .trim();

const sameName = (a: string, b: string) => {
  const x = simple(a);
  const y = simple(b);
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))));
};

/** Número de volumen al final del título ("... I", "... II", "Vol. 2"), para no mezclar volúmenes. */
const volume = (s: string) => simple(s).match(/\b(i{1,3}|iv|v|vi|\d)$/)?.[1] ?? '';

type Candidate = { title: string; artist: string; image: string };

/** Elige el resultado cuyo título y artista coinciden con el disco; si no hay ninguno, nada. */
export function pickCandidate<T extends { title: string; artist: string }>(list: T[], title: string, artist: string): T | undefined {
  const knownArtist = !!artist && !/^desconocido$/i.test(artist.trim());
  const exact = (c: T) => simple(c.title) === simple(title);
  if (!knownArtist) return list.find(exact); // sin artista fiable solo vale el título exacto
  const byArtist = list.filter((c) => sameName(c.artist, artist));
  // Primero el título exacto, para no confundir "Use Your Illusion I" con "II".
  return byArtist.find(exact) ?? byArtist.find((c) => sameName(c.title, title) && volume(c.title) === volume(title));
}

async function json(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function fromItunes(title: string, artist: string): Promise<Candidate[]> {
  const term = encodeURIComponent(`${artist} ${title}`.trim());
  const data = await json(`https://itunes.apple.com/search?term=${term}&entity=album&limit=15`);
  return (data?.results ?? [])
    .filter((r: any) => r.artworkUrl100)
    .map((r: any) => ({
      title: r.collectionName ?? '',
      artist: r.artistName ?? '',
      image: String(r.artworkUrl100).replace(/\/\d+x\d+bb\./, '/600x600bb.'),
    }));
}

async function fromDeezer(title: string, artist: string): Promise<Candidate[]> {
  const q = encodeURIComponent(`${artist} ${title}`.trim());
  const data = await json(`https://api.deezer.com/search/album?q=${q}&limit=15`);
  return (data?.data ?? [])
    .filter((r: any) => r.cover_xl || r.cover_big)
    .map((r: any) => ({ title: r.title ?? '', artist: r.artist?.name ?? '', image: r.cover_xl ?? r.cover_big }));
}

/**
 * Busca la portada de un disco en internet (catálogos públicos de iTunes y Deezer) cuando el
 * archivo no trae ninguna. Solo acepta un resultado cuyo título y artista coincidan.
 */
export async function findCoverOnline(title: string, artist: string): Promise<Picture | undefined> {
  if (!simple(title)) return undefined;
  for (const source of [fromItunes, fromDeezer]) {
    try {
      const hit = pickCandidate(await source(title, artist), title, artist);
      if (!hit) continue;
      const res = await fetch(hit.image);
      if (!res.ok) continue;
      const data = new Uint8Array(await res.arrayBuffer());
      if (data.length < 1000) continue;
      return { mime: res.headers.get('content-type')?.split(';')[0] || 'image/jpeg', data };
    } catch {
      // Sin conexión o el servicio no responde: se prueba con el siguiente.
    }
  }
  return undefined;
}
