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
    let detail = '';
    try {
      const body = await res.json();
      detail = [body?.error?.code, body?.error?.message].filter(Boolean).join(': ');
    } catch {}
    const path = url.replace(GRAPH, '').split('?')[0];
    throw new Error(`OneDrive respondió ${res.status} en ${path}${detail ? ` (${detail})` : ''}`);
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
  type Item = { '@microsoft.graph.downloadUrl'?: string; remoteItem?: { id: string; parentReference?: { driveId?: string } } };
  let base = `/me/drive/items/${itemId}`;
  let firstError = '';
  try {
    let item = await graphGet<Item>(base);
    // Un archivo compartido contigo vive en otra unidad: se pide allí.
    const remote = item.remoteItem;
    if (!item['@microsoft.graph.downloadUrl'] && remote?.parentReference?.driveId) {
      base = `/drives/${remote.parentReference.driveId}/items/${remote.id}`;
      item = await graphGet<Item>(base);
    }
    const url = item['@microsoft.graph.downloadUrl'];
    if (url) return { uri: url };
    firstError = 'sin downloadUrl';
  } catch (e) {
    firstError = e instanceof Error ? e.message : String(e);
  }
  // Sin enlace temporal: /content con el token, que redirige al archivo. Se comprueba antes de
  // dárselo al reproductor para poder decir exactamente qué falla.
  const token = await getAccessToken();
  const uri = `${GRAPH}${base}/content`;
  const headers = { Authorization: `Bearer ${token}` };
  let status = 0;
  try {
    const probe = await fetch(uri, { headers: { ...headers, Range: 'bytes=0-15' } });
    status = probe.status;
    if (probe.ok) return { uri: probe.url && probe.url !== uri ? probe.url : uri, headers: probe.url && probe.url !== uri ? undefined : headers };
  } catch (e) {
    throw new Error(`No se pudo abrir el archivo de OneDrive. Enlace: ${firstError}. /content: ${e instanceof Error ? e.message : String(e)}`);
  }
  throw new Error(`No se pudo abrir el archivo de OneDrive. Enlace: ${firstError}. /content respondió ${status}.`);
}

/** Texto de un archivo pequeño de OneDrive (una letra .lrc o .txt). */
export async function downloadText(itemId: string): Promise<string> {
  const src = await getStreamSource(itemId);
  const res = await fetch(src.uri, { headers: src.headers });
  if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status})`);
  return res.text();
}
