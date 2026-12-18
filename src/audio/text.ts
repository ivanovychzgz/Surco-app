/**
 * Decodificadores de texto mínimos (UTF-8 y UTF-16) para las etiquetas de los MP3. No todos los
 * motores de JavaScript del móvil traen TextDecoder con todas las codificaciones.
 */
export function utf8(a: Uint8Array): string {
  let out = '';
  for (let i = 0; i < a.length; ) {
    const c = a[i++];
    let cp = c;
    if (c >= 0xf0 && i + 2 < a.length + 1) cp = ((c & 7) << 18) | ((a[i++] & 63) << 12) | ((a[i++] & 63) << 6) | (a[i++] & 63);
    else if (c >= 0xe0) cp = ((c & 15) << 12) | ((a[i++] & 63) << 6) | (a[i++] & 63);
    else if (c >= 0xc0) cp = ((c & 31) << 6) | (a[i++] & 63);
    out += String.fromCodePoint(cp || 0xfffd);
  }
  return out;
}

export function utf16(a: Uint8Array, bigEndian: boolean): string {
  let out = '';
  for (let i = 0; i + 1 < a.length; i += 2) out += String.fromCharCode(bigEndian ? (a[i] << 8) | a[i + 1] : a[i] | (a[i + 1] << 8));
  return out;
}

export const latin1 = (a: Uint8Array) => Array.from(a, (c) => String.fromCharCode(c)).join('');
