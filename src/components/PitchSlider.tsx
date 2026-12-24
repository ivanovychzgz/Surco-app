import * as Haptics from 'expo-haptics';
import { memo, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { PITCH_RANGE } from '../motor';
import { DEFS } from '../scene/turntableArt';

// Medidas en las coordenadas del dibujo (1600 de ancho).
const W = 100;
const H = 340;
const KNOB_W = 84;
const KNOB_H = 48;
/** Recorrido del mando a cada lado del centro. */
const TRAVEL = 132;
const MID = H / 2;
/** Cerca del centro el mando encaja en 0, como el tope de un plato de verdad. */
const SNAP = 0.006;
/** Margen alrededor del dibujo para acertar con el dedo. */
const TOUCH = 26;
/** Hueco de arriba para la cifra. */
const TOP = 32;

export const PITCH_BOX = { x: 1336, y: 660 };

const TICKS = Array.from({ length: 17 }, (_, i) => {
  const y = MID + ((i - 8) / 8) * TRAVEL;
  const long = i % 4 === 0;
  return `<line x1="${long ? 12 : 18}" y1="${y}" x2="32" y2="${y}"/><line x1="68" y1="${y}" x2="${long ? 88 : 82}" y2="${y}"/>`;
}).join('');

const trackXml = (value: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-TOP} ${W} ${H + TOP}">${DEFS}
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="14" fill="#d6d9dd" stroke="#aeb2b8" stroke-width="1.5"/>
<rect x="43" y="22" width="14" height="${H - 44}" rx="7" fill="#2a2c2f"/>
<g stroke="#6c7076" stroke-width="2.5">${TICKS}</g>
<circle cx="50" cy="12" r="5" fill="${value === 0 ? '#3fae5a' : '#aeb2b8'}"/>
<g font-family="Helvetica, Arial, sans-serif" font-size="26" font-weight="700" text-anchor="middle" fill="#3a3d41">
<text x="16" y="28">−</text><text x="16" y="${H - 8}">+</text>
<text x="50" y="-10" font-size="25" fill="${value === 0 ? '#6c7076' : '#c2451a'}">${label(value)}</text></g></svg>`;

const KNOB_XML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${KNOB_W} ${KNOB_H + 8}">${DEFS}
<rect x="1" y="8" width="${KNOB_W - 2}" height="${KNOB_H - 2}" rx="8" fill="#000" opacity="0.18"/>
<rect x="1" y="1" width="${KNOB_W - 2}" height="${KNOB_H - 2}" rx="8" fill="url(#btn)" stroke="#8d9298" stroke-width="1.5"/>
<line x1="9" y1="${KNOB_H / 2}" x2="${KNOB_W - 9}" y2="${KNOB_H / 2}" stroke="#e05a2b" stroke-width="5"/></svg>`;

function label(v: number) {
  const n = Math.abs(v * 100).toFixed(1).replace('.', ',');
  return v === 0 ? '0 %' : `${v > 0 ? '+' : '−'}${n} %`;
}

/**
 * Control de pitch: hacia abajo (+) la música va más rápida y aguda; hacia arriba (−), más lenta
 * y grave. Se coloca encima del tocadiscos; `s` es la escala del dibujo.
 */
export const PitchSlider = memo(function PitchSlider({ s, left, top, onPitch }: { s: number; left: number; top: number; onPitch: (pitch: number) => void }) {
  const [value, setValue] = useState(0);
  const y = useRef(new Animated.Value(0)).current;
  const live = useRef({ value: 0, start: 0, s, onPitch });
  live.current.s = s;
  live.current.onPitch = onPitch;

  const { move, pan } = useMemo(() => {
    const move = (raw: number) => {
      const p = live.current;
      const lim = Math.max(-PITCH_RANGE, Math.min(PITCH_RANGE, raw));
      // De décima en décima: lo que se lee es lo que suena.
      const next = Math.abs(lim) < SNAP ? 0 : Math.round(lim * 1000) / 1000;
      if (next === p.value) return;
      if (next === 0 && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
      p.value = next;
      y.setValue(next / PITCH_RANGE);
      setValue(next);
      p.onPitch(next);
    };
    const pan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        live.current.start = live.current.value;
      },
      onPanResponderMove: (_, g) => move(live.current.start + (g.dy / (TRAVEL * live.current.s)) * PITCH_RANGE),
    });
    return { move, pan };
  }, [y]);

  const xml = useMemo(() => trackXml(value), [value]);
  const translateY = y.interpolate({ inputRange: [-1, 1], outputRange: [-TRAVEL * s, TRAVEL * s] });

  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Pitch: velocidad del disco"
      accessibilityValue={{ text: label(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => move(live.current.value + (e.nativeEvent.actionName === 'increment' ? 0.01 : -0.01))}
      style={[styles.abs, { left: left - TOUCH * s, top: top - TOUCH * s, width: (W + 2 * TOUCH) * s, height: (H + TOP + 2 * TOUCH) * s }]}
    >
      <View pointerEvents="none" style={[styles.abs, { left: TOUCH * s, top: TOUCH * s }]}>
        <SvgXml xml={xml} width={W * s} height={(H + TOP) * s} />
        <Animated.View style={[styles.abs, { left: ((W - KNOB_W) / 2) * s, top: (TOP + MID - KNOB_H / 2) * s, transform: [{ translateY }] }]}>
          <SvgXml xml={KNOB_XML} width={KNOB_W * s} height={(KNOB_H + 8) * s} />
        </Animated.View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({ abs: { position: 'absolute', userSelect: 'none' } });
