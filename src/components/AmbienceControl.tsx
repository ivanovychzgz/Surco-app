import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import type { Ambience } from '../types';

const LABELS: Record<Ambience, string> = { 0: 'Limpio', 1: 'Suave', 2: 'Medio', 3: 'Gastado' };

/** Cuánto "suena a vinilo": crujido y, en el nivel más alto, oscilación de velocidad. */
export function AmbienceControl({ value, onChange }: { value: Ambience; onChange: (v: Ambience) => void }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Sonido de vinilo</Text>
      <View style={styles.row}>
        {([0, 1, 2, 3] as Ambience[]).map((v) => (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            style={[styles.btn, v === value && styles.active]}
            accessibilityRole="button"
            accessibilityState={{ selected: v === value }}
          >
            <Text style={[styles.text, v === value && styles.activeText]}>{LABELS[v]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16 },
  label: { color: colors.creamDim, fontSize: 12, marginBottom: 6, letterSpacing: 1, textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: 8 },
  btn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.creamDim,
    alignItems: 'center',
  },
  active: { backgroundColor: colors.mustard, borderColor: colors.mustard },
  text: { color: colors.cream, fontSize: 13 },
  activeText: { color: '#1b1209', fontWeight: '700' },
});
