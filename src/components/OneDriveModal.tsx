import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { albumFromOneDrive, albumFromOneDriveFile, splitArtistTitle } from '../library';
import { isSignedIn, NotSignedInError, signIn, signOut, startDeviceSignIn, type DeviceCode } from '../onedrive/auth';
import { clientIdFromEnv, getClientId, isValidClientId, redirectUri, setClientId } from '../onedrive/config';
import { isAudio, isLyricsItem, listFolder, type DriveItem } from '../onedrive/graph';
import { colors } from '../theme';
import type { Album } from '../types';

type Props = {
  visible: boolean;
  /** Ids de OneDrive que ya están en la estantería, para marcarlos como añadidos. */
  existingIds: Set<string>;
  onClose: () => void;
  /** Discos nuevos y, si en la carpeta hay letras (.lrc/.txt), esos archivos para buscar las de cada canción. */
  onAdd: (albums: Album[], lyricFiles: DriveItem[]) => void;
};

type Crumb = { id: string | null; name: string };
type Phase = 'checking' | 'needClientId' | 'signedOut' | 'browse';

const LAST_PATH_KEY = 'surco.onedrive.lastPath';
const ROOT: Crumb[] = [{ id: null, name: 'OneDrive' }];

/** Explorador de OneDrive: inicia sesión, navega por carpetas y añade discos a la estantería. */
export function OneDriveModal({ visible, existingIds, onClose, onAdd }: Props) {
  const [phase, setPhase] = useState<Phase>('checking');
  const [clientInput, setClientInput] = useState('');
  const [path, setPath] = useState<Crumb[]>(ROOT);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<DeviceCode | null>(null);
  const deviceRef = useRef<DeviceCode | null>(null);

  // Al cerrar la ventana se deja de esperar el código.
  useEffect(() => {
    if (!visible) {
      deviceRef.current?.cancel();
      deviceRef.current = null;
      setDevice(null);
    }
  }, [visible]);

  const checkState = useCallback(async () => {
    setError(null);
    const id = await getClientId();
    if (!id) return setPhase('needClientId');
    setPhase((await isSignedIn()) ? 'browse' : 'signedOut');
  }, []);

  useEffect(() => {
    if (!visible) return;
    checkState();
    AsyncStorage.getItem(LAST_PATH_KEY).then((raw) => {
      if (raw) setPath(JSON.parse(raw) as Crumb[]);
    });
  }, [visible, checkState]);

  const current = path[path.length - 1];

  useEffect(() => {
    if (!visible || phase !== 'browse') return;
    let alive = true;
    setLoading(true);
    setError(null);
    listFolder(current.id)
      .then((list) => alive && setItems(list))
      .catch((e) => {
        if (!alive) return;
        if (e instanceof NotSignedInError) setPhase('signedOut');
        else setError(String(e?.message ?? e));
      })
      .finally(() => alive && setLoading(false));
    AsyncStorage.setItem(LAST_PATH_KEY, JSON.stringify(path)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [visible, phase, current.id, path]);

  const doSignIn = async () => {
    setError(null);
    try {
      if (await signIn()) setPhase('browse');
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  const doDeviceSignIn = async () => {
    setError(null);
    try {
      const dc = await startDeviceSignIn();
      deviceRef.current = dc;
      setDevice(dc);
      const ok = await dc.wait();
      if (deviceRef.current !== dc) return;
      deviceRef.current = null;
      setDevice(null);
      if (ok) setPhase('browse');
      else setError('El código caducó o se canceló. Vuelve a intentarlo.');
    } catch (e) {
      deviceRef.current = null;
      setDevice(null);
      setError(String((e as Error)?.message ?? e));
    }
  };

  const cancelDevice = () => {
    deviceRef.current?.cancel();
    deviceRef.current = null;
    setDevice(null);
  };

  const doSignOut = async () => {
    await signOut();
    setItems([]);
    setPath(ROOT);
    setPhase('signedOut');
  };

  const saveClientId = async () => {
    if (!isValidClientId(clientInput)) {
      setError('El client ID tiene este aspecto: 1a2b3c4d-1234-5678-9abc-1a2b3c4d5e6f');
      return;
    }
    await setClientId(clientInput);
    setClientInput('');
    checkState();
  };

  const resetClientId = async () => {
    await signOut();
    await setClientId(null);
    setPhase('needClientId');
  };

  const audioFiles = items.filter(isAudio);
  const lyricFiles = items.filter(isLyricsItem);
  const shown = items.filter((i) => i.folder || isAudio(i));
  const newFiles = audioFiles.filter((f) => !existingIds.has(f.id));

  const addEach = (files: DriveItem[]) => {
    if (files.length) onAdd(files.map(albumFromOneDriveFile), lyricFiles);
  };

  const addFolderAsAlbum = () => {
    const fromName = splitArtistTitle(current.name);
    const tags = audioFiles.find((f) => f.audio?.album)?.audio;
    const title = tags?.album || fromName.title;
    const artist = tags?.albumArtist || tags?.artist || fromName.artist || '';
    onAdd([albumFromOneDrive(audioFiles, title, artist)], lyricFiles);
  };

  const renderItem = ({ item }: { item: DriveItem }) => {
    if (item.folder) {
      return (
        <Pressable style={styles.row} onPress={() => setPath([...path, { id: item.id, name: item.name }])}>
          <View style={styles.folderIcon} />
          <Text style={styles.rowTitle} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.rowMeta}>{item.folder.childCount} ›</Text>
        </Pressable>
      );
    }
    const added = existingIds.has(item.id);
    const tagLine = [item.audio?.albumArtist || item.audio?.artist, item.audio?.album].filter(Boolean).join(' · ');
    return (
      <View style={styles.row}>
        <View style={styles.discIcon} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {item.name}
          </Text>
          {!!tagLine && (
            <Text style={styles.rowMeta} numberOfLines={1}>
              {tagLine}
            </Text>
          )}
        </View>
        {added ? (
          <Text style={styles.added}>En la caja</Text>
        ) : (
          <Pressable style={styles.addOne} onPress={() => addEach([item])} accessibilityLabel={`Añadir ${item.name} como disco`}>
            <Text style={styles.addOneText}>+</Text>
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.heading}>OneDrive</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.close}>Cerrar</Text>
          </Pressable>
        </View>

        {phase === 'checking' && <ActivityIndicator color={colors.mustard} style={{ marginTop: 40 }} />}

        {phase === 'needClientId' && (
          <View style={styles.pad}>
            <Text style={styles.body}>
              Para leer tu música de OneDrive, Surco necesita el identificador de la app que registraste en Microsoft ("Application (client)
              ID"). Los pasos están en el README del proyecto.
            </Text>
            <TextInput
              value={clientInput}
              onChangeText={setClientInput}
              placeholder="1a2b3c4d-1234-5678-9abc-1a2b3c4d5e6f"
              placeholderTextColor="#8a7d66"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <Pressable style={styles.primary} onPress={saveClientId}>
              <Text style={styles.primaryText}>Guardar</Text>
            </Pressable>
            <RedirectHint />
          </View>
        )}

        {phase === 'signedOut' && device && (
          <View style={styles.pad}>
            <Text style={styles.body}>
              Abre microsoft.com/link (en el móvil o en el PC), escribe este código e inicia sesión con tu cuenta:
            </Text>
            <Text selectable style={styles.code}>
              {device.userCode}
            </Text>
            <Pressable style={styles.primary} onPress={() => Linking.openURL(device.verificationUri)}>
              <Text style={styles.primaryText}>Abrir microsoft.com/link</Text>
            </Pressable>
            <View style={styles.waiting}>
              <ActivityIndicator color={colors.mustard} />
              <Text style={styles.rowMeta}>Esperando a que metas el código… Cuando acabes, vuelve a Surco.</Text>
            </View>
            <Pressable onPress={cancelDevice} style={{ marginTop: 8 }}>
              <Text style={styles.link}>Cancelar</Text>
            </Pressable>
          </View>
        )}

        {phase === 'signedOut' && !device && (
          <View style={styles.pad}>
            <Text style={styles.body}>Inicia sesión con tu cuenta Microsoft. Surco solo pide permiso para leer tus archivos.</Text>
            <Pressable style={styles.primary} onPress={doDeviceSignIn}>
              <Text style={styles.primaryText}>Iniciar sesión con un código</Text>
            </Pressable>
            <Text style={[styles.rowMeta, { marginTop: 6, textAlign: 'center' }]}>
              Recomendado: funciona siempre, sin configurar direcciones.
            </Text>
            <Pressable style={styles.secondary} onPress={doSignIn}>
              <Text style={styles.secondaryText}>Iniciar sesión en el navegador</Text>
            </Pressable>
            <RedirectHint />
            {!clientIdFromEnv() && (
              <Pressable onPress={resetClientId} style={{ marginTop: 16 }}>
                <Text style={styles.link}>Cambiar el client ID</Text>
              </Pressable>
            )}
          </View>
        )}

        {phase === 'browse' && (
          <View style={{ flex: 1 }}>
            <View style={styles.crumbs}>
              {path.map((c, i) => (
                <Pressable key={`${c.id}-${i}`} onPress={() => setPath(path.slice(0, i + 1))} disabled={i === path.length - 1}>
                  <Text style={[styles.crumb, i === path.length - 1 && styles.crumbCurrent]} numberOfLines={1}>
                    {i > 0 ? ' › ' : ''}
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            {loading ? (
              <ActivityIndicator color={colors.mustard} style={{ marginTop: 40 }} />
            ) : (
              <FlatList
                data={shown}
                keyExtractor={(i) => i.id}
                renderItem={renderItem}
                ListEmptyComponent={<Text style={styles.empty}>No hay carpetas ni archivos de audio aquí.</Text>}
                contentContainerStyle={{ paddingBottom: 16 }}
              />
            )}
            {!loading && audioFiles.length > 0 && (
              <View style={styles.footer}>
                <Pressable
                  style={[styles.primary, !newFiles.length && styles.disabled]}
                  disabled={!newFiles.length}
                  onPress={() => addEach(newFiles)}
                >
                  <Text style={styles.primaryText}>
                    {newFiles.length ? `Añadir cada archivo como un disco (${newFiles.length})` : 'Todos los archivos ya están en la caja'}
                  </Text>
                </Pressable>
                {audioFiles.length > 1 && (
                  <Pressable style={styles.secondary} onPress={addFolderAsAlbum}>
                    <Text style={styles.secondaryText}>Toda la carpeta como un solo disco</Text>
                  </Pressable>
                )}
              </View>
            )}
            <Pressable onPress={doSignOut} style={styles.signOut}>
              <Text style={styles.link}>Cerrar sesión de OneDrive</Text>
            </Pressable>
          </View>
        )}

        {!!error && <Text style={styles.error}>{error}</Text>}
      </SafeAreaView>
    </Modal>
  );
}

/** La dirección de vuelta que hay que dar de alta en Microsoft Entra; cambia entre Expo Go y la app instalada. */
function RedirectHint() {
  return (
    <View style={styles.hint}>
      <Text style={styles.hintLabel}>Solo para "Iniciar sesión en el navegador": dirección de vuelta (Redirect URI) que hay que registrar en Microsoft:</Text>
      <Text selectable style={styles.hintValue}>
        {redirectUri()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.wood },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  heading: { color: colors.cream, fontSize: 22, fontWeight: '800' },
  close: { color: colors.mustard, fontSize: 16 },
  pad: { paddingHorizontal: 16 },
  body: { color: colors.cream, fontSize: 15, lineHeight: 21, marginBottom: 16 },
  input: {
    backgroundColor: colors.cream,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1b1209',
    marginBottom: 12,
  },
  primary: { paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', borderRadius: 24, backgroundColor: colors.mustard },
  primaryText: { color: '#1b1209', fontWeight: '700', textAlign: 'center' },
  secondary: { marginTop: 8, paddingVertical: 11, alignItems: 'center', borderRadius: 24, borderWidth: 1, borderColor: colors.creamDim },
  secondaryText: { color: colors.cream },
  disabled: { opacity: 0.5 },
  link: { color: colors.mustard, textAlign: 'center' },
  hint: { marginTop: 20, padding: 12, borderRadius: 8, backgroundColor: colors.woodLight },
  hintLabel: { color: colors.creamDim, fontSize: 12, marginBottom: 4 },
  hintValue: { color: colors.cream, fontSize: 13, fontFamily: 'monospace' },
  crumbs: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingBottom: 8 },
  crumb: { color: colors.mustard, fontSize: 14 },
  crumbCurrent: { color: colors.cream, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#4a3626',
  },
  folderIcon: { width: 22, height: 16, borderRadius: 3, backgroundColor: colors.mustard },
  discIcon: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.vinyl, borderWidth: 6, borderColor: '#2a2a2a' },
  rowTitle: { flex: 1, color: colors.cream, fontSize: 15 },
  rowMeta: { color: colors.creamDim, fontSize: 12 },
  added: { color: colors.creamDim, fontSize: 12, fontStyle: 'italic' },
  addOne: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.mustard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addOneText: { color: colors.mustard, fontSize: 20, lineHeight: 22 },
  empty: { color: colors.creamDim, textAlign: 'center', marginTop: 40, paddingHorizontal: 16 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#4a3626' },
  signOut: { paddingVertical: 14 },
  code: {
    color: colors.cream,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 4,
    textAlign: 'center',
    marginVertical: 16,
    fontFamily: 'monospace',
  },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  error: { color: '#ff9b85', paddingHorizontal: 16, paddingBottom: 12, textAlign: 'center' },
});
