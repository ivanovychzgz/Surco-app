/**
 * Discos de la colección de Ivan que ya conocemos: la lista de canciones de cada cara y,
 * cuando el MP3 es el disco entero, el segundo en que empieza cada canción (se midieron
 * buscando los silencios en sus archivos). Si un disco nuevo coincide por nombre, se usa esto
 * y no hace falta analizar el archivo.
 */

export type CatalogEntry = {
  match: RegExp;
  title: string;
  artist: string;
  year?: number;
  A: string[];
  B: string[];
  /** Inicio (s) de cada canción dentro del archivo del disco entero; null = no está en el archivo. */
  starts?: (number | null)[];
};

/** Duraciones de Blood Sugar Sex Magik: su archivo no tiene silencios claros y se reparte con ellas. */
const DUR_BSSM = [243, 216, 295, 323, 217, 244, 240, 248, 283, 271, 264, 265, 282, 193, 279, 497, 71];
const bssmStarts = () => {
  const out: number[] = [];
  let t = 5;
  for (const d of DUR_BSSM) {
    out.push(t);
    t += d;
  }
  return out;
};

export const CATALOG: CatalogEntry[] = [
  {
    match: /appetite/,
    title: 'Appetite for Destruction',
    artist: "Guns N' Roses",
    year: 1987,
    A: ['Welcome to the Jungle', "It's So Easy", 'Nightrain', 'Out ta Get Me', 'Mr. Brownstone', 'Paradise City'],
    B: ['My Michelle', 'Think About You', "Sweet Child o' Mine", "You're Crazy", 'Anything Goes', 'Rocket Queen'],
    starts: [1, 273, 474, 741, 1002, 1228, 1635, 1854, 2084, 2439, 2634, 2841],
  },
  {
    match: /lies/,
    title: "G N' R Lies",
    artist: "Guns N' Roses",
    year: 1988,
    A: ['Reckless Life', 'Nice Boys', 'Move to the City', 'Mama Kin'],
    B: ['Patience', 'Used to Love Her', "You're Crazy", 'One in a Million'],
    starts: [null, null, null, null, 0, 353, 545, 598],
  },
  {
    match: /illusion\s*iii/,
    title: 'Use Your Illusion III',
    artist: "Guns N' Roses",
    A: [],
    B: [],
  },
  {
    match: /illusion\s*i\b/,
    title: 'Use Your Illusion I',
    artist: "Guns N' Roses",
    year: 1991,
    A: ['Right Next Door to Hell', "Dust N' Bones", 'Live and Let Die', "Don't Cry", 'Perfect Crime', "You Ain't the First", 'Bad Obsession', 'Back Off Bitch'],
    B: ["Double Talkin' Jive", 'November Rain', 'The Garden', 'Garden of Eden', "Don't Damn Me", 'Bad Apples', 'Dead Horse', 'Coma'],
    starts: [0, 182, 480, 664, 949, 1092, 1248, 1576, 1880, 2080, 2617, 2939, 3101, 3419, 3688, 3945],
  },
  {
    match: /blood\s*sugar/,
    title: 'Blood Sugar Sex Magik',
    artist: 'Red Hot Chili Peppers',
    year: 1991,
    A: ['The Power of Equality', 'If You Have to Ask', 'Breaking the Girl', 'Funky Monks', 'Suck My Kiss', 'I Could Have Lied', 'Mellowship Slinky in B Major', 'The Righteous & the Wicked', 'Give It Away'],
    B: ['Blood Sugar Sex Magik', 'Under the Bridge', 'Naked in the Rain', 'Apache Rose Peacock', 'The Greeting Song', 'My Lovely Man', 'Sir Psycho Sexy', "They're Red Hot"],
    starts: bssmStarts(),
  },
  {
    match: /stone\s*roses/,
    title: 'The Stone Roses',
    artist: 'The Stone Roses',
    year: 1989,
    A: ['I Wanna Be Adored', 'She Bangs the Drums', 'Elephant Stone', 'Waterfall', "Don't Stop", 'Bye Bye Badman'],
    B: ['Elizabeth My Dear', '(Song for My) Sugar Spun Sister', 'Made of Stone', 'Shoot You Down', 'This Is the One', 'I Am the Resurrection', 'Fools Gold'],
    starts: [7, 293, 519, 704, 987, 1307, 1551, 1610, 1817, 2076, 2325, 2624, 3120],
  },
  {
    match: /spaghetti/,
    title: '"The Spaghetti Incident?"',
    artist: "Guns N' Roses",
    year: 1993,
    A: ["Since I Don't Have You", 'New Rose', 'Down on the Farm', 'Human Being', 'Raw Power', "Ain't It Fun"],
    B: ['Buick Makane', 'Hair of the Dog', 'Attitude', 'Black Leather', "You Can't Put Your Arms Around a Memory", "I Don't Care About You"],
  },
  {
    match: /temple\s*pilots/,
    title: 'MTV Unplugged',
    artist: 'Stone Temple Pilots',
    year: 1993,
    A: [],
    B: [],
  },
];

/** Texto sin acentos ni signos, en minúsculas, para comparar nombres. */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase();

export function findInCatalog(...names: (string | undefined)[]): CatalogEntry | undefined {
  const text = plain(names.filter(Boolean).join(' '));
  return CATALOG.find((e) => e.match.test(text));
}
