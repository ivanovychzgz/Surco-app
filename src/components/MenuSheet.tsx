import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BUILD } from '../version';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme';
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
  onClose: () => void;
};

/** Hoja que sube desde abajo con lo que no cabe en la pantalla principal. */
export function MenuSheet({ visible, front, status, ambience, onAmbience, onImport, onOneDrive, onRemove, onClose }: Props) {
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
  remove: { marginHorizontal: 16, marginTop: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#c8553d', alignItems: 'center' },
  removeText: { color: '#e9a594', fontWeight: '600' },
  tip: { color: colors.creamDim, fontSize: 12, paddingHorizontal: 16, marginTop: 14 },
});
