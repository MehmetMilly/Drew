# Drew

Your terrible drawing opens its eyes, gets a name, and carries a very small man home. A phone game for Android and the web.

![Drew](store/feature.png)

Live build: [drew-game.vercel.app](https://drew-game.vercel.app/)

## Play locally

```bash
npm install
npm run dev
```

Open the printed URL on a phone or a desktop browser (`vite --host` listens on the LAN).

## Deploy

Build the static bundle into `dist/`:

```bash
npm run build
```

Upload `dist/` to any static host (Vercel, Cloudflare Pages, Netlify, GitHub Pages, or an S3 bucket). There is no server runtime. Once loaded, the service worker (`public/sw.js`) caches the assets so the game installs to the home screen and runs offline.

## What's in it

- **The Long Walk:** an endless page. Draw somebody, then draw whatever he needs next, with an eraser coming up behind.
- **Home:** the doodles who survive move in, nap, squabble and play in a band.
- **The Field Guide:** 153 things the game can recognise, each page filled with your own drawing.
- **Dares:** a doodle inside a link. A friend draws something to push it off the page. No server.
- **Clips:** every walk films itself and cuts an upright video.

## How it works

- `src/sim/` is a pure, deterministic Verlet simulation (fixed step, seeded RNG, no DOM). Creatures read the geometry of the strokes (line, loop, zigzag, scribble, and where the ends sit) into a body plan. Velocity servos drive what they intend; everything that follows is real physics.
- `src/walk/` is the game: painting, cards and sound for the walk, Home, dares and clips. `src/render/` paints creatures and faces.
- `android/` is the app around it (Capacitor). `docs/release.md` says how to publish it.
- `src/game/`, `src/ui/` and `src/levels/` are the first version (`classic.html` in development), kept to test the simulation.
- Tuning numbers live in `src/tuning.ts`.
- Design, physics, level, look-and-feel and audio specs are in `docs/`. Decisions are logged in `DECISIONS.md`.

## Checks

| Command | What it does |
|---|---|
| `npm test` | unit tests |
| `npm run typecheck` | TypeScript strict check |
| `npm run verify` | robots play walks, dares and classic levels; determinism, monkey and performance checks |
| `npm run shots:walk` | the main scenes, side by side, into `review/scenes.png` |
| `npm run store` | icons and store pictures |
| `npm run android` | the Android test app |
| `npm run metrics` | regenerates `LEVEL_METRICS.md` |
| `npm run shots` | Playwright screenshots and frame strips into `review/` |
| `npm run shots:live` | drives the live page with a mouse pen and writes `review/live-pen.png` |
| `npm run mix` | measures per-bus audio loudness against the targets in `docs/audio.md` |

## Credits

See `CREDITS.md` for audio, dataset, and font sources and licenses.
