import Svg, { Circle, G, Text as SvgText } from 'react-native-svg';
import { colors } from '../theme';
import type { Album, Side } from '../types';

type Props = { size: number; album: Album; side: Side };

/** El disco en sí: surcos concéntricos, etiqueta central con el título y el agujero del eje. */
export function Record({ size, album, side }: Props) {
  const r = size / 2;
  const grooves = [];
  for (let gr = r * 0.97; gr > r * 0.36; gr -= r * 0.018) {
    grooves.push(
      <Circle key={gr} cx={r} cy={r} r={gr} stroke={colors.groove} strokeWidth={r * 0.006} fill="none" />,
    );
  }
  const labelR = r * 0.33;
  const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return (
    <Svg width={size} height={size}>
      <Circle cx={r} cy={r} r={r} fill={colors.vinyl} />
      {grooves}
      {/* Separaciones entre pistas: anillos algo más claros */}
      <Circle cx={r} cy={r} r={r * 0.78} stroke="#333" strokeWidth={r * 0.012} fill="none" />
      <Circle cx={r} cy={r} r={r * 0.58} stroke="#333" strokeWidth={r * 0.012} fill="none" />
      <Circle cx={r} cy={r} r={labelR} fill={album.color} />
      <Circle cx={r} cy={r} r={labelR * 0.94} stroke="rgba(0,0,0,0.25)" strokeWidth={1} fill="none" />
      <G>
        <SvgText x={r} y={r - labelR * 0.42} fill="#1b1209" fontSize={labelR * 0.2} fontWeight="bold" textAnchor="middle">
          {short(album.title, 18)}
        </SvgText>
        <SvgText x={r} y={r - labelR * 0.18} fill="#1b1209" fontSize={labelR * 0.15} textAnchor="middle">
          {short(album.artist, 22)}
        </SvgText>
        <SvgText x={r} y={r + labelR * 0.62} fill="#1b1209" fontSize={labelR * 0.22} fontWeight="bold" textAnchor="middle">
          {`CARA ${side}`}
        </SvgText>
        <SvgText x={r} y={r + labelR * 0.82} fill="#1b1209" fontSize={labelR * 0.11} textAnchor="middle">
          33⅓ RPM
        </SvgText>
      </G>
      <Circle cx={r} cy={r} r={r * 0.025} fill="#d8d0c0" />
    </Svg>
  );
}
