import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { CHANGE_MS, createMotor, motorSpeed, motorTo, volumeAt } from './motor';
import { fileKey, sideEntries, trackEnd, trackSide } from './library';
import { getStreamSource } from './onedrive/graph';
import type { Album, Ambience, Rpm, Side, Track } from './types';

const crackleSource = require('../assets/audio/crackle.wav');
const CRACKLE_VOLUME: Record<Ambience, number> = { 0: 0, 1: 0.12, 2: 0.25, 3: 0.4 };
/** Cada cuánto se ajusta el sonido a la velocidad del plato. */
const TICK_MS = 60;
/** Lo más lento que admite el reproductor de Android. */
const MIN_RATE = 0.1;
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
  const ambienceRef = useRef<Ambience>(2);
  ambienceRef.current = ambience;
  const [rpm, setRpmState] = useState<Rpm>(33);

  /** El motor está en marcha. Con la aguja puesta y el motor parado, la música espera ahí. */
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const motor = useRef(createMotor()).current;
  const pitchRef = useRef(0);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Última velocidad y volumen enviados al reproductor, para no repetirlos. */
  const sent = useRef({ rate: 0, volume: -1, crackle: -1 });
  /** Enlace de OneDrive que se está pidiendo y posición a la que habrá que ir cuando llegue. */
  const linkPending = useRef<{ key: string | null; target: number } | null>(null);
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
    // El tono cambia con la velocidad, como en un disco de verdad.
    player.shouldCorrectPitch = false;
  }, [crackle, player]);

  const getSpeed = useCallback(() => motorSpeed(motor, Date.now()), [motor]);
  /** Velocidad que piden los botones 33/45 y el pitch. */
  const wantedSpeed = () => RATE[rpmRef.current] * (1 + pitchRef.current);

  const stopTicker = () => {
    if (ticker.current) clearInterval(ticker.current);
    ticker.current = null;
  };

  /** Pone el sonido a la velocidad que lleva el plato. Al pararse del todo, deja la música en pausa. */
  const syncSound = useCallback(() => {
    const now = Date.now();
    const speed = motorSpeed(motor, now);
    if (!runningRef.current && speed === 0) {
      stopTicker();
      player.pause();
      crackle.pause();
      return;
    }
    // Lloro y trémolo ("wow & flutter") en el nivel fuerte: la velocidad oscila un pelín.
    const wow = ambienceRef.current === 3 ? 0.004 * Math.sin(2 * Math.PI * 0.55 * (now / 1000)) : 0;
    const rate = Math.max(MIN_RATE, speed * (1 + wow));
    const last = sent.current;
    if (Math.abs(rate - last.rate) >= 0.0008 || (rate !== last.rate && motor.to === speed && !wow)) {
      player.setPlaybackRate(rate);
      last.rate = rate;
    }
    const volume = volumeAt(speed);
    if (volume !== last.volume) {
      player.volume = volume;
      last.volume = volume;
    }
    const noise = CRACKLE_VOLUME[ambienceRef.current] * volume;
    if (noise !== last.crackle) {
      crackle.volume = noise;
      last.crackle = noise;
    }
  }, [motor, player, crackle]);

  /** Empieza (o sigue) a sonar con la aguja puesta, a la velocidad que lleve el plato. */
  const startSound = useCallback(() => {
    if (runningRef.current) motorTo(motor, wantedSpeed(), Date.now());
    else if (motorSpeed(motor, Date.now()) === 0) return; // parado: la aguja espera en su sitio
    sent.current = { rate: 0, volume: -1, crackle: -1 };
    syncSound();
    player.play();
    if (ambienceRef.current > 0) crackle.play();
    stopTicker();
    ticker.current = setInterval(syncSound, TICK_MS);
  }, [motor, player, crackle, syncSound]);

  const setMotorOn = (on: boolean) => {
    runningRef.current = on;
    setRunning(on);
    if (!on) motorTo(motor, 0, Date.now());
  };

  /** Corta el sonido (aguja levantada) y deja que el plato se frene solo. */
  const silence = useCallback(() => {
    stopTicker();
    player.pause();
    crackle.pause();
    setMotorOn(false);
    setNeedleDown(false);
    needleRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, crackle]);

  const playCurrent = useCallback(
    async (seek: boolean, resumeAt?: number) => {
      if (!album || !track) return;
      const key = fileKey(track);
      // Retomar tras un corte: se pide un enlace nuevo y se vuelve a la misma posición.
      if (resumeAt != null) loadedFile.current = null;
      const target = resumeAt ?? start;
      // Ya se está pidiendo este archivo: sonará al llegar, en la canción que toque.
      if (linkPending.current?.key === key && loadedFile.current === key) {
        if (seek) linkPending.current.target = target;
        return;
      }
      if (loadedFile.current !== key) {
        loadedFile.current = key;
        setLoadError(null);
        let source: Track['source'];
        let goTo = target;
        if (track.oneDriveId) {
          setBuffering(true);
          const link = { key, target };
          linkPending.current = link;
          try {
            source = await getStreamSource(track.oneDriveId);
          } catch (e) {
            if (linkPending.current !== link) return;
            linkPending.current = null;
            setBuffering(false);
            if (loadedFile.current === key) {
              loadedFile.current = null;
              setLoadError(e instanceof Error ? e.message : String(e));
              silence();
            }
            return;
          }
          // Mientras llegaba el enlace, el usuario pudo cambiar de disco.
          if (linkPending.current !== link) return;
          linkPending.current = null;
          setBuffering(false);
          if (loadedFile.current !== key) return;
          goTo = link.target;
        } else {
          linkPending.current = null;
          setBuffering(false);
          source = track.source;
        }
        player.replace(source ?? null);
        pendingSeek.current = goTo > 0 ? goTo : null;
        expectAt.current = goTo;
        expectSince.current = Date.now();
        lastGood.current = goTo;
        // ...o levantar la aguja: la canción queda cargada, pero no suena.
        if (!needleRef.current) return;
      } else if (seek) {
        expectAt.current = start;
        expectSince.current = Date.now();
        lastGood.current = start;
        player.seekTo(start).catch(() => {});
      }
      startSound();
    },
    [album, track, start, player, startSound, silence],
  );

  // El salto al inicio de la canción, en cuanto el archivo nuevo está cargado.
  useEffect(() => {
    if (pendingSeek.current != null && status.isLoaded && status.duration > 0) {
      const t = pendingSeek.current;
      pendingSeek.current = null;
      player.seekTo(t).catch(() => {});
    }
  }, [status.isLoaded, status.duration, player]);

  // Al cambiar de pista con la aguja puesta, la siguiente suena a la velocidad que lleve el plato.
  useEffect(() => {
    if (flowedOn.current) {
      flowedOn.current = false;
      return;
    }
    if (needleDown && !sideEnded) playCurrent(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackIndex, album?.id, side]);

  const endSide = useCallback(() => {
    silence();
    setSideEnded(true);
    haptic(Haptics.ImpactFeedbackStyle.Light);
  }, [silence]);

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
        silence();
        loadedFile.current = null;
        setLoadError(`OneDrive cortó la canción (${reason}). Vuelve a bajar la aguja para reintentar.`);
        return true;
      }
      retries.current += 1;
      playCurrent(false, Math.max(0, lastGood.current - 1));
      return true;
    },
    [track, silence, playCurrent],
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

  // Al cambiar el "sonido de vinilo" mientras gira el disco (el volumen lo ajusta syncSound).
  useEffect(() => {
    if (!ticker.current) return;
    if (ambience > 0) crackle.play();
    else crackle.pause();
  }, [ambience, crackle]);

  useEffect(() => stopTicker, []);

  const setRpm = useCallback(
    (v: Rpm) => {
      rpmRef.current = v;
      setRpmState(v);
      haptic(Haptics.ImpactFeedbackStyle.Light);
      if (motor.to > 0) motorTo(motor, wantedSpeed(), Date.now(), CHANGE_MS);
    },
    [motor],
  );

  /** Pitch: de -0,08 a +0,08 sobre la velocidad elegida. Se queda puesto al cambiar de disco. */
  const setPitch = useCallback(
    (v: number) => {
      pitchRef.current = v;
      if (motor.to <= 0) return;
      // Si el plato aún está arrancando, sigue arrancando hacia la velocidad nueva.
      const left = motor.since + motor.ms - Date.now();
      motorTo(motor, wantedSpeed(), Date.now(), Math.max(100, left));
    },
    [motor],
  );

  const dropNeedle = useCallback(() => {
    if (!album || !track) return;
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    setSideEnded(false);
    setLoadError(null);
    retries.current = 0;
    setNeedleDown(true);
    needleRef.current = true;
    setMotorOn(true);
    // Si la aguja estaba levantada a media canción, sigue donde se quedó; si no, va a su inicio.
    const pos = player.currentTime || 0;
    const inside = pos >= start - 0.5 && (end == null || pos < end);
    playCurrent(!inside);
  }, [album, track, playCurrent, player, start, end]);

  const liftNeedle = useCallback(() => {
    silence();
    haptic(Haptics.ImpactFeedbackStyle.Light);
  }, [silence]);

  /**
   * Botón de marcha y parada. Al parar, el disco y la música frenan poco a poco con la aguja
   * apoyada; al volver a pulsar, la canción sigue desde ese punto cogiendo velocidad.
   */
  const toggleMotor = useCallback(() => {
    if (!needleRef.current) {
      dropNeedle();
      return;
    }
    haptic(Haptics.ImpactFeedbackStyle.Light);
    if (runningRef.current) {
      setMotorOn(false);
      return;
    }
    setMotorOn(true);
    retries.current = 0;
    expectSince.current = Date.now();
    playCurrent(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropNeedle, playCurrent]);

  const reset = () => {
    retries.current = 0;
    expectAt.current = null;
    silence();
    pendingSeek.current = null;
    setLoadError(null);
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
    setMotorOn(true);
    playCurrent(true);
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
    running,
    getSpeed,
    sideEnded,
    ambience,
    setAmbience,
    rpm,
    setRpm,
    setPitch,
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
    toggleMotor,
    flip,
    skip,
  };
}
