import { Circle, G, Image as SvgImage, Rect, Text as SvgText } from 'react-native-svg';
import Svg from 'react-native-svg';
import type { Album } from '../types';

type Props = { album: Album; x: number; y: number; size: number };

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Portada dentro de un dibujo SVG: la imagen que trae el MP3 o, si no tiene, una funda
 * sencilla con formas a partir del título y su nombre.
 */
export function CoverArt({ album, x, y, size: s }: Props) {
  if (album.cover) {
    return <SvgImage href={{ uri: album.cover }} x={x} y={y} width={s} height={s} preserveAspectRatio="xMidYMid slice" />;
  }
  let h = 0;
  for (let i = 0; i < album.title.length; i++) h = (h * 33 + album.title.charCodeAt(i)) >>> 0;
  const variant = h % 3;
  return (
    <G>
      <Rect x={x} y={y} width={s} height={s} fill={album.color} />
      {variant === 0 && (
        <>
          <Circle cx={x + s * 0.5} cy={y + s * 0.4} r={s * 0.27} fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth={s * 0.07} />
          <Circle cx={x + s * 0.5} cy={y + s * 0.4} r={s * 0.1} fill="rgba(255,255,255,0.25)" />
        </>
      )}
      {variant === 1 &&
        [0, 1, 2, 3].map((i) => <Rect key={i} x={x} y={y + s * (0.1 + i * 0.12)} width={s} height={s * 0.05} fill="rgba(0,0,0,0.16)" />)}
      {variant === 2 && (
        <>
          <Rect x={x + s * 0.12} y={y + s * 0.1} width={s * 0.4} height={s * 0.4} fill="rgba(0,0,0,0.2)" />
          <Circle cx={x + s * 0.62} cy={y + s * 0.42} r={s * 0.18} fill="rgba(255,255,255,0.22)" />
        </>
      )}
      <SvgText x={x + s / 2} y={y + s * 0.8} fill="#fbf7ee" fontSize={s * 0.075} fontWeight="bold" textAnchor="middle" fontFamily="Helvetica, Arial, sans-serif">
        {short(album.title, 24)}
      </SvgText>
      <SvgText x={x + s / 2} y={y + s * 0.89} fill="#fbf7ee" fillOpacity={0.85} fontSize={s * 0.05} textAnchor="middle" fontFamily="Helvetica, Arial, sans-serif">
        {short(album.artist, 34)}
      </SvgText>
    </G>
  );
}

/** Portada suelta, del tamaño dado. */
export function Cover({ album, size }: { album: Album; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 600 600">
      <CoverArt album={album} x={0} y={0} size={600} />
    </Svg>
  );
}
