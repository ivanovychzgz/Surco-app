import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { sideTracks } from './library';
import { getStreamUrl } from './onedrive/graph';
import type { Album, Ambience, Side, Track } from './types';

const crackleSource = require('../assets/audio/crackle.wav');
const CRACKLE_VOLUME: Record<Ambience, number> = { 0: 0, 1: 0.12, 2: 0.25, 3: 0.4 };
/** Tiempo que tarda el plato en llegar a 33⅓ rpm al bajar la aguja. */
const SPIN_UP_MS = 900;

const haptic = (style: Haptics.ImpactFeedbackStyle) => {
  if (Platform.OS !== 'web') Haptics.impactAsync(style).catch(() => {});
};

export function useVinylPlayer() {
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const crackle = useAudioPlayer(crackleSource);
  const status = useAudioPlayerStatus(player);

  const [album, setAlbum] = useState<Album | null>(null);
  const [side, setSide] = useState<Side>('A');
  const [trackIndex, setTrackIndex] = useState(0);
  const [needleDown, setNeedleDown] = useState(false);
  const [sideEnded, setSideEnded] = useState(false);
  const [ambience, setAmbience] = useState<Ambience>(2);

  const rampTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wowTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const loadedKey = useRef<string | null>(null);
  /** Copia de needleDown para leerla tras esperas asíncronas (enlaces de OneDrive). */
  const needleRef = useRef(false);
  const [buffering, setBuffering] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    needleRef.current = needleDown;
  }, [needleDown]);

  const tracks = album ? sideTracks(album, side) : [];
  const track = tracks[trackIndex];

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    crackle.loop = true;
  }, [crackle]);

  const stopTimers = () => {
    if (rampTimer.current) clearInterval(rampTimer.current);
    if (wowTimer.current) clearInterval(wowTimer.current);
    rampTimer.current = null;
    wowTimer.current = null;
  };

  /** Arranque del plato: la canción empieza lenta y grave y sube hasta su velocidad real. */
  const spinUp = useCallback(() => {
    stopTimers();
    player.shouldCorrectPitch = false;
    const start = Date.now();
    player.setPlaybackRate(0.55);
    rampTimer.current = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / SPIN_UP_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      player.setPlaybackRate(0.55 + 0.45 * eased);
      if (t >= 1 && rampTimer.current) {
        clearInterval(rampTimer.current);
        rampTimer.current = null;
      }
    }, 50);
  }, [player]);

  const playCurrent = useCallback(
    async (withSpinUp: boolean) => {
      if (!album || !track) return;
      const key = `${album.id}:${side}:${trackIndex}`;
      if (loadedKey.current !== key) {
        loadedKey.current = key;
        setLoadError(null);
        let source: Track['source'];
        if (track.oneDriveId) {
          setBuffering(true);
          try {
            source = { uri: await getStreamUrl(track.oneDriveId) };
          } catch (e) {
            setBuffering(false);
            if (loadedKey.current === key) {
              loadedKey.current = null;
              setLoadError(e instanceof Error ? e.message : String(e));
              setNeedleDown(false);
              needleRef.current = false;
            }
            return;
          }
          setBuffering(false);
          // Mientras llegaba el enlace, el usuario pudo cambiar de disco o de canción.
          if (loadedKey.current !== key) return;
        } else {
          source = track.source;
        }
        player.replace(source ?? null);
        // ...o levantar la aguja: la canción queda cargada, pero no suena.
        if (!needleRef.current) return;
      }
      player.play();
      if (withSpinUp) spinUp();
      else player.setPlaybackRate(1);
      crackle.volume = CRACKLE_VOLUME[ambience];
      if (ambience > 0) crackle.play();
    },
    [album, track, side, trackIndex, player, crackle, ambience, spinUp],
  );

  // Al cambiar de pista con la aguja puesta, la siguiente suena sin rampa de arranque.
  useEffect(() => {
    if (needleDown && !sideEnded) playCurrent(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIndex]);

  // Fin de pista: pasa a la siguiente o, al acabar la cara, levanta la aguja.
  useEffect(() => {
    if (!status.didJustFinish || !needleDown) return;
    if (trackIndex + 1 < tracks.length) {
      setTrackIndex((i) => i + 1);
    } else {
      stopTimers();
      player.pause();
      crackle.pause();
      setNeedleDown(false);
      needleRef.current = false;
      setSideEnded(true);
      haptic(Haptics.ImpactFeedbackStyle.Light);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.didJustFinish]);

  // Lloro y trémolo ("wow & flutter") en el nivel fuerte: la velocidad oscila un pelín.
  useEffect(() => {
    if (wowTimer.current) clearInterval(wowTimer.current);
    wowTimer.current = null;
    if (!needleDown || ambience < 3) return;
    const t0 = Date.now();
    wowTimer.current = setInterval(() => {
      if (rampTimer.current) return;
      const t = (Date.now() - t0) / 1000;
      player.setPlaybackRate(1 + 0.004 * Math.sin(2 * Math.PI * 0.55 * t));
    }, 120);
    return () => {
      if (wowTimer.current) clearInterval(wowTimer.current);
    };
  }, [needleDown, ambience, player]);

  useEffect(() => {
    crackle.volume = CRACKLE_VOLUME[ambience];
    if (needleDown && ambience > 0) crackle.play();
    else crackle.pause();
  }, [ambience, needleDown, crackle]);

  useEffect(() => stopTimers, []);

  const dropNeedle = useCallback(() => {
    if (!album || !track) return;
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    setSideEnded(false);
    setNeedleDown(true);
    needleRef.current = true;
    playCurrent(true);
  }, [album, track, playCurrent]);

  const liftNeedle = useCallback(() => {
    stopTimers();
    player.pause();
    crackle.pause();
    setNeedleDown(false);
    needleRef.current = false;
    haptic(Haptics.ImpactFeedbackStyle.Light);
  }, [player, crackle]);

  const loadAlbum = useCallback(
    (next: Album | null) => {
      stopTimers();
      player.pause();
      crackle.pause();
      loadedKey.current = null;
      setLoadError(null);
      setNeedleDown(false);
      needleRef.current = false;
      setSideEnded(false);
      setSide('A');
      setTrackIndex(0);
      setAlbum(next);
    },
    [player, crackle],
  );

  const flip = useCallback(() => {
    if (!album) return;
    const other: Side = side === 'A' ? 'B' : 'A';
    if (sideTracks(album, other).length === 0) return;
    stopTimers();
    player.pause();
    crackle.pause();
    loadedKey.current = null;
    setNeedleDown(false);
    needleRef.current = false;
    setSideEnded(false);
    setSide(other);
    setTrackIndex(0);
    haptic(Haptics.ImpactFeedbackStyle.Heavy);
  }, [album, side, player, crackle]);

  /** Salta de pista dentro de la cara (gesto de girar el disco). */
  const skip = useCallback(
    (dir: 1 | -1) => {
      const next = trackIndex + dir;
      if (next < 0 || next >= tracks.length) return;
      haptic(Haptics.ImpactFeedbackStyle.Light);
      if (needleDown) player.pause();
      setTrackIndex(next);
    },
    [trackIndex, tracks.length, needleDown, player],
  );

  const duration = status.duration || 0;
  const currentTime = status.currentTime || 0;
  const trackProgress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const sideProgress = tracks.length ? (trackIndex + trackProgress) / tracks.length : 0;
  const hasOtherSide = album ? sideTracks(album, side === 'A' ? 'B' : 'A').length > 0 : false;

  return {
    album,
    side,
    tracks,
    track,
    trackIndex,
    needleDown,
    sideEnded,
    ambience,
    setAmbience,
    currentTime,
    duration,
    sideProgress,
    hasOtherSide,
    buffering,
    loadError,
    loadAlbum,
    dropNeedle,
    liftNeedle,
    flip,
    skip,
  };
}
