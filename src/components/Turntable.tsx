import { memo, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, SvgXml } from 'react-native-svg';
import { ARM, BASE, CONTROLS, DEFS, DISC, TOP } from '../scene/turntableArt';
import type { Album, Rpm } from '../types';
import { CoverArt } from './CoverArt';
import { PITCH_BOX, PitchSlider } from './PitchSlider';

type Props = {
  width: number;
  album: Album | null;
  needleDown: boolean;
  /** El motor está en marcha (con la aguja puesta puede estar parado). */
  running: boolean;
  /** Velocidad del plato en este instante (1 = 33⅓ rpm): la misma a la que suena la música. */
  getSpeed: () => number;
  sideProgress: number;
  rpm: Rpm;
  onDrop: () => void;
  onLift: () => void;
  /** Perilla: arranca o para el plato sin mover la aguja. */
  onToggle: () => void;
  onPitch: (pitch: number) => void;
  onSkip: (dir: 1 | -1) => void;
  onRpm: (rpm: Rpm) => void;
};

// Recorte del dibujo original (1600 de ancho) que ocupa el tocadiscos.
const VX = 130;
const VY = 130;
const VW = 1340;
const VH = 1000;
export const TURNTABLE_RATIO = VH / VW;

const CX = 640; // centro del plato
const CY = 590;
const PIVOT = { x: 1215, y: 310 }; // eje del brazo
const STYLUS = { x: 911, y: 810 }; // punta de la aguja con el brazo a 0°
const REST = -28; // brazo sobre su soporte
const MIN_DEG = -30;
const MAX_DEG = 10;
/** Soltar el brazo por encima de este ángulo lo apoya en el disco. */
const DROP_DEG = -17;

/** Distancia al centro del disco a la que cae la aguja con el brazo girado a grados. */
function needleRadius(deg: number) {
  const t = (deg * Math.PI) / 180;
  const dx = STYLUS.x - PIVOT.x;
  const dy = STYLUS.y - PIVOT.y;
  const x = PIVOT.x + dx * Math.cos(t) - dy * Math.sin(t);
  const y = PIVOT.y + dx * Math.sin(t) + dy * Math.cos(t);
  return Math.hypot(x - CX, y - CY);
}
/** Ángulo del brazo para que la aguja quede a una distancia r del centro. */
function angleForRadius(r: number) {
  let best = 0;
  let err = Infinity;
  for (let a = MIN_DEG; a <= MAX_DEG; a += 0.1) {
    const e = Math.abs(needleRadius(a) - r);
    if (e < err) {
      err = e;
      best = a;
    }
  }
  return best;
}
/** La primera canción está en el borde y la última cerca de la etiqueta. */
const grooveAngle = (progress: number) => angleForRadius(368 - (368 - 200) * Math.min(1, Math.max(0, progress)));

const svgDoc = (viewBox: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${DEFS}${body}</svg>`;
const FULL = `${VX} ${VY} ${VW} ${VH}`;
const DISC_BOX = `${CX - 380} ${CY - 380} 760 760`;
const BASE_XML = svgDoc(FULL, BASE);
const TOP_XML = svgDoc(FULL, TOP);
const ARM_XML = svgDoc(FULL, ARM);
const DISC_XML = svgDoc(DISC_BOX, DISC);

const Layer = memo(function Layer({ xml, w, h }: { xml: string; w: number; h: number }) {
  return <SvgXml xml={xml} width={w} height={h} />;
});

/** 33⅓ rpm = una vuelta cada 1,8 s. */
const DEG_PER_SEC_33 = 360 / 1.8;

/**
 * El tocadiscos plateado aprobado: el disco gira con el plato, el brazo se arrastra hasta el
 * disco y los botones 33 y 45 y el pitch cambian la velocidad.
 * La perilla de la izquierda arranca y para el plato poco a poco, con la aguja apoyada.
 */
export function Turntable({ width, album, needleDown, running, getSpeed, sideProgress, rpm, onDrop, onLift, onToggle, onSkip, onRpm, onPitch }: Props) {
  const s = width / VW;
  const height = VH * s;
  const px = (x: number) => (x - VX) * s;
  const py = (y: number) => (y - VY) * s;

  // Giro del disco: sigue al motor, igual que el sonido.
  const angle = useRef(new Animated.Value(0)).current;
  const spin = useRef({ angle: 0, nudge: 0 });
  useEffect(() => {
    let raf = 0;
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = spin.current;
      const speed = getSpeed();
      if (speed > 0 || st.nudge) {
        st.angle = (st.angle + speed * DEG_PER_SEC_33 * dt + st.nudge) % 360;
        st.nudge = 0;
        angle.setValue(st.angle);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [angle, getSpeed]);

  // Deslizar sobre el disco = girarlo con la mano para cambiar de canción.
  const skipRef = useRef(onSkip);
  skipRef.current = onSkip;
  const lastDx = useRef(0);
  const discPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          lastDx.current = 0;
        },
        onPanResponderMove: (_, g) => {
          spin.current.nudge += (g.dx - lastDx.current) * 0.8;
          lastDx.current = g.dx;
        },
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > 50) skipRef.current(g.dx > 0 ? 1 : -1);
        },
      }),
    [],
  );

  // Brazo: sigue al disco mientras suena y vuelve a su soporte al levantarlo.
  const arm = useRef(new Animated.Value(REST)).current;
  const dragging = useRef(false);
  const target = needleDown ? grooveAngle(sideProgress) : REST;
  useEffect(() => {
    if (dragging.current) return;
    Animated.spring(arm, { toValue: target, useNativeDriver: false, speed: 4, bounciness: 1 }).start();
  }, [target, arm]);

  const box = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  const live = useRef({ album, needleDown, onDrop, onLift, s });
  live.current = { album, needleDown, onDrop, onLift, s };

  const angleFromTouch = (e: GestureResponderEvent) => {
    const sc = live.current.s;
    const x = (e.nativeEvent.pageX - origin.current.x) / sc + VX;
    const y = (e.nativeEvent.pageY - origin.current.y) / sc + VY;
    const base = Math.atan2(STYLUS.y - PIVOT.y, STYLUS.x - PIVOT.x);
    const now = Math.atan2(y - PIVOT.y, x - PIVOT.x);
    let deg = ((now - base) * 180) / Math.PI;
    if (deg > 180) deg -= 360;
    if (deg < -180) deg += 360;
    return Math.max(MIN_DEG, Math.min(MAX_DEG, deg));
  };

  const armPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !!live.current.album,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          dragging.current = true;
          box.current?.measureInWindow((x: number, y: number) => {
            origin.current = { x, y };
          });
        },
        onPanResponderMove: (e, g) => {
          if (Math.abs(g.dx) + Math.abs(g.dy) < 6) return;
          arm.setValue(angleFromTouch(e));
        },
        onPanResponderRelease: (e, g) => {
          dragging.current = false;
          const p = live.current;
          if (Math.abs(g.dx) + Math.abs(g.dy) < 6) {
            // Un toque pone o quita la aguja.
            if (p.needleDown) p.onLift();
            else p.onDrop();
            return;
          }
          const deg = angleFromTouch(e);
          if (deg >= DROP_DEG) {
            if (!p.needleDown) p.onDrop();
            else Animated.spring(arm, { toValue: grooveAngle(0), useNativeDriver: false }).start();
          } else {
            if (p.needleDown) p.onLift();
            Animated.spring(arm, { toValue: REST, useNativeDriver: false }).start();
          }
        },
        onPanResponderTerminate: () => {
          dragging.current = false;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arm],
  );

  const controlsXml = useMemo(
    () =>
      svgDoc(
        FULL,
        CONTROLS.replace('__KNOB__', running ? '55' : '0')
          .replace('__LED33__', rpm === 33 ? '#ff7a3d' : '#c7cacf')
          .replace('__LED45__', rpm === 45 ? '#ff7a3d' : '#c7cacf'),
      ),
    [running, rpm],
  );

  const rotate = angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] });
  const armRotate = arm.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] });
  const discSize = 760 * s;

  return (
    <View ref={box} style={{ width, height }} collapsable={false}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Layer xml={BASE_XML} w={width} h={height} />
      </View>

      {/* Disco: gira con el plato. Con un disco puesto, la etiqueta es su portada. */}
      <Animated.View
        {...discPan.panHandlers}
        accessibilityLabel={album ? `Disco ${album.title}. Desliza para cambiar de canción` : 'Disco'}
        style={{ position: 'absolute', left: px(CX - 380), top: py(CY - 380), width: discSize, height: discSize, borderRadius: discSize / 2, transform: [{ rotate }] }}
      >
        <Layer xml={DISC_XML} w={discSize} h={discSize} />
        {album && (
          <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={discSize} height={discSize} viewBox={DISC_BOX}>
            <Defs>
              <ClipPath id="surco-etiqueta">
                <Circle cx={CX} cy={CY} r={120} />
              </ClipPath>
            </Defs>
            <G clipPath="url(#surco-etiqueta)">
              <CoverArt album={album} x={CX - 120} y={CY - 120} size={240} />
            </G>
            <Circle cx={CX} cy={CY} r={120} fill="none" stroke="#cfccc5" strokeWidth={2} />
          </Svg>
        )}
      </Animated.View>

      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Layer xml={TOP_XML} w={width} h={height} />
      </View>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Layer xml={controlsXml} w={width} h={height} />
      </View>

      {/* Brazo: gira sobre su eje. Se agarra por la cápsula o por el tubo. */}
      <Animated.View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { transformOrigin: [px(PIVOT.x), py(PIVOT.y), 0], transform: [{ rotate: armRotate }] }]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Layer xml={ARM_XML} w={width} h={height} />
        </View>
        <View
          {...armPan.panHandlers}
          accessibilityRole="adjustable"
          accessibilityLabel={needleDown ? 'Levantar la aguja' : 'Bajar la aguja'}
          style={[styles.handle, { left: px(820), top: py(680), width: 230 * s, height: 230 * s, borderRadius: 115 * s }]}
        />
        <View
          {...armPan.panHandlers}
          style={[styles.handle, { left: px(1110), top: py(430), width: 160 * s, height: 220 * s }]}
        />
      </Animated.View>

      {/* Perilla de encendido y botones de velocidad */}
      <Pressable
        onPress={onToggle}
        disabled={!album}
        accessibilityRole="button"
        accessibilityLabel={running ? 'Parar' : 'Poner en marcha'}
        style={[styles.handle, { left: px(190), top: py(870), width: 160 * s, height: 160 * s, borderRadius: 80 * s }]}
      />
      {([33, 45] as Rpm[]).map((v) => (
        <Pressable
          key={v}
          onPress={() => onRpm(v)}
          accessibilityRole="button"
          accessibilityLabel={`${v} revoluciones por minuto`}
          accessibilityState={{ selected: rpm === v }}
          hitSlop={8}
          style={[styles.handle, { left: px(v === 33 ? 1100 : 1214), top: py(930), width: 110 * s, height: 90 * s }]}
        />
      ))}
      <PitchSlider s={s} left={px(PITCH_BOX.x)} top={py(PITCH_BOX.y)} onPitch={onPitch} />
    </View>
  );
}

const styles = StyleSheet.create({
  handle: { position: 'absolute' },
});
