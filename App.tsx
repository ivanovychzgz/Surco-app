import * as DocumentPicker from 'expo-document-picker';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { enrichAlbum, needsSplit, needsTitles, needsWork, resplitAlbum } from './src/analyze';
import type { Sensitivity } from './src/audio/mp3Levels';
import { readId3, type Id3 } from './src/audio/id3';
import { readerForUri } from './src/audio/reader';
import { CoverViewer } from './src/components/CoverViewer';
import { Crate, CRATE_RATIO } from './src/components/Crate';
import { ImportModal } from './src/components/ImportModal';
import { MenuSheet } from './src/components/MenuSheet';
import { NowPlaying } from './src/components/NowPlaying';
import { OneDriveModal } from './src/components/OneDriveModal';
import { Turntable, TURNTABLE_RATIO } from './src/components/Turntable';
import { attachLyrics, createAlbum, deleteAlbumFiles, demoAlbum, isAudioName, isGenericName, loadAlbums, nameParts, saveAlbums, type PickedFile } from './src/library';
import { isLyricsFile } from './src/lyrics';
import { downloadText, type DriveItem } from './src/onedrive/graph';
import type { Album } from './src/types';
import { useVinylPlayer } from './src/useVinylPlayer';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const NOW_H = 84;
const SENSITIVITY_KEY = 'surco.split.sensitivity';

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
  /** Discos que el usuario ha abierto: pasan los primeros en la cola de análisis. */
  const [wanted, setWanted] = useState<Set<string>>(new Set());
  const [sensitivity, setSensitivityState] = useState<Sensitivity>('normal');
  useEffect(() => {
    AsyncStorage.getItem(SENSITIVITY_KEY).then((v) => {
      if (v === 'menos' || v === 'normal' || v === 'mas') setSensitivityState(v);
    });
  }, []);
  const setSensitivity = (v: Sensitivity) => {
    setSensitivityState(v);
    AsyncStorage.setItem(SENSITIVITY_KEY, v).catch(() => {});
  };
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

  // Portadas y canciones: se sacan de los archivos de uno en uno, sin bloquear la app. Los discos
  // nuevos (del móvil o de OneDrive) se analizan nada más importarlos; los que el usuario abre
  // pasan delante. El resultado se guarda con el disco, así que no se repite.
  const working = useRef(false);
  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;
  useEffect(() => {
    if (working.current) return;
    const pending = imported.filter((a) => !failed.current.has(a.id) && needsWork(a));
    const todo = pending.find((a) => wanted.has(a.id)) ?? pending[0];
    if (!todo) return;
    working.current = true;
    const splitting = needsSplit(todo);
    const titling = !splitting && needsTitles(todo);
    if (titling) setWork(`Buscando los títulos de las canciones de «${todo.title}»…`);
    const left = pending.filter((a) => needsSplit(a)).length;
    const queue = left > 1 ? ` (quedan ${left})` : '';
    const mark = (a: Album) => importedRef.current.map((x) => (x.id === a.id ? a : x));
    if (splitting) update(mark({ ...todo, note: 'Buscando las canciones en tu archivo…' }));
    (async () => {
      try {
        const verb = todo.oneDrive ? 'Leyendo desde OneDrive' : 'Buscando los silencios entre canciones de';
        const done = await enrichAlbum(todo, sensitivityRef.current, (p) => setWork(`${verb} «${todo.title}»… ${Math.round(p * 100)} %${queue}`));
        // Lo que no se pudo completar ahora (sin conexión, archivo ilegible) se reintenta al volver a abrir la app.
        if (needsWork(done)) failed.current.add(todo.id);
        // Si mientras tanto se quitó el disco de la caja, no se vuelve a poner.
        if (importedRef.current.some((x) => x.id === done.id)) {
          await update(mark(done));
          vinyl.refreshAlbum(done);
        }
        const n = done.tracks.length;
        const named = n > 1 && !done.tracks.some((t) => isGenericName(t.name));
        if (splitting || titling) {
          setWork(
            n > 1
              ? `«${done.title}»: ${n} canciones${named ? ' con sus títulos' : ' separadas (no encontré sus títulos)'}.`
              : `«${done.title}»: sin silencios claros, suena como disco completo.`,
          );
        }
      } catch (e) {
        // Sin conexión o archivo ilegible: se deja como está y se reintenta la próxima vez que se abra la app.
        failed.current.add(todo.id);
        if (importedRef.current.some((x) => x.id === todo.id)) await update(mark({ ...todo, note: undefined }));
        setWork(`No se pudo leer «${todo.title}»: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        working.current = false;
        // Por si quedan más discos pendientes: vuelve a mirar la lista.
        setImported((list) => [...list]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imported, wanted]);

  /** Vuelve a separar un disco con la sensibilidad elegida (al instante si ya se leyó su archivo). */
  const resplit = async (album: Album) => {
    if (working.current && album.note?.startsWith('Buscando')) return; // ya se está analizando
    const next = await resplitAlbum(album, sensitivityRef.current);
    if (!next) {
      setWork(`«${album.title}» ya tiene cada canción en su propio archivo.`);
      return;
    }
    failed.current.delete(album.id);
    want(album.id);
    await update(importedRef.current.map((x) => (x.id === album.id ? next : x)));
    vinyl.refreshAlbum(next);
    if (next.analyzed) {
      const n = next.tracks.length;
      setWork(n > 1 ? `«${next.title}»: ${n} canciones.` : `«${next.title}»: sin silencios claros con esta sensibilidad.`);
    } else {
      setWork(`Volviendo a leer «${album.title}» para separar sus canciones…`);
    }
  };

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
          : vinyl.needleDown && !vinyl.running
            ? 'Disco parado. Pulsa la perilla y sigue desde aquí'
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
              running={vinyl.running}
              getSpeed={vinyl.getSpeed}
              sideProgress={vinyl.sideProgress}
              rpm={vinyl.rpm}
              onDrop={vinyl.dropNeedle}
              onLift={vinyl.liftNeedle}
              onToggle={vinyl.toggleMotor}
              onPitch={vinyl.setPitch}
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
              onPrev={() => setFront((i) => (i - 1 + Math.max(1, albums.length)) % Math.max(1, albums.length))}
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
        sensitivity={sensitivity}
        onSensitivity={setSensitivity}
        onResplit={resplit}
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
