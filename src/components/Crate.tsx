import { memo, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Line, LinearGradient, Polygon, RadialGradient, Rect, Stop, Text as SvgText, Circle } from 'react-native-svg';
import type { Album } from '../types';
import { CoverArt } from './CoverArt';

type Props = {
  /** Discos de la caja; el primero es el que se ve delante. */
  albums: Album[];
  width: number;
  onNext: () => void;
  /** Vuelve al disco anterior (arrastrando hacia arriba). */
  onPrev: () => void;
  onOpen: (album: Album) => void;
  onLongPress: (album: Album) => void;
};

// Recorte del dibujo original que ocupa la caja expositora de metal.
const VX = 330;
const VY = 1160;
const VW = 940;
const VH = 1130;
export const CRATE_RATIO = VH / VW;
/** Portada de delante, en coordenadas del dibujo. */
const FRONT = { x: 440, y: 1500, size: 720 };
const LIP_Y = 2205;

const STRIP_COLORS = ['#2a9d8f', '#e9c46a', '#e4572e', '#606c38', '#8338ec', '#3a5a40', '#d62828', '#0b132b', '#1d3557', '#f4f1de', '#ffd6a5', '#264653'];

/** Lomos de los discos de atrás, cada vez más cerca y más altos (perspectiva). */
const STRIPS = Array.from({ length: 38 }, (_, i) => {
  const h = 14 + 0.7 * i;
  const w = 690 + 1.45 * i;
  const y = 1212 + 3.67 * i + 0.1 * i * i;
  const jitter = ((i * 37) % 11) - 5;
  return { x: 800 - w / 2 + jitter, y, w, h, i };
});

const Strips = memo(function Strips({ albums }: { albums: Album[] }) {
  const behind = albums.slice(1);
  return (
    <>
      {STRIPS.map(({ x, y, w, h, i }) => {
        // Los 14 de delante son los discos de verdad (repetidos si hay pocos); el resto, relleno.
        const fromFront = STRIPS.length - 1 - i;
        const album = behind.length && fromFront < 14 ? behind[fromFront % behind.length] : null;
        const id = `surco-tira-${i}`;
        return (
          <G key={i}>
            <Rect x={x - 3} y={y - 4} width={w + 6} height={8} fill="#000" opacity={0.3} />
            <Defs>
              <ClipPath id={id}>
                <Rect x={x} y={y} width={w} height={h} rx={2} />
              </ClipPath>
            </Defs>
            <G clipPath={`url(#${id})`}>
              {album ? (
                <CoverArt album={album} x={x} y={y} size={w} />
              ) : (
                <>
                  <Rect x={x} y={y} width={w} height={h} fill={STRIP_COLORS[i % STRIP_COLORS.length]} />
                  <Rect x={x + w * 0.2 + ((i * 53) % 200)} y={y} width={w * 0.25} height={h} fill={STRIP_COLORS[(i * 5 + 3) % STRIP_COLORS.length]} opacity={0.8} />
                </>
              )}
            </G>
            <Rect x={x} y={y} width={w} height={1.6} fill="#fff" opacity={0.5} />
            <Rect x={x} y={y} width={w} height={h} fill="url(#surco-stripShade)" />
          </G>
        );
      })}
    </>
  );
});

function CrateBack({ albums, width, height }: { albums: Album[]; width: number; height: number }) {
  const next = albums[1];
  return (
    <Svg width={width} height={height} viewBox={`${VX} ${VY} ${VW} ${VH}`}>
      <Defs>
        <LinearGradient id="surco-walnut" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#5d636b" />
          <Stop offset="0.35" stopColor="#d4d8dc" />
          <Stop offset="0.6" stopColor="#9aa0a8" />
          <Stop offset="1" stopColor="#4e545b" />
        </LinearGradient>
        <LinearGradient id="surco-walnutV" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#e6e9ec" />
          <Stop offset="0.35" stopColor="#b3b8be" />
          <Stop offset="0.7" stopColor="#8d939a" />
          <Stop offset="1" stopColor="#5f656c" />
        </LinearGradient>
        <LinearGradient id="surco-inside" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#16181b" />
          <Stop offset="1" stopColor="#2a2d31" />
        </LinearGradient>
        <LinearGradient id="surco-stripShade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff" stopOpacity="0.12" />
          <Stop offset="0.6" stopColor="#000" stopOpacity="0.1" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </LinearGradient>
        <RadialGradient id="surco-crateShadow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#000" stopOpacity="0.35" />
          <Stop offset="1" stopColor="#000" stopOpacity="0" />
        </RadialGradient>
        <ClipPath id="surco-bin">
          <Polygon points="438,1200 1162,1200 1205,2205 395,2205" />
        </ClipPath>
      </Defs>
      <Polygon points="438,1200 1162,1200 1205,2205 395,2205" fill="url(#surco-inside)" />
      <G clipPath="url(#surco-bin)">
        <Strips albums={albums} />
        {next && (
          <>
            <CoverArt album={next} x={FRONT.x} y={FRONT.y} size={FRONT.size} />
            <Rect x={FRONT.x} y={FRONT.y} width={FRONT.size} height={FRONT.size} fill="#000" opacity={0.35} />
          </>
        )}
        <Rect x={FRONT.x - 6} y={FRONT.y - 14} width={FRONT.size + 12} height={22} fill="#000" opacity={0.35} />
      </G>
      {/* Borde de atrás y paredes laterales de metal */}
      <Rect x={400} y={1174} width={800} height={30} rx={4} fill="url(#surco-walnutV)" />
      <Rect x={400} y={1174} width={800} height={3} fill="#fff" opacity={0.2} />
      <Polygon points="400,1174 438,1174 395,2265 340,2265" fill="url(#surco-walnut)" />
      <Polygon points="1200,1174 1162,1174 1205,2265 1260,2265" fill="url(#surco-walnut)" />
      <Line x1={438} y1={1174} x2={395} y2={2265} stroke="#fff" strokeWidth={2} opacity={0.6} />
      <Line x1={1162} y1={1174} x2={1205} y2={2265} stroke="#fff" strokeWidth={2} opacity={0.6} />
    </Svg>
  );
}

const RIVETS = [366, 600, 1000, 1234];

const CrateLip = memo(function CrateLip({ width, height }: { width: number; height: number }) {
  return (
    <Svg pointerEvents="none" width={width} height={height} viewBox={`${VX} ${VY} ${VW} ${VH}`} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="surco-lip" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#e6e9ec" />
          <Stop offset="0.35" stopColor="#b3b8be" />
          <Stop offset="0.7" stopColor="#8d939a" />
          <Stop offset="1" stopColor="#5f656c" />
        </LinearGradient>
        <RadialGradient id="surco-rivet" cx="35%" cy="30%" r="70%">
          <Stop offset="0" stopColor="#ffffff" />
          <Stop offset="1" stopColor="#7d8288" />
        </RadialGradient>
      </Defs>
      <Rect x={340} y={LIP_Y} width={920} height={70} rx={6} fill="url(#surco-lip)" />
      <Rect x={340} y={LIP_Y} width={920} height={4} rx={2} fill="#fff" opacity={0.25} />
      <Rect x={650} y={2225} width={300} height={32} rx={3} fill="#24272b" stroke="#e3e6e9" strokeWidth={1.5} />
      {RIVETS.map((x) => (
        <G key={x}>
          <Circle cx={x + 1} cy={2242} r={7} fill="#000" opacity={0.35} />
          <Circle cx={x} cy={2240} r={6.5} fill="url(#surco-rivet)" />
        </G>
      ))}
      <SvgText x={800} y={2247} textAnchor="middle" fontSize={17} fontWeight="bold" letterSpacing={6} fill="#eef0f2">
        SURCO · DISCOS
      </SvgText>
    </Svg>
  );
});

/**
 * Caja expositora de metal con los discos. Arrastra la portada de delante hacia abajo para
 * pasar al siguiente disco, o hacia arriba para volver al anterior; tócala para verla en grande;
 * mantenla pulsada para quitar el disco.
 */
export function Crate({ albums, width, onNext, onPrev, onOpen, onLongPress }: Props) {
  const s = width / VW;
  const height = VH * s;
  const front = albums[0];
  // El anterior es el último de la lista (la caja da la vuelta). Con un solo disco no hay anterior.
  const prev = albums.length > 1 ? albums[albums.length - 1] : null;

  const fold = useRef(new Animated.Value(0)).current; // 0 = de pie, 1 = tumbada hacia delante
  const lift = useRef(new Animated.Value(0)).current; // la siguiente sube un poco al aparecer
  const rise = useRef(new Animated.Value(0)).current; // el disco anterior: 0 = tumbado, 1 = de pie delante
  const busy = useRef(false);
  const live = useRef({ front, prev, onNext, onPrev, onOpen, onLongPress, s });
  live.current = { front, prev, onNext, onPrev, onOpen, onLongPress, s };

  const flip = () => {
    busy.current = true;
    Animated.timing(fold, { toValue: 1, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: false }).start(() => {
      live.current.onNext();
      fold.setValue(0.15);
      lift.setValue(1);
      Animated.parallel([
        Animated.timing(fold, { toValue: 0, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: false }),
        Animated.timing(lift, { toValue: 0, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: false }),
      ]).start(() => {
        busy.current = false;
      });
    });
  };

  // Al revés que flip: el disco anterior, que estaba tumbado delante, se levanta y tapa al actual.
  const flipBack = () => {
    busy.current = true;
    Animated.timing(rise, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(() => {
      live.current.onPrev();
      // Espera a que la caja se pinte con el anterior delante antes de quitar la capa que se ha levantado.
      requestAnimationFrame(() => {
        rise.setValue(0);
        busy.current = false;
      });
    });
  };

  const pan = useMemo(() => {
    let t0 = 0;
    let moved = 0;
    let p = 0; // hacia abajo: siguiente
    let up = 0; // hacia arriba: anterior
    let longTimer: ReturnType<typeof setTimeout> | null = null;
    let longFired = false;
    const clearLong = () => {
      if (longTimer) clearTimeout(longTimer);
      longTimer = null;
    };
    const settle = () =>
      Animated.parallel([
        Animated.timing(fold, { toValue: 0, duration: 200, useNativeDriver: false }),
        Animated.timing(rise, { toValue: 0, duration: 200, useNativeDriver: false }),
      ]).start();
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !busy.current && !!live.current.front,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        t0 = Date.now();
        moved = 0;
        p = 0;
        up = 0;
        longFired = false;
        clearLong();
        longTimer = setTimeout(() => {
          if (moved < 12 && live.current.front) {
            longFired = true;
            live.current.onLongPress(live.current.front);
          }
        }, 650);
      },
      onPanResponderMove: (_, g) => {
        moved = Math.max(moved, Math.hypot(g.dx, g.dy));
        if (moved >= 12) clearLong();
        const dist = 420 * live.current.s;
        p = Math.min(1, Math.max(0, g.dy / dist));
        up = live.current.prev ? Math.min(1, Math.max(0, -g.dy / dist)) : 0;
        fold.setValue(p * 0.85);
        rise.setValue(up * 0.85);
      },
      onPanResponderRelease: () => {
        clearLong();
        if (longFired) return settle();
        if (p > 0.2) return flip();
        if (up > 0.2) return flipBack();
        settle();
        // Un toque se mide en píxeles de pantalla: el temblor del dedo no lo estropea.
        if (moved < 12 && Date.now() - t0 < 600 && live.current.front) live.current.onOpen(live.current.front);
      },
      onPanResponderTerminate: () => {
        clearLong();
        settle();
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const frontSize = FRONT.size * s;
  const visibleH = (LIP_Y - FRONT.y) * s;
  const scaleY = fold.interpolate({ inputRange: [0, 1], outputRange: [1, 0.02] });
  const shade = fold.interpolate({ inputRange: [0, 1], outputRange: [0, 0.5] });
  const riseScale = rise.interpolate({ inputRange: [0, 1], outputRange: [0.02, 1] });
  const riseShade = rise.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });
  const riseOpacity = rise.interpolate({ inputRange: [0, 0.01, 1], outputRange: [0, 1, 1] });
  const translateY = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -16 * s] });

  return (
    <View style={{ width, height }}>
      <CrateBack albums={albums} width={width} height={height} />
      {front && (
        <View style={{ position: 'absolute', left: (FRONT.x - VX) * s, top: (FRONT.y - VY) * s, width: frontSize, height: visibleH, overflow: 'hidden' }}>
          <Animated.View
            {...pan.panHandlers}
            accessibilityRole="button"
            accessibilityLabel={`${front.title}, de ${front.artist}. Toca para ver la carátula; arrastra hacia abajo para pasar al siguiente disco o hacia arriba para volver al anterior`}
            style={{ width: frontSize, height: frontSize, transformOrigin: 'bottom', transform: [{ translateY }, { scaleY }] }}
          >
            <Svg width={frontSize} height={frontSize} viewBox="0 0 720 720">
              <Defs>
                <LinearGradient id="surco-coverSheen" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#fff" stopOpacity="0.22" />
                  <Stop offset="0.4" stopColor="#fff" stopOpacity="0" />
                  <Stop offset="1" stopColor="#000" stopOpacity="0.18" />
                </LinearGradient>
              </Defs>
              <CoverArt album={front} x={0} y={0} size={720} />
              <Rect width={720} height={720} rx={4} fill="url(#surco-coverSheen)" />
              <Rect width={720} height={720} rx={4} fill="none" stroke="#000" strokeOpacity={0.3} />
            </Svg>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: shade }]} />
          </Animated.View>
          {prev && (
            // El disco anterior, tumbado hacia delante, que se levanta al arrastrar hacia arriba.
            <Animated.View
              pointerEvents="none"
              style={{ position: 'absolute', left: 0, top: 0, width: frontSize, height: frontSize, opacity: riseOpacity, transformOrigin: 'bottom', transform: [{ scaleY: riseScale }] }}
            >
              <Svg width={frontSize} height={frontSize} viewBox="0 0 720 720">
                <Defs>
                  <LinearGradient id="surco-prevSheen" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#fff" stopOpacity="0.22" />
                    <Stop offset="0.4" stopColor="#fff" stopOpacity="0" />
                    <Stop offset="1" stopColor="#000" stopOpacity="0.18" />
                  </LinearGradient>
                </Defs>
                <CoverArt album={prev} x={0} y={0} size={720} />
                <Rect width={720} height={720} rx={4} fill="url(#surco-prevSheen)" />
                <Rect width={720} height={720} rx={4} fill="none" stroke="#000" strokeOpacity={0.3} />
              </Svg>
              <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: riseShade }]} />
            </Animated.View>
          )}
        </View>
      )}
      <CrateLip width={width} height={height} />
    </View>
  );
}
