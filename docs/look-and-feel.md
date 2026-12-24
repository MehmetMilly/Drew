# Drew: look and feel

## 1. The idea in one line

**Your doodle, cut out with scissors and stuck onto a painted world that takes it seriously.** The player's line is always the strongest thing on the screen: dark, wobbly, never cleaned up. Behind it everything is soft watercolour with no outlines. In front of it everything is black felt-tip and white paper.

## 2. Materials

- **Creatures**: the player's line in dark ink; inside every closed area a wash of its crayon with a darker rim where the water dried, a light patch and a little paper grain; around it all a white cut-paper edge and a soft bleed of its colour. Painted by `src/render/creature.ts`. This must hold on every background, night and snow included.
- **The painted world** (`src/walk/scenery.ts`): each place is a three-stop sky, a sun or moon in wax crayon, clouds, three rows of hills that fade with distance, and trees of its own. Low contrast, no outlines, paper grain over the lot. It never competes with a creature.
- **The ground**: solid felt-tip black with a wobbly edge and tufts of grass. Small chalk things are buried in it (fish bones, keys, stars) for whoever looks.
- **Props and dangers**: felt-tip outline, flat fill, white cut edge, like stickers. One red accent if it can hurt.
- **The Eraser**: a big pink block with a blue sleeve that says "oops". Behind it is blank cream paper with a torn edge.
- **Paper things** (cards, name tags, speech): warm white `#FFFDF6`, black ink edge.
- **Plasters and tape** hold mended creatures together, and stay.

## 3. Line boil

Every line (world, creatures, UI doodles) re-jitters at **8 fps** using 3 cycling noise frames with an offset amplitude of about 0.8 px. It is the single cheapest way to make the whole page feel alive. Precompute the offsets per vertex per frame and never re-randomise them each tick, or the lines will shimmer. With reduced motion the boil is off.

## 4. Characters

- **Creatures** are the player's drawing, moved by the simulation, plus a face (`design.md` §9). Never redraw or tidy the line; the wobble is the personality.
- **Little Guy**: felt-tip stick figure, big round head, white eyes, a yellow scarf that flies behind him. Always readable against the sky because of his white edge.
- **Faces read at phone size.** The camera goes as close as it can while still showing what comes next: close on flat ground, further back when a problem is coming (`WALKVIEW`).
- **Dangers leave marks**: soot, a haircut, NOPE stamped on the forehead, plasters, for the rest of the walk (`CreaturePainter.mark`).
- **Speech** is one line at a time, above the tallest head, with a small tail, never over a face. A name card goes first, then speech, then the name of the place (`Fx.say`).
- **The Eraser gets close-ups**: it peers round the edge early on, and fills the screen when it wins.
- **Telegraphs**: every danger gives a sign before it acts: a shadow under the stamp, a fuse, the snip of scissors.

## 5. Motion principles

- **Physics carries the bodies and hand animation carries the faces.** Eyes, brows, sweat and "!" marks are keyed animation layered on simulated bodies.
- **Anticipation before every intent**: about 100 ms of wind-up before a throw, a crouch before a jump, a lean before a charge. This is what makes puppeted intent read as decisions.
- **Squash and stretch** on eye shapes, lumps and Little Guy's head at impacts and landings (scale x 1.3 / y 0.75 on landing, recovering over 120 ms).
- **Follow-through** is free from physics. Make sure tips trail, not lead.

## 6. Juice

| Event | What happens |
|---|---|
| Birth | the line jumps, colour floods in from the middle, eyes pop, a name card slaps on, its first noise, a short buzz |
| Landing | dust, squash |
| Something breaks | a short freeze, lines, a word ("BONK"), pieces |
| A limb comes off | colour spills out where it was; the piece grows eyes and says "wait!!" |
| Bomb | freeze, shake, "BOOM", the music ducks |
| Little Guy's end | freeze, a scribble cloud, then quiet before the card |
| New best | one green stamp |

- **Shake** never moves the interface and is off in Calm.
- **Words in the air** are hand-lettered, one at a time, and only for the biggest moments.
- **Rare on purpose**: if everything pops, nothing does.

## 7. Time slow while drawing

On pen down the world almost stops, the music sinks to a hum and the pencil becomes the loudest thing. At the birth it all comes back at once. Timings are in `design.md` §3 and `audio.md` §2.

## 8. Interface

- **Technology**: DOM and CSS over the canvas (`src/walk/walk.css`, `dom.ts`, `cards.ts`). Animate only `transform` and `opacity`. Text is real text.
- **Fonts**: *Gochi Hand* for names, numbers and buttons; *Patrick Hand* for everything smaller. Both are self-hosted.
- **On the walk** there are three things on the screen: the metres, pause, and the crayon. Nothing else, ever.
- **Cards** slide up from the bottom, show who they are about, and have **one yellow button**. Everything else on them is white or plain text. The world stays visible above.
- **Pressable things** are at least 44 px, have a thick dark underside, and go down when pressed.
- **Easing**: strong ease-out for things that arrive, 150 to 280 ms. Nothing starts from nothing: begin at 95% size.
- **Frequency rule**: the more often something happens, the less it animates. "Again" is instant.
- **Between places** a crayon scribbles over the screen and rubs away on the other side.
- **Words** are few, plain and lower-case, the way a child writes a label.
- **Phone first**: the whole screen, upright, under the notch and the corners (safe areas). Landscape and tablets see more of the world, not bigger buttons.

## 9. The review rubric (for self-review and critic subagents)

Before calling any visual milestone done, run `npm run shots:walk` and look at `review/scenes.png` at phone size. Report problems as a table with Before / After / Why.

1. **Squint**: is the doodle the first thing you see?
2. **Faces**: can you tell what everyone on screen feels?
3. **Colour jobs**: is every colour doing only its job (`CLAUDE.md`)?
4. **Danger**: is the next danger readable half a second after it appears?
5. **Weight**: does everyone touch the ground they stand on?
6. **One button**: is there one obvious thing to press, and does it say what it does?
7. **Words**: could any of them go?
8. **Clip test**: would this frame stop a thumb?
9. **A small joke**: is there one, for people who look?

## 10. Pictures outside the game

The icon, the store pictures and the shared-link picture are painted by the game's own painters (`src/dev/storeart.ts`, `tools/store.mts`, `tools/scenes.mts`), so they can't drift from it. No generated images are used.
