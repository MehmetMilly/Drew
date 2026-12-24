# Credits

## Data

- **Quick, Draw! dataset** by Google Creative Lab, licensed CC BY 4.0
  (https://github.com/googlecreativelab/quickdraw-dataset). **Ships in the game**, credited on its
  credits page:
  - the strangers' doodles found in cages (`src/walk/strangers.ts`): a small selection, simplified,
    rescaled and coloured in;
  - the model that guesses what was drawn (`src/guess/`, made by `tools/guess/`), trained on it.

  Also used in tests only: `tests/fixtures/doodles.json` and 1,000 single strokes in
  `tests/fixtures/quickdraw/strokes.json`.

## Code that ships with the game

- **mp4-muxer** (Vanilagy, MIT): puts the filmed clips into an .mp4.
- **Capacitor** and its app, filesystem, haptics and share plugins (Ionic, MIT); **@capacitor-community/admob** (MIT);
  **@capgo/native-purchases** (Capgo, MPL 2.0, unmodified, source on npm and GitHub). Android app only.

## Audio

### The Long Walk, Home and the Band (`public/audio/walk/`)

Every file is a sprite in two formats, `.ogg` (Opus) and `.mp3`, built by `tools/audio-build.mts`.

**Instruments and percussion**: recordings by **Versilian Studios** (Sam Gossner and contributors),
licensed **CC0 1.0** (no attribution required; credited here anyway; licence files checked 2026-12-24).
Changes: a few notes picked per instrument, mixed to mono, trimmed to the attack, shortened to 0.1-1.6 s
with a fade, levelled, softly peak-limited, joined with 60 ms gaps.

| Shipped file | Recording | Library |
|---|---|---|
| `pizz` | violin section, pizzicato | VSCO 2 CE |
| `bass` | solo contrabass, pizzicato | VSCO 2 CE |
| `clar` | clarinet, sustained | VSCO 2 CE |
| `tuba` | tuba, staccato | VSCO 2 CE |
| `bsn` | bassoon, staccato | VSCO 2 CE |
| `uke` | strumstick, finger-picked | VCSL |
| `glock` | glockenspiel | VCSL |
| `whistle`, `hoot` | small ocarina; ocarina with vibrato | VCSL |
| `harmo` | Hohner Super 64 harmonica | VCSL |
| `marim`, `vibes`, `kalim` | marimba; vibraphone, soft mallets; thumb piano (Kenya) | VCSL |
| `drums` | bass drum, snare, hi-hat, shaker, tambourine, sleigh bells, toms, woodblocks, triangle, claps, bongos, slit drum, cowbell, guiro, flexatone | VCSL |
| `drums` (cymbal) | suspended cymbal | VSCO 2 CE |

VCSL: https://github.com/sgossner/VCSL. VSCO 2 CE: https://github.com/sgossner/VSCO-2-CE.

**One-shots and beds**: generated with **ElevenLabs** sound effects (model `eleven_text_to_sound_v2`,
https://elevenlabs.io) on a paid Starter plan, whose terms allow commercial use. Changes: cut, mixed to
mono, high-passed, levelled, joined; loops folded over themselves with a 0.5 s crossfade.

| Shipped file | Prompt(s) |
|---|---|
| `fx0` (bloom) | “Cute cartoon paint splash, one quick juicy squish with bubbles popping at the end, no music” / “Cartoon juicy splat with a bubbly wet tail, single, funny, close” / “Ripe tomato splat squish, wet and round, single hit, dry room” / “Paintbrush full of water splashing colour onto thick paper, one juicy satisfying splat, close and dry” |
| `fx0` (tap) | “Knocking on a hollow little wooden box, four separate single knocks, close and dry” / “Five separate single taps of a wooden pencil on a wooden desk, evenly spaced, silence between, close microphone, dry” |
| `fx0` (flip) | “One quick flip of a thick paper page, crisp, close microphone” / “Two separate single page turns of a sketchbook, soft paper flips, silence between, close microphone, dry” |
| `fx0` (slap) | “Three separate sticker slaps, a small sticky paper label smacked onto paper, silence between, dry” |
| `fx1` (rip) | “Three separate short quick tears of a sheet of paper, silence between them, close microphone, dry” / “Two short fast paper rips with a pause between, crisp, close microphone, dry” |
| `fx1` (crumple) | “A big ball of crumpled paper bursting apart, one crunchy hit, close, dry” / “Two separate quick crumples of a sheet of paper into a ball, silence between them, close microphone, dry” |
| `fx1` (slam) | “A huge rubber stamp slammed down on a desk, one heavy wooden thunk with a rubbery squish, comic, dry” / “One heavy office stamp slam, ka-chunk, big and satisfying, close, dry” |
| `fx1` (snip) | “Three separate crisp snips of big metal scissors cutting paper, silence between, close microphone, dry” |
| `fx1` (shing) | “Large cartoon scissors opening with a quick metal shing then one snap shut, dry” |
| `fx1` (boom) | “Comedy explosion, a muffled poof boom with paper confetti fluttering down, not scary” / “Cartoon cannon pop, round punchy boom with a puff of smoke, short, funny” / “Cartoon explosion, round and punchy with crackling debris, single, short” |
| `fx1` (splash) | “One small cute splash, a pebble plopping into a pond, close, short” / “Stone plopping into deep water, round funny kerplunk, single, close” / “Person jumping into a swimming pool, short cartoon splash, single” |
| `fx1` (cheer) | “A crowd of tiny cute cartoon creatures cheering yaaay together, squeaky little voices, joyful, no music” / “Twenty tiny squeaky toy voices shouting hooray, adorable and silly, close, no music” / “Small group of little gibberish creatures giggling and cheering, high pitched, happy” |
| `fx1` (deflate) | “A balloon deflating with a silly wobbling raspberry and a sad little squeak at the end, comic” / “Whoopee cushion balloon flying away and going pfft, short, comic” |
| `fx1` (sticks) | “A bundle of wooden pencils snapping open and clattering on a table, short” |
| `fx1` (cork) | “Cork popping out of a bottle, single pop, close, dry” / “Two separate cork pops from a small glass bottle, silence between, close, dry” |
| `fx1` (plane) | “A tiny toy propeller plane buzzing past, cartoon, cute” |
| `fx2` (meow) | “One single short curious questioning meow from a big friendly cat, close, dry, cartoon, no music” / “Cute cat chirping "mrrp?" once, close and dry” |
| `fx2` (purr) | “Huge pleased cat purring, close, warm, low” |
| `fx2` (sneeze) | “Cute round fat little cartoon creature building up to a sneeze, ah... aah... AAH-CHOO, huge and comic with a puff of air” |
| `fx2` (herd) | “Tiny cartoon creatures running past in a panic, very fast pattering feet and squeaky little screams, comic, no music” |
| `fx2` (swat) | “Cartoon: huge soft paw slap whack then something flies away spinning into the distance with a falling whistle and ends in a tiny ting” |
| `fx2` (shimmer) | “Dreamy weightless shimmer, soft glassy swell floating upwards, gentle and magical, low gravity, no melody” |
| `wild` (bird) | “Small songbird chirping, a few short cheerful chirps with long pauses, close, clean, no background noise” |
| `wild` (gull) | “One seagull call far away, clean, no background noise” |
| `wild` (owl) | “Owl hooting twice, clean recording, no background noise” |
| `wild` (wood) | “Woodpecker drumming on a tree, one short burst, forest echo, clean” |
| `rub` (loop) | “Rubber eraser rubbing vigorously on paper, squeaky, rhythmic, close microphone, loud” |
| `roll` (loop) | “A giant ball of crumpled paper rolling over the ground, crinkly rumbling, steady” |
| `sea` (loop) | “Quiet beach, small gentle waves lapping, one or two distant seagulls, calm ambience” |
| `crickets` (loop) | “Crickets chirping steadily at night, gentle, clean recording” |
| `lava` (loop) | “Slow thick lava bubbling softly, gloopy pops, low and calm, comic” |
| `gust` (loop) | “Whistling cold winter wind, gentle, steady” |

**Synthesised in code** (no files, no licence): the pencil, doodle voices, Little Guy, the whistling lead,
kazoo, jaw harp, singing doodles and theremin (`src/audio/toys.ts`, `voice.ts`), and the cartoon sounds
in `synth.ts` and `synth-more.ts`. All tunes are original (`src/audio/songs.ts`).

### The classic page (`public/audio/`)

Sound effects ship as `.ogg` (Vorbis) with an `.mp3` fallback in `public/audio/`. Every file below is
from a **Kenney** pack, licensed **CC0 1.0** (no attribution required; credited here anyway).
Changes made to every file: converted to mono 44.1 kHz, leading and trailing silence trimmed
(UI ticks kept untrimmed), peak-normalised to -3 dBFS, 12 ms fade-out, encoded with ffmpeg
(`vorbis` 64 kbit/s stereo for .ogg, LAME q6 mono for .mp3). The game plays them with pitch and
level jitter and layers synthesised parts on top.

| Shipped files | Source file(s) | Pack | URL |
|---|---|---|---|
| `thud_0..2` | `impactSoft_heavy_000..002.ogg` | Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds |
| `plop_0..2` | `impactSoft_medium_000..002.ogg` | Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds |
| `bonk_0..2` | `impactPunch_medium_000..002.ogg` | Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds |
| `thwap_0..2` | `impactGeneric_light_000..002.ogg` | Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds |
| `stamp_0..1` | `impactWood_heavy_000..001.ogg` | Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds |
| `ui_0..2` | `select_001.ogg`, `select_002.ogg`, `tick_004.ogg` | Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds |

Author: Kenney (www.kenney.nl). Licence: https://creativecommons.org/publicdomain/zero/1.0/ (checked
on each pack's page and in its `License.txt` on 2026-10-03).

Synthesised in code (no files, no licence): pencil scratch, pen-lift tick, birth pop, doodle voices,
Little Guy and ninja voices, snap, boing, whoosh, grip squeak, boom, poof, footsteps, rumble, grind,
fuse hiss, room tone, woodblock countdown, win sting, fail sting, and the music loop. Added for
Chapters 2-5 and the modes (`src/audio/synth-more.ts`, still no files): rubber bounce, ball lob and
shot, score swish, duck squeak, spike cut, floor crack, bridge snap, plank clunk, wood creak, splash,
paddle slosh, drowning bubbles, kraken rise, latch and slurp, wind and fan, scissors snip and whirr,
fire crackle, whumph and embers, smudger nibble and squish, Eraser rub, thud and sharpener, the Daily
puff, the Sumo bully's stomp and grunt, the Sumo taiko and clap, and the per-pencil scratch timbres.

## Fonts

Both are bundled as WOFF2 in `public/fonts/`, with their licence texts next to them.

| Font | Author | Licence |
|---|---|---|
| Gochi Hand | HT Fonts (www.htfonts.com) | SIL Open Font License 1.1 (`OFL-gochi-hand.txt`) |
| Patrick Hand | Patrick Wagesreiter | SIL Open Font License 1.1 (`OFL-patrick-hand.txt`) |

## Everything else

The music, the pencil, the doodle voices and the cartoon sounds that aren't listed above are synthesised in the browser at run time (`src/audio/`). All art is drawn in code.
