# Drew: game design

The first version of the game (levels, Sumo, Daily) is described in `classic.md`.

## 1. North star

**Your terrible drawing comes alive, gets a name, gets hurt, gets patched up, and stays.** Everything else supports that.

The first minute: a painted meadow, Little Guy alone in a yellow scarf, waving. A pencil. No menu, no tutorial, no buttons. You scribble something with legs. The ink dries, colour floods into it, two eyes pop open and it makes a noise. A card slaps on: **"Eugene. A horse. 81% sure."** Little Guy shouts "my horse!!", climbs on, and it carries him off. There is a hole. The horse stops at the edge and looks at you. You draw a line across it. The line opens its eyes: "walk on me!". Then something pink starts to come up behind.

It works when a stranger laughs within ten seconds of picking up the phone, starts a third walk without being asked, and is sorry when a doodle is rubbed out.

## 2. The loop

**Home → walk → disaster → who comes home → Home.** A walk lasts one to three minutes and restarts in under a second.

1. **Walk** (§12): draw somebody, and draw the next thing whenever he is stuck.
2. **It ends**: hit-stop, one line about what happened, the distance, who came along, a clip of it.
3. **Home** (§15): up to three of the newborns move in by themselves; the player may pick others.
4. A reason to come back tomorrow: a letter, a wish, a crayon nearly complete, a gap in the Field Guide, a dare to answer.

## 3. Pen, ink and time

Numbers are in `WALKVIEW` and `WALK` (`src/tuning.ts`).

- **Pen down or wet ink** almost stops the world. It speeds up again over 200 ms at the birth.
- **Wet ink**: a stroke dries 0.62 s after the pen lifts (0.95 s the first time, because people add legs). Strokes drawn while others are wet are read together. Everything dry is born at once.
- **Reading** is generous: strokes near each other are one drawing, a gap in an outline is closed, an outline left open on one side is closed with a straight line, two dots over a smile are a face. The rules are in `physics.md` §3 and `src/sim/read.ts`.
- **Grafting**: a stroke that touches a living creature joins it, held on with tape.
- **Undo**: a two-finger tap while the ink is wet.
- **Ink** is one crayon at the bottom of the screen. Walking refills it slowly, bottles refill it a lot. The first creature of a walk has its own generous allowance, so nobody starts with half a cat.
- **Colour**: each creature is drawn with the next crayon in the box (§13).

## 4. The four marks (the whole drawing grammar)

| Mark | The player draws | It becomes |
|---|---|---|
| **Line** | any open stroke | bones and limbs, stiff but bendable |
| **Loop** | a closed shape | the largest loop is the **head** (eyes appear inside, sized to it); other loops are air sacs; all loops are buoyant and light |
| **Zigzag** | a sharp back-and-forth section | a **spring** the creature compresses and releases: a jump on legs, a punch on arms |
| **Scribble** | dense back-and-forth fill | a **lump**: five times the mass, hits hard, sinks, anchors against wind and shoves |

One stroke can contain several marks: a line ending in a scribbled fist is an arm with a heavy lump on the end. The detection heuristics live in `physics.md`.

A creature with no loop is a **worm**: its eyes sit on its highest end. It is still alive and still tries.

**What it depicts is a joke, not a rule.** A small classifier on the phone (`tools/guess/`, `src/walk/guessing.ts`) guesses which of 153 things was drawn and says so with total confidence. The guess decides names, shouts, wishes and Field Guide pages. It never changes what a body can do.

## 5. Anatomy read (at birth, and after every graft or sever)

- **Body**: strokes that cross or touch (with generous snapping, since fingers are sloppy) are welded. Each connected group is one creature.
- **Head**: the closed area with a drawn face in it; otherwise the part shaped like a head (a smaller bulge at one end of a bigger body); otherwise the largest closed area. Without one, the highest line end gets the eyes. Eyes and mouths the player drew become its real ones.
- **Tips**: unwelded line ends. A tip in the lower part of the body is a **foot**, otherwise a **hand**. Feet walk and plant; hands reach, grab, throw and punch.
- **Stats** come only from geometry:
  - ink length → mass
  - lumps → extra mass
  - limb length → reach
  - foot count → stability
  - leg length → stride and speed
  - springs → jump and punch
  - loop area → buoyancy
  - bounding box → size
- **Gait** comes from the body plan, so different bodies visibly move differently: a spring leg **hops**; three or more feet **scurry** (quicker steps); one or two feet **walk**; a legless body with a loop **rolls** (tumbles over its corners); a legless line **inches** like a caterpillar.
- **Front**: if the head sits clearly to one side of the body, that side is the front. The creature turns round to face where it goes, and its eyes lean that way. Symmetric bodies and scribble masses have no front.
- **Limbs swing from their root as one piece**, keeping their drawn shape, and stop short of the body beside them. A limb tied to the body at more than its root can only strain its tip toward a target.
- **Square-cube feel**: strength grows slower than mass. Giants are mighty but lumbering, tiny creatures are quick but weak. This is a core trade-off and it must be felt.

## 6. Kinds of hero

Every creature gets exactly one **kind**, the first match in this order. The kind drives its epithet, its voice and level badges.

| Kind | Rule | Epithet |
|---|---|---|
| Giant | taller than 60% of the page height, or wider than 60% of the page width | the Enormous |
| Tiny | largest dimension under 128 px (10% of page height) | the Tiny |
| Springy | has a spring | the Springy |
| Heavy | has a lump | the Heavy |
| Floaty | two or more loops | the Buoyant |
| Worm | no loop and at most one tip (the other end carries the eyes) | the Worm |
| Many-Legged | three or more feet | the Many-Legged |
| Long-Armed | a hand limb longer than the creature's height | the Long-Armed |
| Headless | no loop | the Headless |
| Biped | anything else | the Brave |

**Names** are an ordinary first name (Gerald, Doris, Kevin, Mabel, Nigel, Wendy, Bernard, Phil, Agnes, Clive, Brenda, Otis… about 80 of them), seeded from the stroke data so the same drawing always gets the same name, followed by the epithet. **The nameplate is how the player learns the game read their drawing correctly, so it must be accurate.**

## 7. Severing and grafting

- A link snaps when overstretched far beyond normal acting, or when a hazard cuts it (scissors, fire, explosion, spikes, eraser). Normal acting never tears a creature; tearing is an event, never noise.
- After a snap, any severed piece of 60 px or more that has no eyes **grows eyes and becomes its own creature**, with a tiny "!" and its own nameplate ("Leg the Worm"). On a walk the piece runs after the others shouting "wait for me!". Smaller pieces turn to dead graphite dust and fade out over 1 s. This is a signature comedy beat.
- Grafting (section 3) is the counterpart: the player repairs or upgrades a creature mid-action.

## 8. The creature brain

On a walk (`planWalk` in `src/sim/walk.ts`) the brain is simpler: walk right at a pace that is much the same for every body, stop at anything it cannot pass, be a bridge when it was drawn over a gap, throw bombs it can reach, stamp on small things, and stay near Little Guy. What a body can jump, climb, shatter and survive still comes from its drawing. In a dare (`src/sim/duel.ts`) it stalks, winds up and charges. The rest of this section is the full brain, used by the classic levels.

Every creature loves Little Guy and wants to help. The brain is small, consistent and readable, so outcomes trace back to the drawing. Each tick it picks the highest-priority mode that applies:

1. **Brace**: a pusher (crusher wall, rolling boulder, sumo, tentacle pull, Big Eraser shove) is touching the creature, or within 60 px of Little Guy. Hands push against the pushing surface, feet plant with high friction, and the body holds position. Strain shows on the face.
2. **Intercept**: a threat is inside sense range (twice the creature's size plus 150 px), or is predicted to reach Little Guy within 1.5 s. The creature moves to stand between the threat and Little Guy. Each hand reaches for the nearest threat inside its reach envelope; it grabs grabbable threats (bombs, balls, small enemies) and throws them up and away from Little Guy. Spring arms punch when a threat is in arm's reach. Bodies block everything else.
3. **Carry** (HOME and SCORE goals): fetch Little Guy or the cargo. A free hand grabs; with no free hand, Little Guy climbs onto the creature's highest point and rides. Then walk to the goal. Spring legs jump when a ledge, gap or obstacle is within one body length ahead, or the goal is above. A creature with a hand (not a worm, not a tiny one) that has Little Guy aboard and reaches a wall, pit or spike floor right ahead of its front foot **tosses** him over it: a ballistic launch aimed to land on the far side, as far as its arm can throw. He passes through the tosser and whatever it falls into for 8 s, and no hand takes him back. A giant takes him up on its head (he scrambles up while it waits) and tosses him from there. A creature waits while he scrambles aboard. On arrival, set Little Guy down, or release the cargo over the goal (a dunk).
4. **Guard / Idle**: stay beside Little Guy on the side threats come from. Look around, sometimes wave at the player.

**Intent lines**: when a creature commits to a target, a faint non-photo-blue dotted line runs from its eyes to the target for 0.4 s. It is how players learn the brain without reading anything. It can be toggled in settings and is on by default.

In **Sumo**, the brain is the same, except the opponent is the threat, the edge of the ring is a pit, and grabbing an opponent's ink is allowed. That is how wrestling happens.

## 9. Faces do the acting

Eyes turn a line into a character, so they get the most care of any visual in the game.

- **Mouths**: every creature has one. It smiles, shouts, chews, sings and goes flat with effort.
- **Moods**: 17 of them (`src/render/face.ts`), chosen by what is happening to it and by its **temper**, which comes from how it was drawn: in a hurry, jumpy; slowly, proud; huge, sleepy.
- **Construction**: two wobbly drawn ovals with crisp white fill and black pupils, sized to the head (6–22 px).
- **Pupils lead the body**: they look at the next target about 250 ms before the body moves, widen when they notice it, and hands wind up away from it first. Saccades. A blink every 2–5 s, and a double blink at birth.
- **Brows** show the mode: worried in Guard, determined in Intercept, angry when hit, straining in Brace.
- **Strain**: sweat drops and a red tint when a limb is near its strength limit.
- **Dizzy**: spiral pupils when flipped for more than 1 s.
- **Happy**: closed-arc eyes when Little Guy is safe.
- **Surprise**: wide eyes and a "!" when severed or newly born from a severed piece.
- **Squash and stretch on the eye shapes** at impacts.

## 10. Little Guy

- A felt-tip stick man with a big round head and a yellow scarf. In the simulation he is a 40 px ragdoll; on a walk he is painted half as big again (`src/walk/guy.ts`) so that his face reads on a phone.
- He wants to go home. Home is very far away. **Every 1000 m he finds his house with a board across the door: "we moved! 1000 m that way".**
- He climbs onto whoever is going his way, sits down when it is calm, holds on when it is not, and shouts about everything (`src/walk/says.ts`: short, plain, never mean).
- He can't fight. He can be grabbed, thrown, ridden off with and dropped.
- **Death** is a comic poof, never gory: a scribble cloud, ✗ eyes and a tiny "aaa". On a walk: rubbed out by the Eraser, a fall, a bomb, a boulder, a stamp, scissors, deep water.

## 11. How a walk ends

- Hit-stop, then a gag of its own for every cause (`src/walk/exit.ts`), then the card: a taped photo that plays the last seconds on a loop, the distance, what did it, **how near the next thing was** ("6 m from The Seaside"), the cast, crayon ends, strangers who came along.
- **Show** makes a comic strip of the walk: the drawing, the best disaster, the ending (`src/walk/album.ts`, `SHOTS`). It and the film can be sent.
- **Who comes home**: those with a body worth keeping, the wished-for first, three at most by themselves. Tapping others adds or drops them.
- **Second wind**: once per walk, for an advert the player asks for or free with the Art Box (§17). He gets up again where he fell.
- **Again** is instant.
- **Clips**: every walk, dare and song is filmed while it is played. The drawing of the first line (sped up), the birth, any big surprise and the last seconds are cut into an upright video with sound and a name card, ready on the card (`src/walk/clip.ts`, `CLIP`). Nothing is uploaded; sharing is the phone's own share sheet.

## 12. What there is to do

### The Long Walk (the game)

One endless page. The simulation lays the ground ahead (`src/sim/walk.ts`) from a seed; a stretch of rest follows every problem.

- **Problems**, each asking for a different drawing: a hole, a cliff, a drop, spikes, a pond, bombs, a boulder, scissors, wind, smudgers, a rubber stamp. Later ones are unlocked by distance (`BEATS`).
- **Cages** hold a stranger's doodle. Freed, it comes along, and moves in at Home. The strangers are real drawings (CREDITS.md).
- **A whole somebody is somebody**: a second drawing that could stand by itself is born as itself even if it touches another; a leg or an arm is still a graft. Small ones ride on big ones, slow ones are helped to keep up.
- **Losing a ride is not losing**: he drops off it gently and the Eraser gives him two seconds, now and then (`mercy`).
- **Drawing in time pays**: a problem solved without stopping gives a cheer, crayon and speed, more for several in a row. A jump taken at the last moment costs a bite.
- **It knows what you drew**: when the guess is good, the drawing plays a small trick once (`src/walk/knows.ts`, about a hundred): a present or a joke, never strength. The Field Guide counts those seen.
- **Big surprises** (`src/sim/big.ts`, `BIG_LIFE`): from the second walk on, about one a walk, in turn: a cat's paw bats the Eraser away, the moon comes down and everything floats, a sneeze throws everybody ahead, a stampede runs past and back, it rains ink.
- **Somebody to poke** (`src/walk/bits.ts`, `BITS`): every few seconds a small resident of the roadside. The mole marks your drawing out of ten; the bell says not to. The first poke of each is worth a drop of crayon.
- **Crayons on balloons** hang where only somebody tall can reach.
- **The Eraser** wakes up after a few metres and rubs out the page behind. It is slow, it never stops, and it never falls far behind.
- **Seven painted places**, 100 m each, starting somewhere different each time.
- **Fair**: `tools/walkbot.ts` plays walks with hundreds of strangers' doodles; every kind of body must get somewhere (`tools/walkkinds.ts`).

### Dares

Two doodles on a scrap of paper until one falls off (`src/sim/duel.ts`, `DUEL`).

- A dare is a link that holds the whole drawing. It is never sent to us: it travels in the part of the address browsers keep to themselves. Whoever opens it draws a challenger and watches.
- Heavier wins a little more often, never always. Knocks get harder with time and the ends of the paper crumble, so every fight is over in about ten seconds.
- **QUICK!** Once, two seconds in, time stops and the player has a moment to scribble something for their fighter: a stick is a sword (longer reach, harder knocks), a ring is a hat (soaks up knocks), a knot is a rock (thrown). Any of them wins about seven dares in ten against bare hands' five and a half (`npx tsx tools/duelbot.ts 60 all`).
- Win, and the loser's drawing moves in with you. "Dare them back" is the biggest button; after losing to a stranger it is "send revenge".
- Anything can be written into a link, so reading one trusts nothing (`readDare`).

### The band

Everyone at Home plays (`src/walk/bandsound.ts`): springs go boing, heavies are tubas, loops hoot, many legs drum, worms are kazoos. More friends, bigger song. Each holds something from the kitchen (`instruments.ts`).

- **Tap somebody** and the lights go down: eight bars are theirs.
- A song ends after about a minute: a chord, a silence, one wrong note, an apology, a bow. Then the next one.
- **Film** cuts the last nine seconds into a clip.

## 13. Crayons and other things to collect

- **Crayons** (`src/render/crayons.ts`) are the only reward that is a thing: 20 of them, some patterned. They change how a doodle looks and nothing else.
- **Crayon ends** are picked up on walks. Enough of them make a new crayon (`META.stubs`).
- **The Field Guide** has a page for each of the 153 things the game can recognise, filled with *your* drawing of it. Filling pages earns patterned crayons (`META.guideCrayons`).
- **Wishes**: Little Guy asks for something ("draw me a snail"). The next drawing that might be one makes his day.
- **His house** grows with all the metres ever walked (`META.house`).

## 14. Teaching

There is no tutorial. The first walk is laid out by hand: flat ground, one hole, a cage, one bomb. The first time something new appears, one short line in blue says what to do about it, and it is never said again. At most one thing on screen has words on it.

## 15. Home, settings and accessibility

- **Home** is the title screen: his house, and the doodles who live with him, napping, squabbling and waving. It follows the clock: day, dusk, night.
- **Everybody has a place**: the small ones in front, the tall ones on the hill behind, one on the roof, one pegged to the washing line. Pick somebody up and put them where you like; let go over the line and they are pegged to it.
- **One conversation at a time** (`CHATS`). The camera leans in on it unless a finger is on the page.
- **Tap a doodle**: its name (yours to change), what it is, how far it has walked. Take it for a walk, dare somebody with it, patch it up, or let it go.
- **Plasters** stay where it was hurt.
- **The letterbox** has one letter a day from somebody at Home, with a small present and the day's wish. There is no streak to lose.
- **Settings**: sound, music, buzz, calm. **Calm** turns off line boil, screen shake and big transitions, and is on by itself when the phone asks for reduced motion.
- Good and bad news differ by shape and word as well as colour.

## 16. Save data

One versioned record in localStorage under `drew2` (`src/walk/store.ts`), with try/catch on every read and write; the game runs with storage empty or blocked. It holds the doodles (their ink packed as text), the Field Guide, crayons, records, settings and what was bought. Nothing leaves the phone unless the player sends it. On Android the phone's own backup carries it to a new phone.

## 17. Money

Nothing is sold that helps you win, and nothing interrupts.

| What | How |
|---|---|
| **Adverts you ask for** | a second wind once per walk, or a rare crayon on loan for a day. Never in the first four walks. The button exists only when an advert is ready |
| **The Art Box** (about $4, once) | every crayon there is, and second winds without adverts |
| **Crayon packs** (about $1 each) | Sweet Shop, Wild |

- **Everybody is treated as a child**: no tracking, no personal adverts, nothing above a "G" rating, no advertising id. That costs some advert income and buys a game that never asks anyone's age and can be given to anyone.
- Prices come from Google Play. On the web there is no shop at all.
- The code: `src/walk/shop.ts` decides, `src/walk/phone.ts` talks to Google. Releasing: `docs/release.md`.

## 18. Deliberately absent

- steering a creature after its birth
- static or dead ink: a line across a hole has eyes
- a currency, energy, loot, streaks that punish, banners, adverts nobody asked for
- a subscription, until something new arrives every week
- a public gallery: people will draw rude things, and private links need no moderation
- accounts and a server
