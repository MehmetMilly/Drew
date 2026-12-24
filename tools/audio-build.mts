// Builds everything in public/audio/walk/ and src/audio/kit.json from raw recordings:
//   instruments: CC0 samples from VCSL and VSCO 2 CE (Versilian Studios), fetched here
//   one-shots:   ElevenLabs sound effects, already in <raw>/el (prompts in CREDITS.md)
// Each instrument or pool is one sprite: takes trimmed, tuned (the true pitch is measured and
// stored), levelled and laid 60 ms apart, as .ogg (Opus) with an .mp3 fallback.
// Usage: npx tsx tools/audio-build.mts <raw dir outside the repo> [fetch]
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { NAMES, SR, db, decode, loudest, midi, peak, pitch, tone, wav } from './audio-lib.mjs';

const RAW = process.argv[2];
if (!RAW) throw new Error('raw directory?');
const OUT = 'public/audio/walk';
mkdirSync(OUT, { recursive: true });
mkdirSync(RAW + '/inst', { recursive: true });
const run = promisify(execFile);

const VCSL = 'https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/';
const VSCO = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/';

interface Inst {
  url: (n: string) => string;
  notes: string[];
  len: number; // seconds kept
  db: number; // loudness of the loudest 200 ms, dBFS
  hp?: number;
}
const S = (dir: string, pre: string, post: string) => (n: string) => dir + pre + n + post;
const INST: Record<string, Inst> = {
  pizz: { url: S(VSCO + 'Strings/Violin Section/Pizz/', 'VlnEns_Pizz_', '_v2_rr1.wav'), notes: ['G2', 'B2', 'D3', 'F#3', 'A3', 'C4', 'E4', 'G4', 'B4', 'D5'], len: 0.75, db: -17 },
  uke: { url: S(VCSL + 'Chordophones/Composite Chordophones/Strumstick/Finger/', 'Strumstick_Finger_Str', '_vl2_rr1.wav'), notes: ['1_Main_D2', '1_Main_G2', '2_Main_B2', '2_Main_D3', '3_Main_F#3', '3_Main_A3', '3_Main_C#4', '3_Main_E4'], len: 1.1, db: -17 },
  bass: { url: S(VSCO + 'Strings/Solo Contrabass/Pizz/', 'BKCtbss_Pizz_', '_v1_rr1.wav'), notes: ['E0', 'G0', 'C1', 'F#1', 'A1', 'C#2', 'E2'], len: 1.0, db: -15 },
  glock: { url: S(VCSL + 'Idiophones/Struck Idiophones/Glockenspiel/', 'glock_medium_', '_01.wav'), notes: ['G4', 'C5', 'G5', 'C6', 'G6'], len: 1.3, db: -20 },
  whistle: { url: S(VCSL + 'Aerophones/Edge-blown Aerophones/Ocarina, Small/Sustain/', 'ocarina_', '_sustain0.wav'), notes: ['A#4', 'D5', 'F5', 'G#5', 'B5'], len: 1.5, db: -18 },
  hoot: { url: S(VCSL + 'Aerophones/Edge-blown Aerophones/Ocarina, Typical/Sustains/SusVib/', 'StdOcarina_SusVib_', '.wav'), notes: ['A3', 'D#4', 'F#4', 'A4', 'C5'], len: 1.5, db: -18 },
  clar: { url: S(VSCO + 'Woodwinds/Clarinet/susLong/', 'DCClar_susLong_', '_v1_rr1_sum.wav'), notes: ['D3', 'F3', 'A#3', 'D4', 'F4', 'A#4'], len: 1.5, db: -18 },
  harmo: { url: S(VCSL + 'Aerophones/Free Aerophones/Harmonica-Hohner-Super64/Sustains/Normal/', 'Hohner-Super64_Normal _', '.wav'), notes: ['G2', 'C3', 'E3', 'G3', 'C4', 'E4', 'G4', 'C5'], len: 1.5, db: -18 },
  tuba: { url: S(VSCO + 'Brass/Tuba/stac/', 'Tuba3_stac_', '_v2_rr1_Sum.wav'), notes: ['A#0', 'D#1', 'F1', 'A#1', 'D2', 'F2', 'A#2'], len: 0.6, db: -15 },
  marim: { url: S(VCSL + 'Idiophones/Struck Idiophones/Marimba/', 'Marimba_hit_Outrigger_', '_med_01.wav'), notes: ['C2', 'G2', 'B2', 'F3', 'C4', 'G4', 'B4'], len: 0.7, db: -17 },
  vibes: { url: S(VCSL + 'Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/', 'Vibes_soft_', '_v2_rr1_Main.wav'), notes: ['F2', 'C3', 'G3', 'D4', 'A4', 'E5'], len: 1.6, db: -19 },
  kalim: { url: S(VCSL + 'Idiophones/Plucked Idiophones/Kalimba, Kenya/', 'Mbira6_Normal_MainSpirit_', '_vl3_rr2.wav'), notes: ['B2_k8', 'F#3_k5', 'B3_k3', 'D#4_k13', 'F#4_k14', 'B4_k15'], len: 1.2, db: -18 },
  bsn: { url: S(VSCO + 'Woodwinds/Bassoon/stac/', 'PSBassoon_', '_v2_rr1.wav'), notes: ['D1', 'A1', 'E2', 'A2', 'E3'], len: 0.5, db: -17 },
};
const D = VCSL + 'Membranophones/Struck Membranophones/',
  I = VCSL + 'Idiophones/Struck Idiophones/';
/** Unpitched: name -> [url, seconds, loudness of the loudest 60 ms] */
const DRUM: Record<string, [string, number, number]> = {
  kick: [D + 'Bass Drum 1/BDrumNew_hit_v3_rr1_Sum.wav', 0.35, -12],
  brush: [D + 'Snare Drum, Modern 1/Snare2_taps_v4_rr1_Mid.wav', 0.3, -17],
  brush2: [D + 'Snare Drum, Modern 1/Snare2_taps_v4_rr2_Mid.wav', 0.3, -17],
  snare: [D + 'Snare Drum, Modern 1/Snare2_HitSN_v5_rr1_Mid.wav', 0.3, -15],
  hat: [I + 'Hi-Hat Cymbal/HiHat_HitC_v2_rr1_Mid.wav', 0.12, -22],
  hat2: [I + 'Hi-Hat Cymbal/HiHat_HitC_v1_rr2_Mid.wav', 0.12, -22],
  shake: [I + 'Shaker, Small/Mid_ShakerDouble_Down_rr1.wav', 0.18, -20],
  shake2: [I + 'Shaker, Small/Mid_ShakerDouble_Up_rr1.wav', 0.18, -20],
  tamb: [I + 'Tambourine 1/Tamb1_Hit_v1_rr1_Mid.wav', 0.35, -20],
  sleigh: [I + 'Sleigh Bells/Sleighbells_Hit_rr1_Mid.wav', 0.5, -20],
  sleigh2: [I + 'Sleigh Bells/Sleighbells_Hit_rr2_Mid.wav', 0.5, -20],
  tomH: [D + 'Tom 1/Mallet/TomH_HitM_v3_rr1_Mid.wav', 0.5, -14],
  tomL: [D + 'Tom 2/Mallet/TomL_HitM_v3_rr1_Mid.wav', 0.6, -14],
  wood: [I + 'Woodblock/wood_click_f_rr1.wav', 0.2, -18],
  wood2: [I + 'Woodblock/wood_click3_vl2.wav', 0.2, -18],
  tri: [I + 'Triangles/Triangle1_Hit_v1_rr1_Mid.wav', 0.9, -24],
  clap: [I + 'Claps/Clap_rr1.wav', 0.25, -16],
  clap2: [I + 'Claps/Clap_rr3.wav', 0.25, -16],
  bongH: [D + 'Bongos/BongoH_Hit1_v2_rr1_Mid.wav', 0.3, -16],
  bongL: [D + 'Bongos/BongoL_Hit1_v2_rr1_Mid.wav', 0.35, -16],
  logH: [I + 'Slit Drum/LogDrumHi_MedM_v2_rr1_Sum.wav', 0.4, -16],
  logL: [I + 'Slit Drum/LogDrumLo_MedM_v2_rr1_Sum.wav', 0.4, -16],
  cow: [I + 'Cowbells/Cowbell1_Muted_v2_rr1_Mid.wav', 0.2, -19],
  guiro: [I + 'Guiro/Guiro_Hit_rr1_Mid.wav', 0.25, -19],
  flex: [I + 'Flexatone/flexatone1.wav', 1.3, -20],
  cymb: [VSCO + 'Percussion/susCymb1-hit_mp_rr1.wav', 1.3, -21],
};

/** Pools of one-shots cut from raw/el: [file, from, to, extra dB, high-pass Hz]. */
type Cut = [string, number, number, number?, number?];
const POOL: Record<string, { cuts: Cut[]; db: number; win?: number }> = {
  bloom: { db: -12, cuts: [['bloom_d', 0, 1.25], ['bloom_f', 0, 0.45], ['bloom_g', 0, 0.35], ['bloom_c', 0, 0.3]] },
  rip: { db: -16, cuts: [['rip_a', 0.9, 1.95], ['rip_b', 0.15, 1.1], ['rip_b', 1.55, 2.15]] },
  crumple: { db: -14, cuts: [['crumple_b', 0, 0.97], ['crumple_a', 0.55, 1.15], ['crumple_a', 1.6, 2.1]] },
  tap: { db: -17, cuts: [['taps_c', 0.42, 0.56], ['taps_c', 0.72, 0.9], ['taps_c', 1.15, 1.3], ['taps_a', 2.04, 2.16]] },
  slam: { db: -9, cuts: [['stamp_a', 0, 0.5], ['stamp_b', 0, 0.45]] },
  snip: { db: -16, cuts: [['snip_a', 0.02, 0.32], ['snip_a', 0.73, 1.08], ['snip_a', 1.52, 1.82]] },
  shing: { db: -16, cuts: [['snip_b', 0.17, 0.55]] },
  boom: { db: -8, cuts: [['boom_b', 0, 1.2, 0, 60], ['boom_c', 0, 1.1, 0, 60], ['boom_d', 0, 1.0, 0, 60]] },
  splash: { db: -13, cuts: [['splash_a', 0, 0.75], ['splash_d', 0.03, 0.5], ['splash_e', 0, 0.85]] },
  flip: { db: -17, cuts: [['flip_b', 0, 0.5], ['flip_a', 0.76, 1.32]] },
  slap: { db: -15, cuts: [['slap_a', 0.05, 0.2], ['slap_a', 0.75, 0.9], ['slap_a', 1.33, 1.5]] },
  cheer: { db: -17, cuts: [['cheer_a', 0, 2.3], ['cheer_b', 0, 2.1], ['cheer_c', 0.02, 1.95]] },
  deflate: { db: -15, cuts: [['deflate_a', 0, 1.9, 0, 120], ['deflate_b', 0.05, 0.75, 0, 150]] },
  sticks: { db: -15, cuts: [['sticks_a', 0.76, 1.2]] },
  cork: { db: -14, cuts: [['cork_b', 0.5, 0.85, 0, 120], ['cork_a', 0.22, 0.42, 0, 120]] },
  plane: { db: -20, cuts: [['plane_a', 0, 2.4]] },
  bird: { db: -22, cuts: [['birds_a', 0.33, 3.35], ['birds_a', 3.42, 5.8]] },
  gull: { db: -22, cuts: [['gull_a', 0, 0.72], ['gull_a', 1.14, 1.62], ['gull_a', 1.96, 2.4]] },
  owl: { db: -22, cuts: [['owl_a', 0.1, 0.78], ['owl_a', 1.48, 2.7]] },
  wood: { db: -22, cuts: [['wood_a', 0, 1.25]] },
  // the big surprises
  meow: { db: -14, cuts: [['meow_a', 0, 0.75], ['meow_b', 0.1, 1.05]] },
  purr: { db: -20, cuts: [['purr_a', 0.2, 2.4]] },
  sneeze: { db: -11, cuts: [['sneeze_b', 0, 2.62]] },
  herd: { db: -15, cuts: [['herd_b', 0, 2.85]] },
  swat: { db: -12, cuts: [['swat_a', 0, 1.35]] },
  shimmer: { db: -18, cuts: [['moon_a', 0.15, 4.2]] },
};
const BIG = ['meow', 'purr', 'sneeze', 'herd', 'swat', 'shimmer'];
/** Seamless loops: [file, seconds, high-pass, dB]. */
const LOOP: Record<string, [string, number, number, number]> = {
  rub: ['eraser_c', 5, 150, -18],
  roll: ['roll_a', 5, 60, -18],
  sea: ['seaside_bed', 9, 120, -22],
  crickets: ['crickets_a', 7, 400, -24],
  lava: ['volcano_bed', 9, 90, -20],
  gust: ['wind_a', 7, 120, -20],
};

async function fetchAll() {
  const jobs: [string, string][] = [];
  for (const [k, i] of Object.entries(INST)) for (const n of i.notes) jobs.push([i.url(n), `${RAW}/inst/${k}_${n}.wav`]);
  for (const [k, d] of Object.entries(DRUM)) jobs.push([d[0], `${RAW}/inst/drum_${k}.wav`]);
  const todo = jobs.filter(([, f]) => !existsSync(f) || statSync(f).size < 2000);
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let j = todo.pop(); j; j = todo.pop()) await run('curl', ['-sfL', '--retry', '3', '-m', '40', '-o', j[1], encodeURI(j[0]).replace(/#/g, '%23').replace(/'/g, '%27')]).catch(() => console.log('failed', j![0]));
    }),
  );
}
if (process.argv[3] === 'fetch') await fetchAll();

// ------------------------------------------------------------------------ cutting

const GAP = Math.round(0.06 * SR);
const fade = (x: Float32Array, inn: number, out: number) => {
  const a = Math.round(inn * SR),
    b = Math.min(x.length, Math.round(out * SR));
  for (let i = 0; i < a; i++) x[i] *= i / a;
  for (let i = 0; i < b; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / b);
  return x;
};
/** First sample of the sound itself (the attack must be instant on a phone). */
const onset = (x: Float32Array, frac = 0.04) => {
  const t = peak(x) * frac;
  let i = 0;
  while (i < x.length && Math.abs(x[i]) < t) i++;
  return Math.max(0, i - 60);
};
const highpass = (x: Float32Array, f: number) => {
  for (let pass = 0; pass < 2; pass++) {
    const k = Math.exp((-2 * Math.PI * f) / SR);
    let lp = x[0];
    for (let i = 0; i < x.length; i++) (lp = x[i] * (1 - k) + lp * k), (x[i] -= lp);
  }
  return x;
};
/** Level by the loudest window, then hold peaks under -1.5 dBFS with a soft knee. */
const level = (x: Float32Array, target: number, win: number) => {
  const g = 10 ** ((target - db(loudest(x, win))) / 20);
  for (let i = 0; i < x.length; i++) {
    const v = x[i] * g,
      a = Math.abs(v);
    x[i] = a < 0.6 ? v : Math.sign(v) * (0.6 + 0.24 * Math.tanh((a - 0.6) / 0.24));
  }
  return x;
};

/** How far (semitones) a take is from the note it is named after: the median of a few windows. */
function tuned(x: Float32Array, named: number): number {
  const f0 = 440 * 2 ** ((named - 69) / 12);
  const est = [0.05, 0.1, 0.16, 0.24]
    .map((t) => (f0 > 180 ? tone(x, Math.round(t * SR), f0) : pitch(x, Math.round(t * SR), SR, f0 / 1.06, f0 * 1.06, 0.16)))
    .filter((f) => f > 0)
    .map((f) => midi(f) - named)
    .sort((a, b) => a - b);
  const d = est[est.length >> 1];
  if (d === undefined || Math.abs(d) > 0.8) throw new Error(`cannot tune ${named}: ${est}`);
  return d;
}

interface Slice {
  at: number;
  len: number;
  midi?: number;
  name?: string;
}
const kit: { sprites: Record<string, { s: Slice[]; first: number; loop?: number }> } = { sprites: {} };

async function encode(name: string, x: Float32Array, kbps: number) {
  const tmp = `${RAW}/${name}.wav`;
  wav(tmp, [x]);
  await run('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-c:a', 'libopus', '-b:a', kbps + 'k', '-vbr', 'on', '-ac', '1', `${OUT}/${name}.ogg`]);
  await run('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-c:a', 'libmp3lame', '-b:a', '64k', '-ac', '1', `${OUT}/${name}.mp3`]);
}

async function sprite(name: string, parts: { x: Float32Array; midi?: number; name?: string }[], kbps: number) {
  const total = parts.reduce((a, p) => a + p.x.length + GAP, GAP);
  const x = new Float32Array(total);
  let at = GAP;
  const s: Slice[] = [];
  for (const p of parts) {
    x.set(p.x, at);
    s.push({ at: +(at / SR).toFixed(5), len: +(p.x.length / SR).toFixed(4), ...(p.midi !== undefined ? { midi: +p.midi.toFixed(3) } : {}), ...(p.name ? { name: p.name } : {}) });
    at += p.x.length + GAP;
  }
  // the codecs may pad the start: the player finds the first sound and shifts by the difference
  const t = 0.05;
  let f = 0;
  while (Math.abs(x[f]) < t) f++;
  kit.sprites[name] = { s, first: +(f / SR).toFixed(5) };
  await encode(name, x, kbps);
}

const jobs: Promise<void>[] = [];
for (const [k, inst] of Object.entries(INST)) {
  const parts = inst.notes.map((n) => {
    let x: Float32Array = decode(`${RAW}/inst/${k}_${n}.wav`);
    x = x.slice(onset(x));
    // the libraries name notes an octave low; the exact pitch is then measured around that
    const q = /([A-G]#?)(\d)/.exec(n)!;
    const named = NAMES.indexOf(q[1]) + 12 * (+q[2] + 2);
    const m = named + tuned(x, named);
    x = fade(x.slice(0, Math.round(inst.len * SR)), 0.0015, inst.len * 0.35);
    level(x, inst.db, 0.2);
    return { x, midi: m, n };
  });
  parts.sort((a, b) => a.midi - b.midi);
  console.log(k.padEnd(8), parts.map((p) => `${p.n.replace(/.*_/, '')}=${p.midi.toFixed(2)}`).join(' '));
  jobs.push(sprite(k, parts.map((p) => ({ x: p.x, midi: p.midi })), 40));
}
jobs.push(
  sprite(
    'drums',
    Object.entries(DRUM).map(([name, [, len, d]]) => {
      let x: Float32Array = decode(`${RAW}/inst/drum_${name}.wav`);
      x = x.slice(onset(x));
      return { name, x: level(fade(x.slice(0, Math.round(len * SR)), 0.0005, len * 0.5), d, 0.06) };
    }),
    56,
  ),
);
// one-shots: the ones needed in the first second travel apart from the rest
const FIRST = ['bloom', 'tap', 'flip', 'slap'];
for (const [file, keys] of [['fx0', FIRST], ['fx1', Object.keys(POOL).filter((k) => !FIRST.includes(k) && !['bird', 'gull', 'owl', 'wood', ...BIG].includes(k))], ['fx2', BIG], ['wild', ['bird', 'gull', 'owl', 'wood']]] as const)
  jobs.push(
    sprite(
      file,
      keys.flatMap((k) =>
        POOL[k].cuts.map(([f, a, b, g = 0, hp = 80]) => {
          let x: Float32Array = decode(`${RAW}/el/${f}.mp3`).slice(Math.round(a * SR), Math.round(b * SR));
          x = highpass(x, hp);
          x = x.slice(k === 'bird' ? 0 : onset(x, 0.02));
          return { name: k, x: level(fade(x, 0.001, Math.min(0.12, x.length / SR / 3)), POOL[k].db + g, 0.12) };
        }),
      ),
      48,
    ),
  );
for (const [name, [f, sec, hp, d]] of Object.entries(LOOP)) {
  // the tail is folded over the head with an equal-power fade, so the loop has no seam
  const x = highpass(decode(`${RAW}/el/${f}.mp3`), hp);
  const xf = Math.round(0.5 * SR);
  const n = Math.min(Math.round(sec * SR), x.length - xf - Math.round(0.1 * SR));
  const y = x.slice(0, n);
  for (let i = 0; i < xf; i++) {
    const u = i / xf;
    y[i] = x[i] * Math.sin((u * Math.PI) / 2) + x[n + i] * Math.cos((u * Math.PI) / 2);
  }
  level(y, d, 0.4);
  // lead-in and lead-out copies of the loop: codec edges stay outside the loop points
  const pad = Math.round(0.08 * SR);
  const z = new Float32Array(n + pad * 2);
  for (let i = 0; i < z.length; i++) z[i] = y[(((i - pad) % n) + n) % n];
  kit.sprites[name] = { s: [{ at: pad / SR, len: n / SR }], first: 0, loop: n / SR };
  jobs.push(encode(name, z, 40));
}
await Promise.all(jobs);
writeFileSync('src/audio/kit.json', JSON.stringify(kit));
const size = (e: string) => Object.keys(kit.sprites).reduce((a, k) => a + statSync(`${OUT}/${k}.${e}`).size, 0) / 1e6;
console.log(`ogg ${size('ogg').toFixed(2)} MB, mp3 ${size('mp3').toFixed(2)} MB, kit.json ${readFileSync('src/audio/kit.json').length} bytes`);
void execFileSync;
