import { plain } from './catalog';

export type LyricLine = { t: number | null; text: string };
export type Lyrics = { synced: boolean; lines: LyricLine[] };

/** Lee un .lrc ("[01:23.45] texto") o un .txt sin tiempos. */
export function parseLyrics(raw: string): Lyrics {
  const lines: LyricLine[] = [];
  let synced = false;
  for (const row of raw.split(/\r?\n/)) {
    const tags = [...row.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
    const text = row.replace(/\[[^\]]*\]/g, '').trim();
    if (tags.length) {
      synced = true;
      for (const m of tags) lines.push({ t: Number(m[1]) * 60 + parseFloat(m[2].replace(':', '.')), text });
    } else if (text && !/^\[/.test(row)) {
      lines.push({ t: null, text });
    }
  }
  if (synced) return { synced, lines: lines.filter((l) => l.t != null).sort((a, b) => (a.t ?? 0) - (b.t ?? 0)) };
  return { synced, lines };
}

/**
 * Línea que toca en el segundo t de la canción. Un .txt no tiene tiempos: sus líneas se reparten
 * a lo largo de la canción, dejando un poco de margen al principio y al final.
 */
export function lineAt(l: Lyrics, t: number, duration: number): number {
  if (l.synced) {
    let j = -1;
    for (let q = 0; q < l.lines.length; q++) {
      if ((l.lines[q].t ?? 0) <= t) j = q;
      else break;
    }
    return j;
  }
  const d = duration > 0 ? duration : 240;
  return Math.min(l.lines.length - 1, Math.floor(((t - d * 0.08) / (d * 0.84)) * l.lines.length));
}

const key = (s: string) => plain(s).replace(/[^a-z0-9]+/g, '');

/**
 * Busca, entre los archivos de letra que el usuario eligió, el de cada canción: su nombre tiene
 * que contener el de la canción (y, si además lleva el del artista, mejor).
 */
export function matchLyrics(songs: string[], artist: string, files: { name: string; text: string }[]): (string | undefined)[] {
  const named = files.map((f) => ({ k: key(f.name.replace(/\.(lrc|txt)$/i, '')), text: f.text }));
  const a = key(artist);
  return songs.map((song) => {
    const s = key(song);
    if (!s || /^pista\d/.test(s)) return undefined;
    let best: string | undefined;
    let score = 0;
    for (const f of named) {
      if (!f.k.includes(s)) continue;
      const p = s.length + (a && f.k.includes(a) ? 50 : 0);
      if (p > score) {
        score = p;
        best = f.text;
      }
    }
    return best;
  });
}

export const isLyricsFile = (name: string) => /\.(lrc|txt)$/i.test(name);
