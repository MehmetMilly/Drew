# Drew: handoff

Written 2026-12-24 at the end of the first build. It describes where the game stands, how it got here, and what's known about its weak spots. It isn't a plan or a rulebook. The direction from here is open.

## Where it stands

Drew is a complete, playable browser game. Mehmet's friends are playing it from a shared link, on iPhones, Android phones and an Android tablet.

- **Live:** https://drew-game.vercel.app. The Vercel project is drew-game, on Mehmet's Hobby account, linked locally through `.vercel/`. The OG share image works in WhatsApp.
- **Mirror:** a public Claude artifact at https://claude.ai/artifact/MhRwYtjiPSWkQLEXiECbyC. It holds the same build, made with a relative base (`vite build --base=./`). It was the first way friends played, before Vercel.
- **Repo:** https://github.com/MehmetMilly/Drew, branch main. Everything up to this handoff is pushed.
- **Size:** about 18.6k lines of TypeScript, about 600 KB loaded in all, with no framework and no runtime dependencies. It works offline as a PWA.

Mehmet's goal for the next stage, in his words, is to "take it to an entire different level, then fully publish it". "Publish" hasn't been defined further. It could mean a custom domain, app stores through a wrapper, itch.io or Poki-style portals, or a proper launch with a trailer. None of that has been explored.

## What the game is

The pitch, the core ideas and the colour jobs are in `CLAUDE.md`. The full specs are in `docs/`: design, physics, levels, look-and-feel and audio. Those docs were treated as the single source of truth while building, and they were corrected whenever play proved them wrong. `DECISIONS.md` logs every one of those corrections, with the reason.

In one paragraph: you draw a creature in a few seconds. The game reads only the geometry of the strokes (line, loop, zigzag, scribble, and where line ends sit) and builds a body from it. The creature opens its eyes and tries to protect Little Guy, a tiny stick figure in a yellow scarf. You never steer it. Its intent comes from velocity servos that are clamped to what its body can reach. Everything that follows from that intent is real Verlet physics, so a spider and a stick man really do behave differently.

### Content

- **Story:** five chapters of five levels each, 25 in all. They are It's Alive, Boing, Heavy Stuff, Wet Paper and The Eraser, ending with the Big Eraser boss. Goals are HUG, SAVE, HOME (walk or carry him to a flag), SCORE (pass balls up to a hoop) and BOSS. Hazards include boulders, crushers, bombs, a ninja that cuts ink, wind, rising water, spikes, see-saws, rope bridges, cracked floors, scissors, fire, smudgers and the Eraser itself.
- **Sumo:** a 12-opponent ladder of pre-drawn foes, plus two-player pass-and-play (best of five). The ring sits over lava. Little Guy watches from a cage hung top-right, and the cage swings open when you win. At time-out the ring shrinks until someone falls, and if both sides fall it's a loss.
- **Daily Doodle:** the date picks one of 12 arenas and one of 10 modifiers. Every allowed pair is checked to be winnable. There are calendar stamps and a streak.
- **Sketchbook:** the Hall of Heroes (every winning creature, which you can tap to bring back to life), the Doodle Pad sandbox, and the Pencil Case (7 cosmetic pencils unlocked by badges and the Sumo ladder).
- **Onboarding:** on first launch, an auto-pen draws five bodies in front of you and each one shows off. Every level has a standing tip strip. Behind it, "stuck?" offers a blue trace of a working body, or a watched demo where the auto-pen solves the level.
- **Replays:** runs re-simulate deterministically. The game scores the attempt's "money moment" and plays it back slowed with a zoom. You can also Watch the full drawing as a timelapse, or Save a clip through MediaRecorder.

Nothing is stored remotely. Save data is one versioned localStorage blob, and there are no accounts, analytics or ads.

## How it's built

- **Stack:** Vite and strict TypeScript. The world is drawn on Canvas 2D across three stacked canvases (backdrop, world, ink overlay). Menus and HUD are DOM and CSS on top. Vitest runs the unit tests, and Playwright drives screenshots and browser checks.
- **`src/sim/`** is pure and deterministic: a fixed 60 Hz step, a seeded RNG, no DOM and no clock. That is what makes replays, validation and the hint demos possible. The same scenario hashes identically in Node and in the browser, and `verify` checks this.
- **`src/render/`** draws graphite ribbons with grain and line boil, felt-tip terrain, faces, props, the stage and its effects.
- **`src/game/toy.ts`** is the central play controller: pen input, attempts, the auto-pen, hints, the win and fail beats.
- **`src/ui/shell.ts`** is the whole DOM shell: every screen, note and card.
- **`src/levels/`** holds the level data: one file per chapter, plus `sumo.ts`, `daily.ts` and the per-level tips in `tips.ts`.
- **`src/audio/`** has mixer buses with ducking, a synthesised doodle voice per creature, procedural sound effects, a few Kenney CC0 samples, and an adaptive music loop.
- **`src/tuning.ts`** holds every tuning number.

`README.md` lists the commands. `PLAN.md` is the original module plan; most of it still matches the code.

### The checking tools

This is the part of the codebase that made fast iteration safe.

- **`npm run verify`** prints one table covering:
  - classifier accuracy on synthetic, human and Quick, Draw! strokes;
  - determinism across three Node runs and Node against the browser;
  - a monkey test of 300 random scribble sets;
  - anatomy checks on the canonical bodies;
  - each Sumo rung beaten by at least 2 body kinds;
  - each Daily arena and modifier pair winnable;
  - each story level: its reference solutions win, they stay robust under jitter (at least 80%), and lazy drawings fail. The lazy set is a line, a box, a roof, a blob, scrawls, a pillar and a cage.
  - step time and browser fps under 4× CPU throttle.
- **`tools/fairness.ts <id>`** counts how many of 10 ordinary bodies win a level. After the playtests, this became the real difficulty metric, with a target of at least 5 of 10.
- **`tools/sumocheck.ts`** is a fast check of the Sumo ladder on its own.
- **Screenshot scripts** in `tools/` (`uicheck`, `hintshot`, `tutshot`, `demostrip`, `sumoshot2` and others) write contact sheets into `review/`. That folder is gitignored, so it only exists locally. It also holds the two critic reports, `review/CRITIC-phase4.md` and `review/CRITIC-final.md`.
- **`/capture.html`** (dev server only) records labelled human strokes for the classifier fixtures.

The last full `verify` was ALL GREEN on 2026-10-04. The table is in `PROGRESS.md`. Since then the Sumo cage and overtime changes were checked only with `sumocheck` (all 12 rungs still beatable by 2 or more kinds), plus `npm test` and `tsc`. The full table hasn't been re-run.

## How it was made

A previous Claude session built it in phases, following `PROMPT.md` (the original build brief) and `PLAN.md`. The phases were: the toy, grammar and metrics, a Chapter 1 vertical slice, Chapters 2 to 5, the modes, then polish. Between them it used bounded subagents, defined in `.claude/agents/`, for level tuning, audio, QA and visual critique. It also has project skills in `.claude/skills/`. `PROMPT.md`, the agent files and the "conventions" part of `CLAUDE.md` were written for that build process. They describe how the first build was run, and the next stage doesn't have to follow them.

There were three rounds of real-person feedback:

1. **Mehmet's first play:** too hard, no way to get unstuck, and modes locked behind Chapter 1. This led to every mode being opened, a hint button and a bigger Little Guy.
2. **A long playtest with an adult and a kid.** Their core complaint was "you just don't know what would work". This produced:
   - the tutorial and the hint ladder;
   - eight levels eased, using the fairness metric;
   - a longer happy win beat and a try-again button;
   - the rubber-arm haul (a tall creature used to levitate Little Guy up onto itself, and now a hand visibly stretches down to grab him);
   - Sumo rebuilt with solid collisions, lava, a shrinking ring and the cage;
   - quieter music.

   The guiding line from that pass, logged in `DECISIONS.md`, was "teach, don't punish". Mehmet wanted it "cute and fun, not infuriating".
3. **Friends on the live link:**
   - Android showed a black page. The cause was a desynchronized canvas context, which Android composited as opaque. It was removed.
   - Back on the Sketchbook landed on Settings. Buttons fire on pointer-up, and the browser's follow-up click hit whatever button appeared under the finger on the new screen. A global click swallow now runs for 450 ms after any press.

   Both fixes are live.

## Known weak spots and open threads

These are honest observations, in no particular order. The critic reports in `review/` have more detail and pixel-level evidence.

- **Scale on a phone.** The world is a fixed 720×1280 page, letterboxed, with the floor at y 1190. Most action happens in the bottom band, and much of the page is empty paper above it. Little Guy is drawn 1.3× bigger (render only), because scaling his sim body broke four levels. Camera zoom was tried and dropped, because most levels use the full 720 px width. Both critics called this the biggest gap between the game and the "first ten seconds" in `docs/design.md` §1. It's a structural question: how levels are framed, or laid out, for a portrait phone.
- **Visual identity.** It looks like a pencil sketchbook: graphite ink, felt-tip world, paper textures, washi tape. It's coherent, but critic items are still open:
  - the Big Eraser is too small, and its phases look alike;
  - bumpers and bombs read the same;
  - each chapter's paper needs more character (paper warmth, kraft contrast);
  - the Pencil Case strip and the Daily calendar page are unfinished;
  - the intent line can point into terrain.

  Several planned touches were never built: level-card thumbnails as real art, doodled HUD icons, Little Guy on the title screen, and a left-handed layout.
- **Audio.** The music is a procedural placeholder; no real track was ever chosen. The mix was balanced by measurement (`npm run mix`), never by ear on phone speakers. A few sounds are missing: a spring creak before a boing, a sound for Little Guy boarding, and smudger footsteps.
- **Creature limits:**
  - stick figures can't raise their arms above their head, because the head blocks the swing;
  - the giant's long limbs crinkle into zigzags under load;
  - ninja slashes sever without the full severed-piece beat;
  - creatures without hands (spider, worm, hopper, floater) can't fetch in SCORE levels, which caps those levels' fairness;
  - stretch tears can happen at ledge and pit edges.
- **Money moments.** "Closest call" and "big impulse near him" were designed but aren't scored, because the sim doesn't emit those events.
- **Level traps found while tuning:**
  - In 3-5, a lower slab below about y 1040 puts Little Guy inside the flag's win box, and the level wins silently.
  - 4-1's water speed of 47 px/s sits in a narrow band: at 45 the lazy wall wins, and at 50 too few bodies pass.
  - The Sumo ring narrower than x 130–590, or the cage lower than y 440, leaves Big Doris and the Champion beatable by heavy bodies alone.
  - Notes like these are in `DECISIONS.md` next to the change that found them.
- **Performance** was measured at 60 fps with about 880 particles under 4× CPU throttle, and 0.95 ms per sim step in Node. It hasn't been profiled on a real low-end phone. Friends on Android are playing it, and none has reported lag.
- **Not done for a real launch:**
  - no analytics or crash reporting;
  - no custom domain;
  - no store or portal packaging;
  - no trailer or press kit;
  - no localisation (English only, by choice);
  - no landing page beyond the game itself.

## Practical facts

- **Deploys:**
  - **Vercel:** run `npx vercel deploy --prod --yes` from the repo root. `vercel.json` builds with `npx vite build` into `dist/`.
  - **Artifact mirror:** build with `--base=./` into a scratch folder, then republish `index.html` and the new hashed `assets/main-*.js` and `.css` to the slug above, removing the old hashed files. The mirror currently serves `main-D9TKpyMd.js` and `main-DPtZaPD0.css`.
- **Service worker:** `public/sw.js` loads the page network-first and hashed assets cache-first. Players get a fix after one refresh.
- **Local preview:** `.claude/launch.json` starts the dev server for the desktop app's browser pane. `npm run dev` listens on the LAN, so a phone on the same Wi-Fi can open it.
- **Gitignored:** `.env.local` and `.vercel/` were created by `vercel link`.
- **Asset licences:** in `CREDITS.md`. The fonts are Gochi Hand and Patrick Hand, both OFL. The samples are CC0.
- **Who it's for:** Mehmet's general preferences, and how he likes to be talked to, are in his global `~/.claude/CLAUDE.md`. For this game specifically, he plays it on his iPhone, shares it with friends over WhatsApp, and judges it by how it feels in their hands. He's wanted it charming and forgiving over clever and hard.
