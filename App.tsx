import * as DocumentPicker from 'expo-document-picker';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AmbienceControl } from './src/components/AmbienceControl';
import { Crate } from './src/components/Crate';
import { ImportModal } from './src/components/ImportModal';
import { OneDriveModal } from './src/components/OneDriveModal';
import { Turntable } from './src/components/Turntable';
import { createAlbum, deleteAlbumFiles, demoAlbum, loadAlbums, saveAlbums, type PickedFile } from './src/library';
import { colors } from './src/theme';
import type { Album } from './src/types';
import { useVinylPlayer } from './src/useVinylPlayer';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function Main() {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 32, 440);
  const vinyl = useVinylPlayer();

  const [imported, setImported] = useState<Album[]>([]);
  const [pending, setPending] = useState<PickedFile[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [showOneDrive, setShowOneDrive] = useState(false);
  const albums = useMemo(() => [demoAlbum, ...imported], [imported]);
  const oneDriveIds = useMemo(
    () => new Set(imported.flatMap((a) => a.tracks.map((t) => t.oneDriveId).filter((id): id is string => !!id))),
    [imported],
  );

  useEffect(() => {
    loadAlbums().then(setImported);
  }, []);

  const pickFiles = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
    if (res.canceled || res.assets.length === 0) return;
    setPending(res.assets.map((a) => ({ uri: a.uri, name: a.name })));
  };

  const saveImport = async (title: string, artist: string) => {
    if (!pending) return;
    setSaving(true);
    try {
      const album = await createAlbum(pending, title, artist);
      const next = [...imported, album];
      setImported(next);
      await saveAlbums(next);
      setPending(null);
      vinyl.loadAlbum(album);
    } catch (e) {
      Alert.alert('No se pudo importar', String(e));
    } finally {
      setSaving(false);
    }
  };

  const addFromOneDrive = async (added: Album[]) => {
    const next = [...imported, ...added];
    setImported(next);
    await saveAlbums(next);
    if (added.length === 1) {
      setShowOneDrive(false);
      vinyl.loadAlbum(added[0]);
    }
  };

  const confirmDelete = (album: Album) => {
    if (album.builtIn) return;
    const remove = async () => {
      if (vinyl.album?.id === album.id) vinyl.loadAlbum(null);
      deleteAlbumFiles(album);
      const next = imported.filter((a) => a.id !== album.id);
      setImported(next);
      await saveAlbums(next);
    };
    if (Platform.OS === 'web') {
      remove();
      return;
    }
    Alert.alert('Quitar disco', `¿Quitar "${album.title}" de la estantería?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar', style: 'destructive', onPress: remove },
    ]);
  };

  const hint = vinyl.loadError
    ? vinyl.loadError
    : vinyl.buffering
      ? 'Cargando desde OneDrive…'
      : !vinyl.album
        ? 'Elige un disco de la estantería'
        : vinyl.sideEnded
          ? vinyl.hasOtherSide
            ? `Fin de la cara ${vinyl.side}. Dale la vuelta.`
            : 'Fin del disco'
          : vinyl.needleDown
            ? 'Desliza el disco para cambiar de canción'
            : 'Arrastra el brazo hasta el disco';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={styles.logo}>Surco</Text>
          <Text style={styles.tagline}>tu música, en vinilo</Text>
        </View>

        <View style={styles.center}>
          <Turntable
            size={size}
            album={vinyl.album}
            side={vinyl.side}
            needleDown={vinyl.needleDown}
            sideProgress={vinyl.sideProgress}
            onDrop={vinyl.dropNeedle}
            onLift={vinyl.liftNeedle}
            onSkip={vinyl.skip}
          />
        </View>

        <View style={styles.now}>
          <Text style={styles.trackName} numberOfLines={1}>
            {vinyl.track ? vinyl.track.name : '—'}
          </Text>
          <Text style={styles.meta}>
            {vinyl.album
              ? `Cara ${vinyl.side} · ${vinyl.trackIndex + 1}/${vinyl.tracks.length} · ${fmt(vinyl.currentTime)} / ${fmt(vinyl.duration)}`
              : ' '}
          </Text>
          <Text style={styles.hint}>{hint}</Text>
          {vinyl.album && vinyl.hasOtherSide && (
            <Pressable onPress={vinyl.flip} style={[styles.flip, vinyl.sideEnded && styles.flipHighlight]}>
              <Text style={[styles.flipText, vinyl.sideEnded && styles.flipTextHighlight]}>
                Dar la vuelta → cara {vinyl.side === 'A' ? 'B' : 'A'}
              </Text>
            </Pressable>
          )}
        </View>

        <AmbienceControl value={vinyl.ambience} onChange={vinyl.setAmbience} />

        <Text style={styles.section}>Tu estantería</Text>
        <Crate
          albums={albums}
          selectedId={vinyl.album?.id ?? null}
          onSelect={(a) => vinyl.album?.id !== a.id && vinyl.loadAlbum(a)}
          onImport={pickFiles}
          onOneDrive={() => setShowOneDrive(true)}
          onLongPress={confirmDelete}
        />
        <Text style={styles.footnote}>Mantén pulsado un disco importado para quitarlo.</Text>
      </ScrollView>

      <OneDriveModal visible={showOneDrive} existingIds={oneDriveIds} onClose={() => setShowOneDrive(false)} onAdd={addFromOneDrive} />

      <ImportModal
        visible={!!pending}
        fileCount={pending?.length ?? 0}
        suggestedTitle={`Mi disco ${imported.length + 1}`}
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
  safe: { flex: 1, backgroundColor: colors.wood },
  scroll: { paddingBottom: 40 },
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  logo: { color: colors.cream, fontSize: 30, fontWeight: '800', letterSpacing: 1 },
  tagline: { color: colors.creamDim, fontSize: 14, fontStyle: 'italic' },
  center: { alignItems: 'center' },
  now: { paddingHorizontal: 16, paddingVertical: 16, alignItems: 'center' },
  trackName: { color: colors.cream, fontSize: 20, fontWeight: '700' },
  meta: { color: colors.creamDim, marginTop: 4, fontVariant: ['tabular-nums'] },
  hint: { color: colors.mustard, marginTop: 8, fontSize: 13 },
  flip: { marginTop: 12, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: colors.creamDim },
  flipHighlight: { backgroundColor: colors.mustard, borderColor: colors.mustard },
  flipText: { color: colors.cream },
  flipTextHighlight: { color: '#1b1209', fontWeight: '700' },
  section: { color: colors.cream, fontSize: 18, fontWeight: '700', paddingHorizontal: 16, marginTop: 24, marginBottom: 12 },
  footnote: { color: colors.creamDim, fontSize: 12, paddingHorizontal: 16, marginTop: 8 },
});
