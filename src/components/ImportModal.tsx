import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../theme';

type Props = {
  visible: boolean;
  fileCount: number;
  lyricCount: number;
  suggestedTitle: string;
  suggestedArtist: string;
  busy: boolean;
  onCancel: () => void;
  onSave: (title: string, artist: string) => void;
};

/** Tras elegir los archivos, se le pone nombre al disco antes de guardarlo en la estantería. */
export function ImportModal({ visible, fileCount, lyricCount, suggestedTitle, suggestedArtist, busy, onCancel, onSave }: Props) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  useEffect(() => {
    if (visible) {
      setTitle(suggestedTitle);
      setArtist(suggestedArtist);
    }
  }, [visible, suggestedTitle, suggestedArtist]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.heading}>Nuevo disco</Text>
          <Text style={styles.sub}>
            {fileCount === 1
              ? 'Un solo archivo: si es el disco entero, se separarán las canciones por los silencios.'
              : `${fileCount} canciones. Se repartirán entre la cara A y la cara B.`}
            {lyricCount > 0 ? ` Y ${lyricCount} ${lyricCount === 1 ? 'archivo' : 'archivos'} de letra.` : ''}
          </Text>
          <Text style={styles.label}>Título</Text>
          <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="Título del disco" placeholderTextColor="#8a7d66" />
          <Text style={styles.label}>Artista</Text>
          <TextInput value={artist} onChangeText={setArtist} style={styles.input} placeholder="Artista" placeholderTextColor="#8a7d66" />
          <View style={styles.actions}>
            <Pressable onPress={onCancel} style={styles.secondary} disabled={busy}>
              <Text style={styles.secondaryText}>Cancelar</Text>
            </Pressable>
            <Pressable onPress={() => onSave(title, artist)} style={styles.primary} disabled={busy}>
              {busy ? <ActivityIndicator color="#1b1209" /> : <Text style={styles.primaryText}>Guardar en la estantería</Text>}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  card: { backgroundColor: colors.woodLight, padding: 20, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: 36 },
  heading: { color: colors.cream, fontSize: 20, fontWeight: '700' },
  sub: { color: colors.creamDim, marginTop: 4, marginBottom: 12 },
  label: { color: colors.creamDim, fontSize: 12, marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: colors.cream, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: '#1b1209' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  secondary: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 24, borderWidth: 1, borderColor: colors.creamDim },
  secondaryText: { color: colors.cream },
  primary: { flex: 2, paddingVertical: 12, alignItems: 'center', borderRadius: 24, backgroundColor: colors.mustard },
  primaryText: { color: '#1b1209', fontWeight: '700' },
});
