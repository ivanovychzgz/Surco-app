export const colors = {
  wood: '#2b1d14',
  woodLight: '#3a2819',
  plinth: '#1c130d',
  cream: '#f1e6d0',
  creamDim: '#b9a888',
  mustard: '#d9a441',
  vinyl: '#111111',
  groove: '#262626',
};

const palette = ['#c8553d', '#d9a441', '#588b8b', '#8e6c8a', '#4f6d7a', '#b56576', '#6a994e', '#e07a5f'];

/** Color estable para un texto (el mismo título siempre da el mismo color). */
export function colorFor(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}
