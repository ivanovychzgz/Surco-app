import * as DocumentPicker from 'expo-document-picker';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { enrichAlbum, needsSplit, needsWork } from './src/analyze';
import { readId3, type Id3 } from './src/audio/id3';
import { readerForUri } from './src/audio/reader';
import { CoverViewer } from './src/components/CoverViewer';
import { Crate, CRATE_RATIO } from './src/components/Crate';
import { ImportModal } from './src/components/ImportModal';
import { MenuSheet } from './src/components/MenuSheet';
import { NowPlaying } from './src/components/NowPlaying';
import { OneDriveModal } from './src/components/OneDriveModal';
import { Turntable, TURNTABLE_RATIO } from './src/components/Turntable';
import { attachLyrics, createAlbum, deleteAlbumFiles, demoAlbum, isAudioName, loadAlbums, nameParts, saveAlbums, type PickedFile } from './src/library';
import { isLyricsFile } from './src/lyrics';
import { downloadText, type DriveItem } from './src/onedrive/graph';
import type { Album } from './src/types';
import { useVinylPlayer } from './src/useVinylPlayer';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const NOW_H = 84;

/**
 * Pantalla única pensada para el móvil: el tocadiscos arriba, a lo ancho, y debajo la caja
 * de metal con los discos, tan grande como quepa. Entre los dos, lo que suena y el menú.
 */
function Main() {
  const vinyl = useVinylPlayer();
  const [area, setArea] = useState({ w: 0, h: 0 });

  const [imported, setImported] = useState<Album[]>([]);
  const [front, setFront] = useState(0);
  const [pending, setPending] = useState<{ files: PickedFile[]; tag: Id3; title: string; artist: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [showOneDrive, setShowOneDrive] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [viewing, setViewing] = useState<Album | null>(null);
  const [work, setWork] = useState<string | null>(null);
  /** Discos de OneDrive que el usuario ha abierto o puesto: solo esos se descargan para separarlos. */
  const [wanted, setWanted] = useState<Set<string>>(new Set());
  const failed = useRef(new Set<string>());
  const want = (id: string) =>
    setWanted((w) => {
      if (w.has(id)) return w;
      failed.current.delete(id); // al abrir la portada se vuelve a intentar lo que faltara
      return new Set(w).add(id);
    });

  const albums = useMemo(() => [demoAlbum, ...imported], [imported]);
  // La caja empieza por el disco de delante y da la vuelta.
  const crateAlbums = useMemo(() => {
    const i = albums.length ? front % albums.length : 0;
    return [...albums.slice(i), ...albums.slice(0, i)];
  }, [albums, front]);
  const oneDriveIds = useMemo(
    () => new Set(imported.flatMap((a) => a.tracks.map((t) => t.oneDriveId).filter((id): id is string => !!id))),
    [imported],
  );

  useEffect(() => {
    loadAlbums().then((list) => {
      setImported(list);
      // Con discos propios, la caja empieza por ellos y no por el de prueba.
      if (list.length) setFront(1);
    });
  }, []);

  const importedRef = useRef(imported);
  importedRef.current = imported;
  const update = useCallback(
    async (next: Album[]) => {
      importedRef.current = next;
      setImported(next);
      await saveAlbums(next);
    },
    [],
  );

  // Portadas y canciones: se sacan de los archivos de uno en uno, sin bloquear la app.
  const working = useRef(false);
  useEffect(() => {
    if (working.current) return;
    const allow = (a: Album) => !a.oneDrive || wanted.has(a.id);
    const todo = imported.find((a) => !failed.current.has(a.id) && needsWork(a, allow(a)));
    if (!todo) return;
    working.current = true;
    const splitting = needsSplit(todo) && allow(todo);
    const mark = (a: Album) => importedRef.current.map((x) => (x.id === a.id ? a : x));
    if (splitting) update(mark({ ...todo, note: 'Buscando las canciones en tu archivo…' }));
    (async () => {
      try {
        const done = await enrichAlbum(todo, splitting, (p) => setWork(`Buscando los silencios entre canciones de «${todo.title}»… ${Math.round(p * 100)} %`));
        // Lo que no se pudo completar ahora (sin conexión, archivo ilegible) se reintenta al volver a abrir la app.
        if (needsWork(done, allow(done))) failed.current.add(todo.id);
        await update(mark(done));
        vinyl.refreshAlbum(done);
        if (splitting) {
          const n = done.tracks.length;
          setWork(n > 1 ? `«${done.title}»: ${n} canciones separadas.` : `«${done.title}»: sin silencios claros, suena como disco completo.`);
        }
      } catch (e) {
        // Sin conexión o archivo ilegible: se deja como está y se reintenta la próxima vez que se abra la app.
        failed.current.add(todo.id);
        await update(mark({ ...todo, note: undefined }));
        setWork(`No se pudo leer «${todo.title}»: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        working.current = false;
        // Por si quedan más discos pendientes: vuelve a mirar la lista.
        setImported((list) => [...list]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imported, wanted]);

  const showAtFront = (added: Album[], list: Album[]) => {
    const idx = list.findIndex((a) => a.id === added[0]?.id);
    if (idx >= 0) setFront(idx + 1); // +1: el disco de prueba va primero
  };

  const pickFiles = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
    if (res.canceled || res.assets.length === 0) return;
    const files = res.assets.map((a) => ({ uri: a.uri, name: a.name }));
    const audio = files.filter((f) => isAudioName(f.name));
    if (!audio.length) {
      Alert.alert('No hay canciones', 'Elige al menos un archivo de audio (MP3). Las letras .lrc o .txt van junto a las canciones.');
      return;
    }
    // Título y artista: de la etiqueta del MP3 o, si no tiene, del nombre del archivo.
    let tag: Id3 = {};
    try {
      const r = await readerForUri(audio[0].uri);
      tag = await readId3(r.read);
      r.close();
    } catch {}
    const fromName = nameParts(audio[0].name);
    setPending({
      files,
      tag,
      title: tag.album || (audio.length === 1 ? fromName.title : '') || `Mi disco ${imported.length + 1}`,
      artist: tag.artist || fromName.artist || '',
    });
  };

  const saveImport = async (title: string, artist: string) => {
    if (!pending) return;
    setSaving(true);
    try {
      const album = await createAlbum(pending.files, title, artist, pending.tag);
      const next = [...importedRef.current, album];
      await update(next);
      setPending(null);
      showAtFront([album], next);
    } catch (e) {
      Alert.alert('No se pudo importar', String(e));
    } finally {
      setSaving(false);
    }
  };

  const addFromOneDrive = async (added: Album[], lyricItems: DriveItem[]) => {
    let withLyrics = added;
    if (lyricItems.length) {
      const texts = await Promise.all(lyricItems.map(async (f) => ({ name: f.name, text: await downloadText(f.id).catch(() => '') })));
      withLyrics = added.map((a) => attachLyrics(a, texts.filter((t) => t.text)));
    }
    const next = [...importedRef.current, ...withLyrics];
    await update(next);
    showAtFront(withLyrics, next);
    if (added.length === 1) setShowOneDrive(false);
  };

  const confirmDelete = (album: Album) => {
    if (album.builtIn) return;
    const remove = async () => {
      if (vinyl.album?.id === album.id) vinyl.loadAlbum(null);
      deleteAlbumFiles(album);
      await update(importedRef.current.filter((a) => a.id !== album.id));
    };
    if (Platform.OS === 'web') {
      remove();
      return;
    }
    Alert.alert('Quitar disco', `¿Quitar «${album.title}» de la caja?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar', style: 'destructive', onPress: remove },
    ]);
  };

  const openCover = (album: Album) => {
    want(album.id);
    setViewing(album);
  };

  const playFromCover = (album: Album, index: number) => {
    setViewing(null);
    // Siempre la versión más reciente del disco (pudo separarse mientras se miraba).
    const fresh = albums.find((a) => a.id === album.id) ?? album;
    vinyl.playTrack(fresh, index);
  };

  const hint = vinyl.loadError
    ? vinyl.loadError
    : vinyl.buffering
      ? 'Cargando desde OneDrive…'
      : !vinyl.album
        ? 'Toca un disco de la caja y elige una canción en la contraportada'
        : vinyl.sideEnded
          ? vinyl.hasOtherSide
            ? `Fin de la cara ${vinyl.side}. Dale la vuelta.`
            : 'Fin del disco'
          : vinyl.needleDown
            ? 'Desliza el disco para cambiar de canción'
            : 'Arrastra el brazo hasta el disco o gira la perilla';

  // Tamaños: el tocadiscos a lo ancho y la caja con el alto que quede (al menos un 60 % del ancho).
  const { w, h } = area;
  let ttW = Math.min(w - 12, 640);
  let crateH = h - ttW * TURNTABLE_RATIO - NOW_H;
  const minCrateW = Math.min(w * 0.6, 420);
  if (crateH / CRATE_RATIO < minCrateW) {
    crateH = minCrateW * CRATE_RATIO;
    ttW = Math.max(180, (h - NOW_H - crateH) / TURNTABLE_RATIO);
  }
  const crateW = Math.min(w, crateH / CRATE_RATIO);

  const onLayout = (e: LayoutChangeEvent) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.stage} onLayout={onLayout}>
        {w > 0 && (
          <>
            <Turntable
              width={ttW}
              album={vinyl.album}
              needleDown={vinyl.needleDown}
              sideProgress={vinyl.sideProgress}
              rpm={vinyl.rpm}
              onDrop={vinyl.dropNeedle}
              onLift={vinyl.liftNeedle}
              onSkip={vinyl.skip}
              onRpm={vinyl.setRpm}
            />
            <View style={{ width: Math.min(w, 640), height: NOW_H }}>
              <NowPlaying
                title={vinyl.track ? (vinyl.album && vinyl.album.tracks.length === 1 ? vinyl.album.title : vinyl.track.name) : 'Surco'}
                meta={
                  vinyl.album
                    ? `Cara ${vinyl.side} · ${vinyl.trackIndex + 1}/${vinyl.tracks.length} · ${fmt(vinyl.currentTime)}${vinyl.duration ? ` / ${fmt(vinyl.duration)}` : ''}`
                    : 'tu música, en vinilo'
                }
                hint={hint}
                track={vinyl.track}
                needleDown={vinyl.needleDown}
                time={vinyl.currentTime}
                duration={vinyl.duration}
                flipLabel={vinyl.album && vinyl.hasOtherSide ? `Cara ${vinyl.side === 'A' ? 'B' : 'A'}` : null}
                flipHighlight={vinyl.sideEnded}
                onFlip={vinyl.flip}
                onMenu={() => setShowMenu(true)}
              />
            </View>
            <Crate
              albums={crateAlbums}
              width={crateW}
              onNext={() => setFront((i) => (i + 1) % Math.max(1, albums.length))}
              onOpen={openCover}
              onLongPress={confirmDelete}
            />
          </>
        )}
      </View>

      <CoverViewer
        album={viewing ? (albums.find((a) => a.id === viewing.id) ?? viewing) : null}
        playingIndex={viewing && vinyl.album?.id === viewing.id && vinyl.needleDown ? vinyl.albumIndex : -1}
        onPlay={playFromCover}
        onClose={() => setViewing(null)}
      />

      <MenuSheet
        visible={showMenu}
        front={crateAlbums[0] ?? null}
        status={work}
        ambience={vinyl.ambience}
        onAmbience={vinyl.setAmbience}
        onImport={pickFiles}
        onOneDrive={() => setShowOneDrive(true)}
        onRemove={confirmDelete}
        onClose={() => setShowMenu(false)}
      />

      <OneDriveModal visible={showOneDrive} existingIds={oneDriveIds} onClose={() => setShowOneDrive(false)} onAdd={addFromOneDrive} />

      <ImportModal
        visible={!!pending}
        fileCount={pending?.files.filter((f) => isAudioName(f.name)).length ?? 0}
        lyricCount={pending?.files.filter((f) => isLyricsFile(f.name)).length ?? 0}
        suggestedTitle={pending?.title ?? ''}
        suggestedArtist={pending?.artist ?? ''}
        busy={saving}
        onCancel={() => setPending(null)}
        onSave={saveImport}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#dcdfe3' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 },
});
