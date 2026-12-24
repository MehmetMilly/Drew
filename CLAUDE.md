# Drew

A phone game (Android app and web page) where everything you draw comes alive. You draw a creature in a few seconds; when the ink dries colour floods in, it opens its eyes and carries a tiny stick figure called **Little Guy** towards home, clumsily and heroically, with an eraser rubbing out the page behind them. The ones who survive move in with you. A body comes from your drawing's geometry. You never steer it.

The game is `src/walk/` (page: `index.html`). The first version (levels, Sumo, Daily: `src/game/`, `src/ui/`, `src/levels/`, page: `classic.html`) no longer ships and is kept as a testbed for the simulation both share.

## The ideas everything serves

- **Alive.** Every stroke becomes part of a creature with eyes and a will. There are no dead tools, walls or platforms the player can draw.
- **They stay.** A drawing is somebody you keep, not a tool you use. Names, plasters, homes and songs matter more than scores.
- **Body plan.** What a body can do comes from geometry only: line, loop, zigzag, scribble, plus where line ends sit. Different bodies must behave visibly differently. The game also guesses what a drawing depicts, for names, jokes and wishes; a guess never changes the physics.
- **Puppeted intent, simulated consequence.** Creature intent (walking, reaching, grabbing, throwing, jumping) is driven by compliant velocity servos, clamped to what the body can physically reach. Everything that follows from intent (weight, collisions, buckling, tearing, flying) is real physics. This split is what makes creatures look purposeful and still have outcomes that depend on the drawing.
- **Every drawing gets somewhere.** The walk is tested with hundreds of strangers' real doodles, not with ideal ones. No kind of body may be useless, and no single one may be the answer to everything.
- **Clip moment.** Every walk contains one moment worth sending to a friend. The game films itself, cuts it and offers it.
- **Toy first.** Drawing one creature and watching it live has to be delightful before anything else works. When toy feel and content compete, the toy wins.
- **Nothing interrupts.** No forced adverts, tutorials, pop-ups or streaks. Everybody is treated the way a child should be.

## Color jobs (one meaning per color, never reused)

| Color | Job |
|---|---|
| Crayon colours (`src/render/crayons.ts`), always inside a dark outline and a white cut edge | alive: somebody the player drew |
| Felt-tip black `#1B1B1F` | the world: ground, props, Little Guy, all lettering |
| Danger red `#E23B2E` | threats |
| Highlighter yellow `#F2C230` | what matters: Little Guy's scarf, things to pick up, the one main button |
| Non-photo blue `#7FB2E5` | the game talking to the player: first-time hints, debug |
| Stamp green `#2FA84F` | the NEW BEST stamp only |
| The Eraser's pink | the Eraser and its small relatives |

## Docs: read the matching one before working in its area

- `docs/design.md`: rules, drawing grammar, anatomy, creature brain, Little Guy, the walk, dares, Home, crayons, money. Read before changing any game rule or behaviour.
- `docs/physics.md`: simulation spec, actuators, spike lessons and tuning targets. Read before touching `src/sim/` or tuning how creatures move.
- `docs/release.md`: Google Play, accounts, keys, the store page. Read before touching `android/`, adverts or the shop.
- `docs/next.md`: why the game became what it is, with the measurements behind it.
- `docs/classic.md`: the first version's modes. `docs/levels.md`: metrics, the chapter plan, every level, Sumo opponents, Daily modifiers, validation rules. Read before authoring or tuning a level.
- `docs/look-and-feel.md`: art direction, UI, motion, juice and the review rubric. Read before any rendering, UI or animation work, and for every visual review.
- `docs/audio.md`: buses, sound list, music, sourcing and licenses. Read before any audio work.
- `reference/spike/`: a throwaway prototype that validated the core. Learn from its numbers and failures; the architecture in `docs/` supersedes it.

## Project skills

- `mobile-native`: touch, viewport, safe areas, PWA.
- `animate`: any UI motion.
- `diagnosing-bugs`: hard simulation or determinism bugs.

Each fact lives in exactly one doc. When play reveals a doc is wrong, fix the doc and log the change in `DECISIONS.md` (date, what changed, why).

## Commands (keep this list current)

- `npm run dev`: dev server, reachable from a phone on the LAN
- `npm test`: unit tests
- `npm run verify`: robots play walks, dares and classic levels; reading real doodles, determinism, monkey and performance checks; prints a table
- `npm run metrics`: regenerates `LEVEL_METRICS.md` from the simulation
- `npm run shots:walk`: the game's main scenes played for real, side by side in `review/scenes.png`, for visual review
- `npm run store`: icons, share picture and Google Play pictures, painted by the game into `public/`, `android/` and `store/`
- `npm run android`: builds the test app (`android/app/build/outputs/apk/debug/app-debug.apk`); needs `ANDROID_HOME` and Java 21
- `npm run android:release`: the signed bundle for Google Play (docs/release.md)
- `npx tsx tools/monkey.mts [seconds] [seed]`: three careless players mash the real page; nothing may break
- `npx tsx tools/appcheck.mts`: the Android side (shop, adverts, sharing, back button, links) against a stand-in phone
- `npx tsx tools/walkbot.ts [runs]`, `tools/walkkinds.ts`, `tools/duelbot.ts [fights]`: robots that play walks, single problems and dares
- `npx tsx tools/looks.mts <out dir> band:7 home:12:night dare:lion:hat big:cat end:fell ...`: one moment posed and filmed as a contact sheet
- `npx tsx tools/playthrough.mts <out dir> [seconds] [seed] [webkit|chromium] [friends]`: an ordinary person's first minutes, filmed
- `npm run shots`: classic scenes and frame strips into `review/`
- `npm run shots:live`: drives the real toy page with a mouse pen and writes `review/live-pen.png`
- `npm run mix`: plays four levels headless and prints per-bus loudness against the audio.md §7 mix targets
- `/capture.html` (dev server only): records labelled human strokes into `tests/fixtures/human/`

## Conventions

- TypeScript strict. Simulation code in `src/sim/` is pure and deterministic: fixed step, seeded RNG, no DOM, no `Math.random`, no wall-clock time.
- The world renders on a canvas; menus and HUD are DOM/CSS layered on top.
- Tuning numbers live in `src/tuning.ts`, never inline.
- Before calling any milestone done, run `npm run verify` and look at `npm run shots:walk` output with your own eyes.
