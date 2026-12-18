import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { fileKey, sideEntries, trackEnd, trackSide } from './library';
import { getStreamUrl } from './onedrive/graph';
import type { Album, Ambience, Rpm, Side, Track } from './types';

const crackleSource = require('../assets/audio/crackle.wav');
const CRACKLE_VOLUME: Record<Ambience, number> = { 0: 0, 1: 0.12, 2: 0.25, 3: 0.4 };
/** Tiempo que tarda el plato en llegar a su velocidad al bajar la aguja. */
const SPIN_UP_MS = 900;
/** A 45 rpm, un disco de 33⅓ suena más rápido y más agudo, como en un tocadiscos de verdad. */
const RATE: Record<Rpm, number> = { 33: 1, 45: 45 / (100 / 3) };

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
  const [rpm, setRpmState] = useState<Rpm>(33);

  const rampTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wowTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Archivo cargado en el reproductor (varias canciones pueden compartirlo). */
  const loadedFile = useRef<string | null>(null);
  /** Salto pendiente hasta que el archivo recién cargado esté listo. */
  const pendingSeek = useRef<number | null>(null);
  /** La pista cambió sola porque la música siguió: no hay que saltar a su inicio. */
  const flowedOn = useRef(false);
  /**
   * Posición a la que tiene que llegar el reproductor tras cargar un archivo o saltar. Mientras
   * no llega, la posición que informa es vieja y no sirve para decidir que la canción acabó.
   */
  const expectAt = useRef<number | null>(null);
  const expectSince = useRef(0);
  /** Última posición en la que se oyó música: desde ahí se retoma si el streaming se corta. */
  const lastGood = useRef(0);
  /** Reintentos seguidos tras un corte del streaming de OneDrive. */
  const retries = useRef(0);
  /** Copia de needleDown para leerla tras esperas asíncronas (enlaces de OneDrive). */
  const needleRef = useRef(false);
  const rpmRef = useRef<Rpm>(33);
  const [buffering, setBuffering] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Pedido de "toca esta canción" desde la contraportada; se cumple tras cargar el disco. */
  const [autoPlay, setAutoPlay] = useState(0);

  useEffect(() => {
    needleRef.current = needleDown;
  }, [needleDown]);

  const entries = album ? sideEntries(album, side) : [];
  const tracks = entries.map((e) => e.track);
  const entry = entries[trackIndex];
  const track: Track | undefined = entry?.track;
  const start = track?.start ?? 0;
  const end = album && entry ? trackEnd(album, entry.index) : undefined;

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
    const begin = Date.now();
    const target = RATE[rpmRef.current];
    player.setPlaybackRate(target * 0.55);
    rampTimer.current = setInterval(() => {
      const t = Math.min(1, (Date.now() - begin) / SPIN_UP_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      player.setPlaybackRate(RATE[rpmRef.current] * (0.55 + 0.45 * eased));
      if (t >= 1 && rampTimer.current) {
        clearInterval(rampTimer.current);
        rampTimer.current = null;
      }
    }, 50);
  }, [player]);

  const playCurrent = useCallback(
    async (withSpinUp: boolean, seek: boolean, resumeAt?: number) => {
      if (!album || !track) return;
      const key = fileKey(track);
      // Retomar tras un corte: se pide un enlace nuevo y se vuelve a la misma posición.
      if (resumeAt != null) loadedFile.current = null;
      const target = resumeAt ?? start;
      if (loadedFile.current !== key) {
        loadedFile.current = key;
        setLoadError(null);
        let source: Track['source'];
        if (track.oneDriveId) {
          setBuffering(true);
          try {
            source = { uri: await getStreamUrl(track.oneDriveId) };
          } catch (e) {
            setBuffering(false);
            if (loadedFile.current === key) {
              loadedFile.current = null;
              setLoadError(e instanceof Error ? e.message : String(e));
              setNeedleDown(false);
              needleRef.current = false;
            }
            return;
          }
          setBuffering(false);
          // Mientras llegaba el enlace, el usuario pudo cambiar de disco.
          if (loadedFile.current !== key) return;
        } else {
          source = track.source;
        }
        player.replace(source ?? null);
        pendingSeek.current = target > 0 ? target : null;
        expectAt.current = target;
        expectSince.current = Date.now();
        lastGood.current = target;
        // ...o levantar la aguja: la canción queda cargada, pero no suena.
        if (!needleRef.current) return;
      } else if (seek) {
        expectAt.current = start;
        expectSince.current = Date.now();
        lastGood.current = start;
        player.seekTo(start).catch(() => {});
      }
      player.play();
      if (withSpinUp && resumeAt == null) spinUp();
      else player.setPlaybackRate(RATE[rpmRef.current]);
      crackle.volume = CRACKLE_VOLUME[ambience];
      if (ambience > 0) crackle.play();
    },
    [album, track, start, player, crackle, ambience, spinUp],
  );

  // El salto al inicio de la canción, en cuanto el archivo nuevo está cargado.
  useEffect(() => {
    if (pendingSeek.current != null && status.isLoaded && status.duration > 0) {
      const t = pendingSeek.current;
      pendingSeek.current = null;
      player.seekTo(t).catch(() => {});
    }
  }, [status.isLoaded, status.duration, player]);

  // Al cambiar de pista con la aguja puesta, la siguiente suena sin rampa de arranque.
  useEffect(() => {
    if (flowedOn.current) {
      flowedOn.current = false;
      return;
    }
    if (needleDown && !sideEnded) playCurrent(false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIndex, album?.id, side]);

  const endSide = useCallback(() => {
    stopTimers();
    player.pause();
    crackle.pause();
    setNeedleDown(false);
    needleRef.current = false;
    setSideEnded(true);
    haptic(Haptics.ImpactFeedbackStyle.Light);
  }, [player, crackle]);

  // Cuando el reproductor llega a donde se le mandó, su posición vuelve a ser fiable.
  useEffect(() => {
    const t = status.currentTime || 0;
    if (expectAt.current != null) {
      const arrived = status.isLoaded && status.playing && t >= expectAt.current - 1 && t < expectAt.current + 5;
      // Si el salto nunca se confirma, a los 15 s se da por bueno lo que haya.
      const tooLong = status.isLoaded && status.playing && Date.now() - expectSince.current > 15000;
      if (arrived || tooLong) expectAt.current = null;
      return;
    }
    if (status.playing && t > 0) {
      lastGood.current = t;
      if (t - (track?.start ?? 0) > 20) retries.current = 0; // ya suena con normalidad
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.currentTime, status.isLoaded, status.playing]);

  /**
   * El streaming de OneDrive puede cortarse (enlace caducado, red que falla): el reproductor lo
   * da por terminado o da un error. Se pide un enlace nuevo y se sigue donde se quedó.
   */
  const recover = useCallback(
    (reason: string) => {
      if (!track?.oneDriveId || !needleRef.current) return false;
      if (retries.current >= 3) {
        stopTimers();
        player.pause();
        crackle.pause();
        setNeedleDown(false);
        needleRef.current = false;
        loadedFile.current = null;
        setLoadError(`OneDrive cortó la canción (${reason}). Vuelve a bajar la aguja para reintentar.`);
        return true;
      }
      retries.current += 1;
      playCurrent(false, false, Math.max(0, lastGood.current - 1));
      return true;
    },
    [track, player, crackle, playCurrent],
  );

  // Error del reproductor: con OneDrive se reintenta; si no, se avisa.
  useEffect(() => {
    if (!status.error || !needleRef.current) return;
    if (!recover(status.error)) setLoadError(`No se pudo reproducir: ${status.error}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.error]);

  // Fin de archivo: pasa a la siguiente pista o, al acabar la cara, levanta la aguja.
  useEffect(() => {
    if (!status.didJustFinish || !needleDown) return;
    // ¿Terminó de verdad o se cortó el streaming antes de tiempo?
    const fileEnd = Math.max(status.duration || 0, album?.duration || 0);
    const premature = expectAt.current != null || (fileEnd > 0 ? lastGood.current < fileEnd - 5 : lastGood.current < 60);
    if (premature && recover('terminó antes de tiempo')) return;
    if (trackIndex + 1 < tracks.length) setTrackIndex((i) => i + 1);
    else endSide();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.didJustFinish]);

  // Disco entero en un archivo: al llegar al inicio de la canción siguiente, la música sigue
  // sola (sin saltos). Al acabar la última canción de la cara, la aguja se levanta.
  const currentTime = status.currentTime || 0;
  useEffect(() => {
    if (!needleDown || end == null || pendingSeek.current != null || expectAt.current != null || currentTime < end - 0.05) return;
    if (trackIndex + 1 < tracks.length && fileKey(tracks[trackIndex + 1]) === fileKey(track)) {
      flowedOn.current = true;
      setTrackIndex(trackIndex + 1);
    } else {
      endSide();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTime]);

  // Lloro y trémolo ("wow & flutter") en el nivel fuerte: la velocidad oscila un pelín.
  useEffect(() => {
    if (wowTimer.current) clearInterval(wowTimer.current);
    wowTimer.current = null;
    if (!needleDown || ambience < 3) return;
    const t0 = Date.now();
    wowTimer.current = setInterval(() => {
      if (rampTimer.current) return;
      const t = (Date.now() - t0) / 1000;
      player.setPlaybackRate(RATE[rpmRef.current] * (1 + 0.004 * Math.sin(2 * Math.PI * 0.55 * t)));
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

  const setRpm = useCallback(
    (v: Rpm) => {
      rpmRef.current = v;
      setRpmState(v);
      haptic(Haptics.ImpactFeedbackStyle.Light);
      if (needleRef.current && !rampTimer.current) player.setPlaybackRate(RATE[v]);
    },
    [player],
  );

  const dropNeedle = useCallback(() => {
    if (!album || !track) return;
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    setSideEnded(false);
    setLoadError(null);
    retries.current = 0;
    setNeedleDown(true);
    needleRef.current = true;
    // Si la aguja estaba levantada a media canción, sigue donde se quedó; si no, va a su inicio.
    const pos = player.currentTime || 0;
    const inside = pos >= start - 0.5 && (end == null || pos < end);
    playCurrent(true, !inside);
  }, [album, track, playCurrent, player, start, end]);

  const liftNeedle = useCallback(() => {
    stopTimers();
    player.pause();
    crackle.pause();
    setNeedleDown(false);
    needleRef.current = false;
    haptic(Haptics.ImpactFeedbackStyle.Light);
  }, [player, crackle]);

  const reset = () => {
    retries.current = 0;
    expectAt.current = null;
    stopTimers();
    player.pause();
    crackle.pause();
    pendingSeek.current = null;
    setLoadError(null);
    setNeedleDown(false);
    needleRef.current = false;
    setSideEnded(false);
  };

  const loadAlbum = useCallback(
    (next: Album | null) => {
      reset();
      loadedFile.current = null;
      setSide('A');
      setTrackIndex(0);
      setAlbum(next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player, crackle],
  );

  /**
   * Pone un disco en el plato y hace sonar una de sus canciones (índice en el disco entero).
   * Si el disco ya estaba puesto, la aguja se levanta y se vuelve a bajar en su surco.
   */
  const playTrack = useCallback(
    (next: Album, index: number) => {
      const s = trackSide(next, Math.max(0, index));
      const pos = sideEntries(next, s).findIndex((e) => e.index === Math.max(0, index));
      reset();
      if (album?.id !== next.id) loadedFile.current = null;
      setAlbum(next);
      setSide(s);
      setTrackIndex(Math.max(0, pos));
      setAutoPlay((n) => n + 1);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [album, player, crackle],
  );

  useEffect(() => {
    if (!autoPlay || !album || !track) return;
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    setNeedleDown(true);
    needleRef.current = true;
    playCurrent(true, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay]);

  /** Actualiza el disco puesto cuando cambia por fuera (por ejemplo, al separar sus canciones). */
  const refreshAlbum = useCallback(
    (next: Album) => {
      if (album?.id !== next.id) return;
      if (next.tracks.length !== album.tracks.length) {
        // Cambió la lista de canciones: se empieza la cara A desde el principio.
        reset();
        setSide('A');
        setTrackIndex(0);
      }
      setAlbum(next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [album, player, crackle],
  );

  const otherSide: Side = side === 'A' ? 'B' : 'A';
  const hasOtherSide = album ? sideEntries(album, otherSide).length > 0 : false;

  const flip = useCallback(() => {
    if (!album || !hasOtherSide) return;
    reset();
    setSide(otherSide);
    setTrackIndex(0);
    haptic(Haptics.ImpactFeedbackStyle.Heavy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album, hasOtherSide, otherSide, player, crackle]);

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

  const fileDuration = status.duration || 0;
  const trackDuration = Math.max(0, (end ?? (fileDuration || album?.duration || 0)) - start);
  const trackTime = Math.max(0, Math.min(trackDuration || Infinity, currentTime - start));
  const trackProgress = trackDuration > 0 ? Math.min(1, trackTime / trackDuration) : 0;
  const sideProgress = tracks.length ? (trackIndex + trackProgress) / tracks.length : 0;

  return {
    album,
    side,
    tracks,
    track,
    /** Posición de la pista en el disco entero (para la contraportada). */
    albumIndex: entry?.index ?? -1,
    trackIndex,
    needleDown,
    sideEnded,
    ambience,
    setAmbience,
    rpm,
    setRpm,
    currentTime: trackTime,
    duration: trackDuration,
    sideProgress,
    hasOtherSide,
    buffering,
    loadError,
    loadAlbum,
    playTrack,
    refreshAlbum,
    dropNeedle,
    liftNeedle,
    flip,
    skip,
  };
}
