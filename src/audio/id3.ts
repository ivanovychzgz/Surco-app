import type { ReadRange } from './mp3Levels';
import { latin1, utf16, utf8 } from './text';

export type Id3 = {
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  lyrics?: string;
  picture?: { mime: string; data: Uint8Array };
};

function decodeText(a: Uint8Array, enc: number): string {
  if (enc === 0) return latin1(a);
  if (enc === 3) return utf8(a);
  if (enc === 2) return utf16(a, true);
  return utf16(a.subarray(2), a[0] === 0xfe); // UTF-16 con marca de orden de bytes
}

const tidy = (s: string) => s.replace(/\u0000+$/, '').split('\u0000')[0].trim();

/** Salta un texto terminado en cero (de 1 o 2 bytes según la codificación). */
function skipString(d: Uint8Array, q: number, enc: number): number {
  if (enc === 1 || enc === 2) {
    while (q + 1 < d.length && (d[q] || d[q + 1])) q += 2;
    return q + 2;
  }
  while (q < d.length && d[q]) q++;
  return q + 1;
}

/** Lee la etiqueta ID3v2 de un MP3: título, artista, álbum, año, letra y portada. */
export async function readId3(read: ReadRange): Promise<Id3> {
  const out: Id3 = {};
  try {
    const head = await read(0, 10);
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return out; // "ID3"
    const ver = head[3];
    const size = (head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9];
    if (size > 20 * 1024 * 1024) return out;
    const b = await read(10, size);
    let p = 0;
    while (p + 10 <= b.length) {
      const id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const sz =
        ver >= 4
          ? (b[p + 4] << 21) | (b[p + 5] << 14) | (b[p + 6] << 7) | b[p + 7]
          : ((b[p + 4] << 24) | (b[p + 5] << 16) | (b[p + 6] << 8) | b[p + 7]) >>> 0;
      const d = b.subarray(p + 10, p + 10 + sz);
      p += 10 + sz;
      if (!sz) continue;
      const text = () => tidy(decodeText(d.subarray(1), d[0]));
      if (id === 'TIT2') out.title = text();
      else if (id === 'TPE1') out.artist = text();
      else if (id === 'TALB') out.album = text();
      else if (id === 'TYER' || id === 'TDRC') out.year = text().slice(0, 4);
      else if (id === 'USLT' && !out.lyrics) {
        const enc = d[0];
        const q = skipString(d, 4, enc);
        out.lyrics = decodeText(d.subarray(q), enc === 1 && !(d[q] === 0xff || d[q] === 0xfe) ? 2 : enc);
      } else if (id === 'APIC' && !out.picture) {
        const enc = d[0];
        let q = 1;
        while (q < d.length && d[q]) q++;
        const mime = decodeText(d.subarray(1, q), 0) || 'image/jpeg';
        q += 2; // cero final del tipo MIME y tipo de imagen
        q = skipString(d, q, enc);
        out.picture = { mime: mime.includes('/') ? mime : `image/${mime}`, data: d.slice(q) };
      }
    }
  } catch {
    // Etiqueta dañada: se usa lo que se haya podido leer.
  }
  return out;
}
