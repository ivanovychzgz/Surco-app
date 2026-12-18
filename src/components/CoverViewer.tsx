import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { sideEntries } from '../library';
import type { Album } from '../types';
import { Cover } from './CoverArt';

type Props = {
  album: Album | null;
  /** Canción que suena ahora (índice en el disco entero), si es de este disco. */
  playingIndex: number;
  onPlay: (album: Album, index: number) => void;
  onClose: () => void;
};

/**
 * Carátula en grande. Deslizando de derecha a izquierda se le da la vuelta y se ve la
 * contraportada con las canciones; al elegir una, el disco va al tocadiscos y suena.
 */
export function CoverViewer({ album, playingIndex, onPlay, onClose }: Props) {
  const { width, height } = useWindowDimensions();
  const size = Math.min(width * 0.88, height * 0.62, 600);
  const rot = useRef(new Animated.Value(0)).current; // 0 = portada, 180 = contraportada
  const appear = useRef(new Animated.Value(0)).current;
  const [back, setBack] = useState(false);
  const backRef = useRef(false);

  useEffect(() => {
    if (!album) return;
    backRef.current = false;
    setBack(false);
    rot.setValue(0);
    appear.setValue(0);
    Animated.timing(appear, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [album, rot, appear]);

  const turn = (toBack: boolean) => {
    backRef.current = toBack;
    setBack(toBack);
    Animated.spring(rot, { toValue: toBack ? 180 : 0, useNativeDriver: true, speed: 9, bounciness: 3 }).start();
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        // El deslizamiento puede empezar en cualquier sitio (también sobre una canción):
        // solo se lo queda cuando el dedo se ha movido 10 px de lado.
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          rot.setValue((backRef.current ? 180 : 0) + Math.max(-180, Math.min(180, -g.dx / 2.2)));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx < -50) turn(true);
          else if (g.dx > 50) turn(false);
          else turn(backRef.current);
        },
        onPanResponderTerminate: () => turn(backRef.current),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!album) return null;

  const frontRot = rot.interpolate({ inputRange: [-180, 360], outputRange: ['-180deg', '360deg'] });
  const backRot = rot.interpolate({ inputRange: [-180, 360], outputRange: ['0deg', '540deg'] });
  const scale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const sides = (['A', 'B'] as const).map((s) => ({ side: s, entries: sideEntries(album, s) })).filter((x) => x.entries.length);
  const single = album.tracks.length <= 1;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Cerrar">
        <Animated.View {...pan.panHandlers} style={{ width: size, height: size, opacity: appear, transform: [{ scale }] }}>
          {/* Para que un toque en la carta no cierre el visor */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => {}} accessible={false}>
            <Animated.View style={[styles.face, { transform: [{ perspective: 1400 }, { rotateY: frontRot }] }]} pointerEvents={back ? 'none' : 'auto'}>
              <Cover album={album} size={size} />
            </Animated.View>
            <Animated.View
              style={[styles.face, styles.backFace, { transform: [{ perspective: 1400 }, { rotateY: backRot }] }]}
              pointerEvents={back ? 'auto' : 'none'}
            >
              <Text style={styles.title} numberOfLines={2}>
                {album.title}
              </Text>
              <Text style={styles.artist} numberOfLines={1}>
                {album.artist}
                {album.year ? ` · ${album.year}` : ''}
              </Text>
              {album.note && <Text style={styles.note}>{album.note}</Text>}
              <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.sides}>
                {sides.map(({ side, entries }) => (
                  <View key={side} style={styles.sideCol}>
                    <Text style={styles.sideTitle}>CARA {side}</Text>
                    {entries.map(({ track, index }, n) => (
                      <Pressable key={index} onPress={() => onPlay(album, index)} style={styles.trackBtn} accessibilityRole="button">
                        <Text style={[styles.track, index === playingIndex && styles.trackOn]}>
                          {n + 1}. {single ? 'Disco completo' : track.name}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ))}
              </ScrollView>
              <View style={styles.foot}>
                <Pressable onPress={() => onPlay(album, 0)} style={styles.allBtn} accessibilityRole="button">
                  <Text style={styles.allText}>▶ Desde el principio</Text>
                </Pressable>
                <Text style={styles.brand}>Surco · Discos{'\n'}Edición en vinilo 33⅓ RPM</Text>
              </View>
            </Animated.View>
          </Pressable>
        </Animated.View>
        <Text style={styles.hint}>
          {back ? 'Elige una canción para ponerla en el tocadiscos' : 'Desliza de derecha a izquierda para ver la parte de atrás'}
        </Text>
        <Pressable onPress={() => turn(!back)} style={styles.turnBtn} accessibilityRole="button">
          <Text style={styles.turnText}>{back ? 'Ver la portada' : 'Ver canciones'}</Text>
        </Pressable>
        <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Cerrar" hitSlop={10}>
          <Text style={styles.closeText}>×</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(12,10,8,0.82)', alignItems: 'center', justifyContent: 'center' },
  face: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    backfaceVisibility: 'hidden',
    borderRadius: 4,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 20 },
    elevation: 12,
  },
  backFace: { backgroundColor: '#efe9dc', padding: '6%' },
  title: { fontSize: 24, fontWeight: '800', color: '#1d1a16', lineHeight: 26 },
  artist: { marginTop: 4, marginBottom: 10, fontWeight: '700', letterSpacing: 1.5, color: '#8a3b1c', textTransform: 'uppercase', fontSize: 12 },
  note: { color: '#6b6358', fontSize: 13, marginBottom: 8 },
  sides: { flexDirection: 'row', gap: 14 },
  sideCol: { flex: 1 },
  sideTitle: { fontSize: 11, letterSpacing: 2, color: '#6b6358', marginBottom: 4, fontWeight: '700' },
  trackBtn: { paddingVertical: 3 },
  track: { fontSize: 13, color: '#1d1a16', lineHeight: 17 },
  trackOn: { color: '#8a3b1c', fontWeight: '800' },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 },
  allBtn: { backgroundColor: '#1d1a16', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7 },
  allText: { color: '#efe9dc', fontWeight: '700', fontSize: 13 },
  brand: { fontSize: 10, color: '#6b6358', textAlign: 'right' },
  hint: { color: '#e9e4da', fontSize: 14, marginTop: 22, textAlign: 'center', paddingHorizontal: 24, minHeight: 40 },
  turnBtn: { marginTop: 12, borderWidth: 1, borderColor: '#e9e4da', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 7 },
  turnText: { color: '#e9e4da', fontWeight: '600' },
  close: { position: 'absolute', top: 48, right: 18, width: 44, height: 44, borderRadius: 22, backgroundColor: '#f4f1ea', alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 26, lineHeight: 28, color: '#1d1a16' },
});
