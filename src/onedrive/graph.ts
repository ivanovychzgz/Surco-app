import { getAccessToken } from './auth';

const GRAPH = 'https://graph.microsoft.com/v1.0';

export type DriveItem = {
  id: string;
  name: string;
  size?: number;
  folder?: { childCount: number };
  file?: { mimeType?: string };
  /** Etiquetas del MP3 que OneDrive lee por su cuenta (no siempre están). */
  audio?: { album?: string; albumArtist?: string; artist?: string; title?: string; track?: number; duration?: number };
};

const AUDIO_EXT = /\.(mp3|m4a|aac|flac|wav|ogg|opus|wma)$/i;
export const isAudio = (item: DriveItem) => !!item.file && (AUDIO_EXT.test(item.name) || !!item.file.mimeType?.startsWith('audio/'));
/** Archivos de letra (.lrc con tiempos o .txt) que pueden acompañar a las canciones. */
export const isLyricsItem = (item: DriveItem) => !!item.file && /\.(lrc|txt)$/i.test(item.name);

async function graphGet<T>(url: string): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(url.startsWith('http') ? url : `${GRAPH}${url}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const body = await res.json();
      msg = body?.error?.message ?? msg;
    } catch {}
    throw new Error(`OneDrive respondió con un error: ${msg}`);
  }
  return res.json() as Promise<T>;
}

const SELECT = '$select=id,name,size,folder,file,audio&$top=200';

/** Contenido de una carpeta (null = raíz de OneDrive): primero carpetas y luego archivos, por nombre. */
export async function listFolder(folderId: string | null): Promise<DriveItem[]> {
  const path = folderId ? `/me/drive/items/${folderId}/children` : '/me/drive/root/children';
  let url: string | undefined = `${path}?${SELECT}`;
  const items: DriveItem[] = [];
  while (url) {
    const page: { value: DriveItem[]; '@odata.nextLink'?: string } = await graphGet(url);
    items.push(...page.value);
    url = page['@odata.nextLink'];
  }
  return items
    .filter((i) => i.folder || isAudio(i) || isLyricsItem(i))
    .sort((a, b) => (a.folder ? 0 : 1) - (b.folder ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Lo que necesita el reproductor (o fetch) para abrir un archivo de OneDrive. */
export type StreamSource = { uri: string; headers?: Record<string, string> };

/**
 * Enlace para abrir el archivo. Primero el enlace de descarga temporal (dura aprox. una hora y
 * no necesita token). A veces OneDrive no lo incluye en la respuesta: entonces se usa la
 * dirección /content de Graph con el token, que redirige al archivo. Se pide justo antes de
 * reproducir y no se guarda.
 */
export async function getStreamSource(itemId: string): Promise<StreamSource> {
  try {
    const item = await graphGet<{ '@microsoft.graph.downloadUrl'?: string }>(`/me/drive/items/${itemId}`);
    const url = item['@microsoft.graph.downloadUrl'];
    if (url) return { uri: url };
  } catch {
    // Se prueba con /content.
  }
  const token = await getAccessToken();
  return { uri: `${GRAPH}/me/drive/items/${itemId}/content`, headers: { Authorization: `Bearer ${token}` } };
}

/** Texto de un archivo pequeño de OneDrive (una letra .lrc o .txt). */
export async function downloadText(itemId: string): Promise<string> {
  const src = await getStreamSource(itemId);
  const res = await fetch(src.uri, { headers: src.headers });
  if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status})`);
  return res.text();
}
