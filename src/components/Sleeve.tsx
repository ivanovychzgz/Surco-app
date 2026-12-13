import Svg, { Circle, Rect } from 'react-native-svg';
import type { Album } from '../types';

/** Portada generada para discos sin carátula: formas simples a partir del título. */
export function Sleeve({ album, size }: { album: Album; size: number }) {
  let h = 0;
  for (let i = 0; i < album.title.length; i++) h = (h * 33 + album.title.charCodeAt(i)) >>> 0;
  const variant = h % 3;
  const s = size;
  return (
    <Svg width={s} height={s}>
      <Rect width={s} height={s} fill={album.color} />
      {variant === 0 && (
        <>
          <Circle cx={s * 0.5} cy={s * 0.42} r={s * 0.28} fill="rgba(0,0,0,0.18)" />
          <Circle cx={s * 0.5} cy={s * 0.42} r={s * 0.12} fill="rgba(255,255,255,0.25)" />
        </>
      )}
      {variant === 1 &&
        [0, 1, 2, 3, 4].map((i) => (
          <Rect key={i} x={0} y={s * (0.12 + i * 0.12)} width={s} height={s * 0.05} fill="rgba(0,0,0,0.16)" />
        ))}
      {variant === 2 && (
        <>
          <Rect x={s * 0.12} y={s * 0.12} width={s * 0.4} height={s * 0.4} fill="rgba(0,0,0,0.2)" />
          <Circle cx={s * 0.62} cy={s * 0.5} r={s * 0.18} fill="rgba(255,255,255,0.22)" />
        </>
      )}
    </Svg>
  );
}
