import { useEffect, useRef, type ComponentRef } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

type Props = {
  size: number;
  enabled: boolean;
  needleDown: boolean;
  /** Avance dentro de la cara (0 a 1): el brazo se va acercando al centro. */
  sideProgress: number;
  onDrop: () => void;
  onLift: () => void;
};

const REST_DEG = 0;
const GROOVE_START_DEG = 14;
const GROOVE_END_DEG = 34;
const MAX_DEG = 38;
/** A partir de este ángulo, soltar el brazo apoya la aguja en el disco. */
const DROP_THRESHOLD_DEG = 9;

/**
 * Brazo del tocadiscos. Se arrastra con el dedo hasta el disco para que suene
 * y se aparta para pararlo. Un toque también lo pone o lo quita.
 */
export function Tonearm({ size, enabled, needleDown, sideProgress, onDrop, onLift }: Props) {
  const px = size * 0.88;
  const py = size * 0.14;
  const length = size * 0.62;
  const head = size * 0.07; // contrapeso por encima del eje
  const w = size * 0.12;
  const h = head + length + size * 0.02;

  const angle = useRef(new Animated.Value(REST_DEG)).current;
  const dragging = useRef(false);
  const origin = useRef({ x: 0, y: 0 });
  const container = useRef<ComponentRef<typeof View>>(null);
  const props = useRef({ enabled, needleDown, onDrop, onLift });
  props.current = { enabled, needleDown, onDrop, onLift };

  const target = needleDown ? GROOVE_START_DEG + (GROOVE_END_DEG - GROOVE_START_DEG) * sideProgress : REST_DEG;
  useEffect(() => {
    if (dragging.current) return;
    Animated.spring(angle, { toValue: target, useNativeDriver: false, speed: 6, bounciness: 2 }).start();
  }, [target, angle]);

  const angleFromTouch = (pageX: number, pageY: number) => {
    const dx = pageX - origin.current.x - px;
    const dy = pageY - origin.current.y - py;
    const deg = (Math.atan2(-dx, dy) * 180) / Math.PI;
    return Math.max(REST_DEG, Math.min(MAX_DEG, deg));
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => props.current.enabled,
      onPanResponderGrant: () => {
        dragging.current = true;
        container.current?.measureInWindow((x: number, y: number) => {
          origin.current = { x, y };
        });
      },
      onPanResponderMove: (e, g) => {
        if (Math.abs(g.dx) + Math.abs(g.dy) < 6) return;
        angle.setValue(angleFromTouch(e.nativeEvent.pageX, e.nativeEvent.pageY));
      },
      onPanResponderRelease: (e, g) => {
        dragging.current = false;
        const p = props.current;
        const tap = Math.abs(g.dx) + Math.abs(g.dy) < 6;
        if (tap) {
          p.needleDown ? p.onLift() : p.onDrop();
          return;
        }
        const deg = angleFromTouch(e.nativeEvent.pageX, e.nativeEvent.pageY);
        if (deg >= DROP_THRESHOLD_DEG) {
          if (!p.needleDown) p.onDrop();
          else Animated.spring(angle, { toValue: GROOVE_START_DEG, useNativeDriver: false }).start();
        } else {
          if (p.needleDown) p.onLift();
          Animated.spring(angle, { toValue: REST_DEG, useNativeDriver: false }).start();
        }
      },
      onPanResponderTerminate: () => {
        dragging.current = false;
      },
    }),
  ).current;

  const rotate = angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });

  return (
    <View ref={container} pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }}>
      {/* Base del brazo */}
      <Svg pointerEvents="none" width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={px} cy={py} r={size * 0.07} fill="#2b2b2b" />
        <Circle cx={px} cy={py} r={size * 0.055} fill="#c9c1b0" />
        <Rect x={size * 0.92} y={size * 0.3} width={size * 0.03} height={size * 0.08} rx={size * 0.01} fill="#2b2b2b" />
      </Svg>
      <Animated.View
        {...pan.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={needleDown ? 'Levantar la aguja' : 'Bajar la aguja'}
        style={{
          position: 'absolute',
          left: px - w / 2,
          top: py - head,
          width: w,
          height: h,
          transformOrigin: [w / 2, head, 0],
          transform: [{ rotate }],
        }}
      >
        <Svg width={w} height={h}>
          {/* Contrapeso */}
          <Rect x={w * 0.22} y={0} width={w * 0.56} height={head * 0.7} rx={4} fill="#3a3a3a" />
          {/* Tubo */}
          <Line x1={w / 2} y1={head} x2={w / 2} y2={head + length - size * 0.06} stroke="#d9d2c3" strokeWidth={size * 0.014} strokeLinecap="round" />
          <Circle cx={w / 2} cy={head} r={size * 0.025} fill="#8a8274" />
          {/* Cápsula */}
          <Rect
            x={w / 2 - size * 0.025}
            y={head + length - size * 0.065}
            width={size * 0.05}
            height={size * 0.075}
            rx={3}
            fill="#2b2b2b"
          />
          <Rect x={w / 2 - size * 0.02} y={head + length - size * 0.06} width={size * 0.04} height={size * 0.012} fill="#d9a441" />
        </Svg>
      </Animated.View>
    </View>
  );
}
