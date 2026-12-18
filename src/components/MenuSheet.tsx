import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BUILD } from '../version';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fileKey } from '../library';
import { colors } from '../theme';
import type { Sensitivity } from '../audio/mp3Levels';
import type { Album, Ambience } from '../types';
import { AmbienceControl } from './AmbienceControl';

type Props = {
  visible: boolean;
  front: Album | null;
  status: string | null;
  ambience: Ambience;
  onAmbience: (v: Ambience) => void;
  onImport: () => void;
  onOneDrive: () => void;
  onRemove: (album: Album) => void;
  sensitivity: Sensitivity;
  onSensitivity: (v: Sensitivity) => void;
  onResplit: (album: Album) => void;
  onClose: () => void;
};

const LEVELS: { value: Sensitivity; label: string }[] = [
  { value: 'menos', label: 'Menos cortes' },
  { value: 'normal', label: 'Normal' },
  { value: 'mas', label: 'Más cortes' },
];

/** El disco está entero en un solo archivo (separado o por separar). */
const isSingleFile = (a: Album) => {
  const first = a.tracks[0];
  return !!first && a.tracks.every((t) => fileKey(t) === fileKey(first));
};

/** Hoja que sube desde abajo con lo que no cabe en la pantalla principal. */
export function MenuSheet(props: Props) {
  const { visible, front, status, ambience, onAmbience, onImport, onOneDrive, onRemove, sensitivity, onSensitivity, onResplit, onClose } = props;
  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Cerrar menú" />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.heading}>Añadir discos a la caja</Text>
        <View style={styles.row}>
          <Pressable style={styles.btn} onPress={act(onImport)} accessibilityRole="button">
            <Text style={styles.btnIcon}>＋</Text>
            <Text style={styles.btnText}>Desde el móvil</Text>
            <Text style={styles.btnSub}>MP3 y letras .lrc</Text>
          </Pressable>
          <Pressable style={styles.btn} onPress={act(onOneDrive)} accessibilityRole="button">
            <Text style={styles.btnIcon}>☁</Text>
            <Text style={styles.btnText}>Desde OneDrive</Text>
            <Text style={styles.btnSub}>Tu carpeta Lps</Text>
          </Pressable>
        </View>
        {status && <Text style={styles.status}>{status}</Text>}
        <AmbienceControl value={ambience} onChange={onAmbience} />
        <Text style={styles.subheading}>Separar canciones por silencios</Text>
        <View style={styles.segments}>
          {LEVELS.map((l) => (
            <Pressable
              key={l.value}
              onPress={() => onSensitivity(l.value)}
              style={[styles.segment, sensitivity === l.value && styles.segmentOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: sensitivity === l.value }}
            >
              <Text style={[styles.segmentText, sensitivity === l.value && styles.segmentTextOn]}>{l.label}</Text>
            </Pressable>
          ))}
        </View>
        {front && !front.builtIn && isSingleFile(front) && (
          <Pressable onPress={act(() => onResplit(front))} style={styles.resplit} accessibilityRole="button">
            <Text style={styles.resplitText}>Volver a separar «{front.title}»</Text>
          </Pressable>
        )}
        {front && !front.builtIn && (
          <Pressable onPress={act(() => onRemove(front))} style={styles.remove} accessibilityRole="button">
            <Text style={styles.removeText}>Quitar «{front.title}» de la caja</Text>
          </Pressable>
        )}
        <Text style={styles.tip}>
          En la caja: arrastra la portada hacia abajo para pasar al siguiente disco, tócala para verla en grande y mantenla pulsada para quitarla.
        </Text>
        <Text style={styles.tip}>Versión: {BUILD}</Text>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: colors.wood, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 8, paddingBottom: 12 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.creamDim, marginBottom: 10 },
  heading: { color: colors.cream, fontSize: 17, fontWeight: '700', paddingHorizontal: 16, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16 },
  btn: { flex: 1, borderWidth: 1, borderColor: colors.creamDim, borderRadius: 12, padding: 12, alignItems: 'center' },
  btnIcon: { color: colors.cream, fontSize: 24 },
  btnText: { color: colors.cream, fontWeight: '700', marginTop: 2 },
  btnSub: { color: colors.creamDim, fontSize: 12 },
  status: { color: colors.mustard, paddingHorizontal: 16, marginTop: 10 },
  subheading: { color: colors.cream, fontWeight: '600', paddingHorizontal: 16, marginTop: 14, marginBottom: 6 },
  segments: { flexDirection: 'row', marginHorizontal: 16, borderWidth: 1, borderColor: colors.creamDim, borderRadius: 10, overflow: 'hidden' },
  segment: { flex: 1, paddingVertical: 8, alignItems: 'center' },
  segmentOn: { backgroundColor: colors.cream },
  segmentText: { color: colors.cream, fontSize: 13 },
  segmentTextOn: { color: colors.wood, fontWeight: '700' },
  resplit: { marginHorizontal: 16, marginTop: 10, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.creamDim, alignItems: 'center' },
  resplitText: { color: colors.cream, fontWeight: '600' },
  remove: { marginHorizontal: 16, marginTop: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#c8553d', alignItems: 'center' },
  removeText: { color: '#e9a594', fontWeight: '600' },
  tip: { color: colors.creamDim, fontSize: 12, paddingHorizontal: 16, marginTop: 14 },
});
