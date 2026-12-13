import { useEffect, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';
import type { Album, Side } from '../types';
import { Record } from './Record';
import { Tonearm } from './Tonearm';

type Props = {
  size: number;
  album: Album | null;
  side: Side;
  needleDown: boolean;
  sideProgress: number;
  onDrop: () => void;
  onLift: () => void;
  onSkip: (dir: 1 | -1) => void;
};

/** 33⅓ rpm = una vuelta cada 1,8 s. */
const DEG_PER_SEC = 360 / 1.8;

export function Turntable({ size, album, side, needleDown, sideProgress, onDrop, onLift, onSkip }: Props) {
  const platterR = size * 0.4;
  const cx = size * 0.45;
  const cy = size * 0.5;

  // Giro del disco: la velocidad sube y baja poco a poco, como un plato de verdad.
  const angle = useRef(new Animated.Value(0)).current;
  const state = useRef({ angle: 0, speed: 0, target: 0, nudge: 0 });
  useEffect(() => {
    state.current.target = needleDown ? 1 : 0;
  }, [needleDown]);
  useEffect(() => {
    let raf = 0;
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = state.current;
      const rate = s.target > s.speed ? 1.2 : 0.7; // arranca más rápido de lo que frena
      s.speed += Math.sign(s.target - s.speed) * Math.min(Math.abs(s.target - s.speed), rate * dt);
      s.angle = (s.angle + s.speed * DEG_PER_SEC * dt + s.nudge) % 360;
      s.nudge = 0;
      angle.setValue(s.angle);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [angle]);

  // Deslizar sobre el disco = girarlo con la mano para cambiar de pista.
  const lastDx = useRef(0);
  const recordPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6,
      onPanResponderGrant: () => {
        lastDx.current = 0;
      },
      onPanResponderMove: (_, g) => {
        state.current.nudge += (g.dx - lastDx.current) * 0.8;
        lastDx.current = g.dx;
      },
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 50) skipRef.current(g.dx > 0 ? 1 : -1);
      },
    }),
  ).current;
  const skipRef = useRef(onSkip);
  skipRef.current = onSkip;

  const rotate = angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });
  const recordSize = platterR * 2 * 0.97;

  return (
    <View style={{ width: size, height: size }}>
      {/* Base de madera */}
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="wood" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#5a3b24" />
            <Stop offset="1" stopColor="#3a2617" />
          </LinearGradient>
        </Defs>
        <Rect x={2} y={2} width={size - 4} height={size - 4} rx={size * 0.05} fill="url(#wood)" />
        <Circle cx={cx} cy={cy} r={platterR} fill="#2a2a2a" />
        <Circle cx={cx} cy={cy} r={platterR * 0.985} fill="#1a1a1a" />
        {/* Botón de velocidad, decorativo */}
        <Circle cx={size * 0.12} cy={size * 0.9} r={size * 0.03} fill="#c9c1b0" />
        <Circle cx={size * 0.12} cy={size * 0.9} r={size * 0.012} fill={needleDown ? colors.mustard : '#555'} />
      </Svg>

      {album && (
        <Animated.View
          {...recordPan.panHandlers}
          style={{
            position: 'absolute',
            left: cx - recordSize / 2,
            top: cy - recordSize / 2,
            width: recordSize,
            height: recordSize,
            transform: [{ rotate }],
          }}
        >
          <Record size={recordSize} album={album} side={side} />
        </Animated.View>
      )}

      {/* Brillo fijo sobre el vinilo (no gira) */}
      {album && (
        <Svg
          pointerEvents="none"
          width={recordSize}
          height={recordSize}
          style={{ position: 'absolute', left: cx - recordSize / 2, top: cy - recordSize / 2 }}
        >
          <Defs>
            <LinearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0.2" stopColor="#fff" stopOpacity="0" />
              <Stop offset="0.45" stopColor="#fff" stopOpacity="0.09" />
              <Stop offset="0.55" stopColor="#fff" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Circle cx={recordSize / 2} cy={recordSize / 2} r={recordSize / 2} fill="url(#sheen)" />
        </Svg>
      )}

      <Tonearm
        size={size}
        enabled={!!album}
        needleDown={needleDown}
        sideProgress={sideProgress}
        onDrop={onDrop}
        onLift={onLift}
      />
    </View>
  );
}
