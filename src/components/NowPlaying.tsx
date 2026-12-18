import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { lineAt, parseLyrics } from '../lyrics';
import type { Track } from '../types';

type Props = {
  title: string;
  meta: string;
  hint: string;
  track: Track | undefined;
  needleDown: boolean;
  time: number;
  duration: number;
  flipLabel: string | null;
  flipHighlight: boolean;
  onFlip: () => void;
  onMenu: () => void;
};

/** Franja entre el tocadiscos y la caja: qué suena, la letra (si la hay) y el menú. */
export function NowPlaying({ title, meta, hint, track, needleDown, time, duration, flipLabel, flipHighlight, onFlip, onMenu }: Props) {
  const lyrics = useMemo(() => (track?.lyrics ? parseLyrics(track.lyrics) : null), [track?.lyrics]);
  const j = lyrics && needleDown ? lineAt(lyrics, time, duration) : -1;
  const line = lyrics && j >= 0 ? lyrics.lines[j]?.text || '♪' : null;
  const next = lyrics && j + 1 < lyrics.lines.length ? lyrics.lines[j + 1]?.text : null;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        {flipLabel && (
          <Pressable onPress={onFlip} style={[styles.pill, flipHighlight && styles.pillOn]} accessibilityRole="button">
            <Text style={[styles.pillText, flipHighlight && styles.pillTextOn]}>{flipLabel}</Text>
          </Pressable>
        )}
        <Pressable onPress={onMenu} style={styles.menu} accessibilityRole="button" accessibilityLabel="Menú: añadir discos y sonido" hitSlop={8}>
          <Text style={styles.menuText}>☰</Text>
        </Pressable>
      </View>
      {line ? (
        <View accessibilityLiveRegion="polite">
          <Text style={styles.lyric} numberOfLines={1}>
            {line}
          </Text>
          {next ? (
            <Text style={styles.lyricNext} numberOfLines={1}>
              {next}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text style={styles.hint} numberOfLines={2}>
          {hint}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingVertical: 6, minHeight: 74 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: '#1f2226', fontSize: 17, fontWeight: '800' },
  meta: { color: '#5d6269', fontSize: 13, marginTop: 1, fontVariant: ['tabular-nums'] },
  hint: { color: '#8a3b1c', fontSize: 13, marginTop: 4 },
  lyric: { color: '#1f2226', fontSize: 15, fontWeight: '700', marginTop: 4 },
  lyricNext: { color: '#80858c', fontSize: 13 },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#9aa0a6' },
  pillOn: { backgroundColor: '#e05a2b', borderColor: '#e05a2b' },
  pillText: { color: '#3a3d41', fontSize: 13, fontWeight: '600' },
  pillTextOn: { color: '#fff' },
  menu: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#2b2f34', alignItems: 'center', justifyContent: 'center' },
  menuText: { color: '#f4f1ea', fontSize: 18 },
});
