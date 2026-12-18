import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import type { Album } from '../types';
import { Sleeve } from './Sleeve';

type Props = {
  albums: Album[];
  selectedId: string | null;
  onSelect: (album: Album) => void;
  onImport: () => void;
  onOneDrive: () => void;
  onLongPress: (album: Album) => void;
};

const SLEEVE = 108;

/** Estantería con los discos: se pasan de lado como en una tienda. */
export function Crate({ albums, selectedId, onSelect, onImport, onOneDrive, onLongPress }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      <Pressable onPress={onImport} style={[styles.item, styles.import]} accessibilityLabel="Importar un disco">
        <Text style={styles.plus}>+</Text>
        <Text style={styles.importText}>Importar{'\n'}disco</Text>
      </Pressable>
      <Pressable onPress={onOneDrive} style={[styles.item, styles.import]} accessibilityLabel="Añadir discos desde OneDrive">
        <Text style={styles.plus}>☁</Text>
        <Text style={styles.importText}>Desde{'\n'}OneDrive</Text>
      </Pressable>
      {albums.map((a) => {
        const selected = a.id === selectedId;
        return (
          <Pressable
            key={a.id}
            onPress={() => onSelect(a)}
            onLongPress={() => onLongPress(a)}
            style={[styles.item, selected && styles.selected]}
            accessibilityLabel={`${a.title}, de ${a.artist}`}
          >
            <View style={styles.sleeve}>
              <Sleeve album={a} size={SLEEVE} />
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {a.title}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {a.artist}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, gap: 14, alignItems: 'flex-end' },
  item: { width: SLEEVE },
  selected: { transform: [{ translateY: -8 }] },
  sleeve: {
    width: SLEEVE,
    height: SLEEVE,
    borderRadius: 4,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  title: { color: colors.cream, fontSize: 13, fontWeight: '600', marginTop: 6 },
  artist: { color: colors.creamDim, fontSize: 12 },
  import: {
    height: SLEEVE,
    marginBottom: 36,
    borderRadius: 4,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.creamDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plus: { color: colors.cream, fontSize: 30, lineHeight: 32 },
  importText: { color: colors.creamDim, fontSize: 12, textAlign: 'center' },
});
