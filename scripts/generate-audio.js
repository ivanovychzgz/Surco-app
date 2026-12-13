// Genera los audios de ejemplo del prototipo: un bucle de crujido de vinilo
// y tres pistas cortas sintetizadas para el disco de demostración.
// Uso: node scripts/generate-audio.js
const fs = require('fs');
const path = require('path');

const RATE = 22050;
const OUT = path.join(__dirname, '..', 'assets', 'audio');

function writeWav(file, samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(path.join(OUT, file), Buffer.concat([h, data]));
}

// Generador pseudoaleatorio con semilla, para que el resultado sea reproducible.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// --- Crujido: siseo grave filtrado + chasquidos sueltos, 6 s en bucle ---
function crackle() {
  const n = RATE * 6;
  const out = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    lp += 0.08 * ((rand() * 2 - 1) - lp); // siseo suave (paso bajo)
    out[i] = lp * 0.25;
  }
  const pops = 140;
  for (let p = 0; p < pops; p++) {
    const at = Math.floor(rand() * (n - 200));
    const amp = 0.15 + rand() * (rand() < 0.1 ? 0.7 : 0.25);
    const len = 20 + Math.floor(rand() * 80);
    for (let k = 0; k < len; k++) {
      out[at + k] += amp * (rand() * 2 - 1) * Math.exp(-k / (len / 5));
    }
  }
  // Fundido en los extremos para que el bucle no haga clic.
  const f = 400;
  for (let i = 0; i < f; i++) { out[i] *= i / f; out[n - 1 - i] *= i / f; }
  return out;
}

// --- Pistas de demostración: acordes + melodía sencilla ---
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
function track(bpm, chords, melody, seconds) {
  const n = RATE * seconds;
  const out = new Float32Array(n);
  const beat = 60 / bpm;
  const bar = beat * 4;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const chord = chords[Math.floor(t / bar) % chords.length];
    const inBar = (t % bar) / bar;
    let s = 0;
    for (const m of chord) {
      const fr = midi(m);
      s += 0.06 * (Math.sin(2 * Math.PI * fr * t) + 0.3 * Math.sin(4 * Math.PI * fr * t));
    }
    s *= 0.6 + 0.4 * Math.exp(-inBar * 3);
    // Bajo en cada pulso
    const tb = t % beat;
    s += 0.18 * Math.sin(2 * Math.PI * midi(chord[0] - 12) * t) * Math.exp(-tb * 4);
    // Melodía en corcheas
    const eighth = beat / 2;
    const idx = Math.floor(t / eighth) % melody.length;
    const note = melody[idx];
    if (note) {
      const te = t % eighth;
      const fr = midi(note);
      s += 0.16 * Math.exp(-te * 5) * (Math.sin(2 * Math.PI * fr * t) + 0.2 * Math.sin(6 * Math.PI * fr * t));
    }
    out[i] = s;
  }
  const f = RATE; // fundidos de 1 s
  for (let i = 0; i < f; i++) { out[i] *= i / f; out[n - 1 - i] *= i / f; }
  return out;
}

fs.mkdirSync(OUT, { recursive: true });
writeWav('crackle.wav', crackle());
writeWav('demo-1.wav', track(92, [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
  [76, 0, 74, 72, 74, 0, 72, 69, 72, 0, 0, 67, 69, 72, 74, 0], 24));
writeWav('demo-2.wav', track(76, [[50, 53, 57], [55, 58, 62], [48, 52, 55], [53, 57, 60]],
  [69, 0, 0, 72, 70, 0, 69, 0, 67, 0, 65, 0, 67, 69, 0, 0], 24));
writeWav('demo-3.wav', track(108, [[52, 55, 59], [48, 52, 55], [55, 59, 62], [50, 54, 57]],
  [71, 74, 76, 0, 74, 71, 0, 69, 67, 0, 69, 71, 74, 0, 71, 0], 24));
writeWav('demo-4.wav', track(84, [[53, 57, 60], [52, 55, 59], [50, 53, 57], [48, 52, 55]],
  [72, 0, 69, 0, 67, 69, 72, 0, 74, 0, 72, 69, 67, 0, 65, 0], 24));
console.log('Audios generados en', OUT);
