# Drew: audio

## 1. Direction

**The pencil is the lead instrument.** While the player draws, the music sinks into a muffled hum and the pencil scratch is the loudest, most intimate sound in the game, close and dry like ASMR. At birth the music snaps back. Everything else is small, warm and funny: paper, rubber, wood, little voices. The game never sounds digital except on purpose, such as a scribble-burst explosion.

## 2. Mixer buses

```
Master (limiter)
├── Music      (walk score, band; low-pass + duck controls; one shared wooden room)
├── Pencil     (its own bus; never ducked)
├── SFX
│   ├── Creatures (voices)
│   ├── World     (impacts, hazards, water)
│   └── UI        (taps, stings, the birth)
└── Ambience   (place beds and calls)
```

- **Drawing**: while the pen is down Music gets a low-pass (20 kHz down to 700 Hz) and −10 dB. It lifts the moment the ink dries, even though time stays slow for the birth. World and voices drop in pitch and brightness with the time scale.
- **Ducking**: big hits (boom, shatter, a stamp that lands on somebody, Little Guy's end) duck Music and Ambience by 5–10 dB, 80 ms attack, 500 ms release.
- **Variation**: pools never repeat a take twice running and get about ±5% pitch and ±1.2 dB. Voices take turns between two or three shapes per mood.
- **Limits**: 3 voices talking, 3 of the same one-shot, 44 sampled notes at once.
- **Pan**: world x against the middle of the view, which follows Little Guy. Anything more than a screen and a half away is silent.
- **Unlock**: the audio context is made on the first touch, resumed on every later one, and suspended by `sound.hush()`.
- **Settings**: the mixer owns none. `sound.volumes(sfx, music)` sets them for the walk; the classic page pushes its own from the old save. `TRIMS` in `sound.ts` holds the walk's different balance.

## 3. Sound list (the walk)

"Rec" is a recording from the kit (§6). Every Rec sound that matters has a synthesised stand-in until its file has arrived.

| Moment | What you hear | Made of |
|---|---|---|
| Pencil | dry graphite scratch; grain follows speed | synth |
| **Ink dries** | juicy wet bloom, a round pop tuned to the chord, a glockenspiel run in the key of the music, a double blink, then the creature's first word going up. The first birth of a walk also starts the tune | Rec + synth + score |
| Graft | sticker slap, short run, happy voice | Rec + synth |
| Limb off / piece wakes | lead snap, paper rip / bloop and "waah" | synth + Rec |
| Feet, bounces, landings | pencil taps by body size, a soft drum under big ones; rubber notes for the legless; thud | synth + Rec |
| Leap, board, bail | boing or whoosh and "hup"; Little Guy squeaks, or shrieks | synth |
| Bridge / let go | slap and creak, straining voice / creak and relief | Rec + synth |
| Stuck | one ukulele note that waits, Little Guy's "hm?" | Rec + synth |
| Bomb | toy plane, fuse hiss, round boom with paper in it | Rec + synth |
| Paper ball | crumple, crinkly rolling loop by speed, crunch; bursting apart is the loudest and proudest | Rec + synth |
| Scissors | shing, whirr, snip, "ow"; jammed: clunk and a boast | Rec + synth |
| Stamp | slam and a low drum; quieter when it hits nobody | Rec |
| Eraser | three tuba notes when it wakes, then a scrubbing loop that grows and speeds up with `danger`; nibbles as it eats | Rec + synth |
| Smudger, spikes | squish, "shk" | synth |
| Rescue | sticks clatter, a run, a crowd of tiny doodles cheering | Rec + score |
| Ink bottle / crayon | cork and slosh / two notes that climb with each pickup in a row | Rec |
| Wind, ponds | gust and water loops by distance | Rec |
| Big surprises | a meow, a purr and a slap; a held breath and a sneeze; small feet in a hurry; a shimmer for the moon | Rec |
| Roadside | a bell, a raspberry, a small sneeze, two chirps, a boing, always with the coin | Rec + synth |
| QUICK! (dares) | the band holds its breath, a pop for what was drawn, a thud for the rock | synth |
| Losing | the band falls down the stairs, wah wah waaah, a balloon gives up, then two bright notes that ask "again?". A record swaps those for a fanfare and a cheer | Rec + score |
| UI | crayon tap, lower tap, page flip, cork and cheer (unlock), sticker slap, two low frowning notes (nope), a ukulele note in key (pluck) | Rec |

The classic page keeps its own list in `src/audio/sfx.ts` and `watch.ts`.

## 4. The doodle voice (synthesised, unique per creature)

Each creature gets a small formant voice:

- **Source**: a softened saw (a triangle for the tiny) through a chest low-pass and three band-pass formants, gliding between vowel pairs (a/o/e/u/i) on syllables of 60–120 ms. A mumbled consonant (b, d, g, w, y, m, or breath) starts each one. Nothing above 5.2 kHz: never harsh.
- **Pitch** comes from size: tiny creatures around 520 Hz, giants around 90 Hz.
- **Timbre** comes from kind:
  - Springy gets vibrato.
  - Heavy is lower with a growl (add sub-octave).
  - Floaty is breathy (more noise).
  - Worm is nasal (narrow formants).
- **Syllables** come from a seeded per-creature sequence, so each creature sounds like itself across replays.
- **Moods** (`sound.voice`): the pitch contour carries the feeling, the vowels stay the creature's own.
  - happy: giggle, "weee!", or a rising word. ow: a yelp that drops, or two.
  - effort: "hup", or a strained "mmneh". wah: a wobbling wail that runs out of breath.
  - boast: "ta-daaa". sleepy: a long yawn and a mumble.
- **When it talks**: a gasp and its two-syllable name at birth, then on events with a gap per mood. A creature that talks constantly becomes noise.
- **Little Guy** has the same engine an octave up: ooh, hm?, eek, whee, phew, yay, squeak, aaa.

## 5. Music

**Style**: small and playful, like a picture book. All tunes are original, written as data in `src/audio/songs.ts` and played live by a step sequencer on recorded instruments. No loops are shipped, so there is no seam, tempo and players can change at any time, and pickups can be tuned to the chord that is sounding.

**The walk** (`src/audio/score.ts`) has one 32-bar theme, "The Long Walk" (form ABCB), and seven bands to play it:

| Place | Key, bpm | Tune | Around it |
|---|---|---|---|
| Meadow | C, 112 | whistling, then ocarina, clarinet | pizzicato, ukulele, upright bass, brushes |
| Seaside | F, 108 | harmonica, marimba | ukulele, bongos, shaker |
| Woods | G, 104 swung | clarinet, bassoon, ocarina | marimba, log drums, woodblock |
| Night | E♭, 92 | vibraphone, low ocarina, clarinet | thumb piano, triangle |
| Snow | D, 116 | glockenspiel, pizzicato | sleigh bells, thumb piano |
| Volcano | C minor, 118 | bassoon, clarinet, harmonica | tuba, toms, cowbell |
| Space | E lydian, 104 | theremin, vibraphone | vibraphone and thumb piano patterns, claps |

- Before the first birth the band walks on the spot (four bars, no tune). The tune enters on the next bar after a creature is born. The drums enter when the Eraser wakes.
- Places change on a bar line; the old notes ring over the new ones.
- Every second time round the last verse drops the tune for four bars, so it does not nag.
- **Danger** fades in a tiptoeing bass, toms, a ticking woodblock and a high shiver, thins the tune, and pushes the tempo up to 9%.
- **Home** plays it at 76 bpm on thumb piano, vibraphone and ukulele, with a yawn now and then. **Duel** is a march in D.

**The Band** (`src/walk/bandsound.ts`): the doodles are the instruments. Four songs: Parade of the Short (G, 126), Moon Soup (a waltz in F, 126), The Sandwich Job (A minor, 116, swung), and the theme.

- A tap gives somebody the tune for eight bars while the rest play at a third of their level. After about a minute the song ends: a chord, nearly three seconds of nothing, one wrong note (a tuba if there is one).
- Roles are dealt again for a solo and when the middle section begins: tune, a line under it, answers in the gaps, long notes, bass, off-beats, strum, arpeggio, pads, twang, three kinds of drums. Two of the same part get different roles.
- One doodle alone plays the tune and fills its own holes. Four or more shout "hey!" at the end of a verse. The last chorus goes up a tone every third time round.
- Everyone is a little late and a little out of tune, always by the same amount: up to 26 ms and 8 cents.
- `onNote` fires within a frame of the sound.

## 6. Files, sources and licences

- **Kit**: `public/audio/walk/`, one sprite per instrument or pool as `.ogg` (Opus) with an `.mp3` fallback; the map is `src/audio/kit.json`. Built by `npx tsx tools/audio-build.mts <raw dir> fetch`, which trims, levels and folds loops, and measures the true pitch of every take. Do not edit the output by hand.
- **Instruments and percussion**: Versilian Studios' VCSL and VSCO 2 CE, CC0.
- **One-shots and beds**: ElevenLabs sound effects, prompts in `CREDITS.md`. The raw files are not in the repo.
- **Classic page**: the Kenney CC0 one-shots in `public/audio/`. The walk layers a few of them too.
- **Load order**: bloom, taps, flip and slap first; then the core band; the other one-shots; then the rest. A place's own instruments load when it is first needed, and the old band plays on until they are here.
- Record every new file in `CREDITS.md` with its source, licence and changes. Total for the walk stays under 4 MB.
- The pencil, voices, whistle, kazoo, jaw harp, choir and theremin stay synthesised (`src/audio/toys.ts`): they bend with the game in ways recordings cannot.

## 7. Mix targets

- **Loudness** (integrated, over a whole walk): music about −20 LUFS; everything together about −16. The loudest world moments sit about 6 dB over the music.
- **Pencil**: the loudest element while drawing. **Voices** sit above the world. **Ambience** is barely noticed.
- **Phones**: the music desk cuts below 130 Hz. Judge balance by the "on a phone" figure, which drops everything under 300 Hz, and give every low hit something in the middle.
- **Tools**:
  - `npx tsx tools/audio-render.mts <out dir> [jobs]` runs the real engine offline: places, bands, single sounds, or whole walks with a robot at the pen. It writes WAVs and reports loudness per bus, peaks, tuning, wrong-note rubs, timing and cost.
  - `npx tsx tools/audio-smoke.mts` checks it live: before the first touch, without audio, hidden and back, and the classic page.
  - `npm run mix` measures the classic page.
