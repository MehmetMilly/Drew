# Drew classic: the first version

The 26 levels, Sumo, the Daily and the toy page. **None of this ships.** It stays in the repository, reachable in development at `classic.html`, because `npm run verify` plays its levels to prove that the simulation still behaves. The game people play is in `design.md`; rules shared by both (the marks, anatomy, kinds, tearing, the brain) live there too. Its levels are in `levels.md`.

## 1. North star: the player's first ten minutes

A blank cream page. A pencil sketches the word **Drew**; the D gets two eyes, blinks, and hops off the logo. Tap anywhere.

**1-1 "Hello, Friend."** Little Guy sits alone on an empty page with a tiny yellow scarf, kicking his feet. One handwritten line: *Draw him a friend.* The player scribbles a lopsided dog-ish thing. Lifting the pencil, the ink glistens for a second, dries, and two eyes pop open. A sticky label slaps on: **"Kevin the Many-Legged."** Kevin blinks at the player, looks around, spots Little Guy, scuttles over and hugs him. A heart doodle pops. Green stamp. Ten seconds in, the player has learned the whole premise without reading a rule.

**1-2 "Boulder."** A boulder starts rolling down a gentle slope at Little Guy, who is backed against a wall. The player touches the screen and the world sinks into slow motion; the paper darkens at the edges and the music drops to a muffled hum under the pencil scratch. They draw a quick stick man. It wakes, sees the boulder, eyebrows go determined, it plants its feet and braces. It holds, or gets pancaked into a comic smear. Either way the player laughs and redraws within a second, with their last drawing shown as a faint blue ghost to trace or ignore.

**1-4 "Bombs in the Bowl."** The player draws a roof over Little Guy, the obvious answer. The roof wakes up. It is a headless arch with two feet, and it bravely stands over him. The bombs bounce off, roll down into the dip next to him, and explode. The player draws a creature with arms instead. It reaches up, catches a bomb, winds up, and lobs it off the page. That is the moment the player understands the game: **the drawing is a body, and the level is asking for a verb.**

By minute ten they have three heroes in their Hall of Heroes, have watched a straight line buckle like a drinking straw, and have started drawing deliberately weird bodies just to see what they do. That last part is the success condition for the whole design.

## 2. Core loop

**Read → Draw → Birth → Action → Result → Retry or Next.**

- **Read**, 1.0 s: the level title is handwritten across the page while the world holds its first frame. Threats are visible and telegraphed.
- **Draw**: the world runs at the level's draw speed (section 3) while ink is wet.
- **Birth**: ink dries, eyes open, nameplate, time returns to 1×. Under 0.5 s, and it never blocks the action.
- **Action**, 3–12 s: creatures act on their own. The player may draw more at any moment.
- **Result**: win → highlight replay and stamp. Fail → a 0.6 s comic beat, then the retry prompt.
- **Retry** is one tap and instant: no transition, no confirmation. Watching the full replay is an optional button.

Target pace: a level takes 3–6 attempts and under two minutes for an average player. Attempts are short so failure is cheap and funny.

## 11. Results and replay

- **Win**: hit-stop, then the green rubber stamp slams onto the page. Then a ≤4 s **highlight**: the money moment again at 0.3× with a gentle zoom. Then the end card with the nameplate, an epitaph and the badges earned. Buttons: Next, Retry, Watch, Save clip.
- **Fail**: the comic beat (poof, the creature's face falls), 0.6 s, then a small prompt. Tapping anywhere retries. A small Watch button sits beside it.
- **The full replay (Watch)** has three parts:
  1. A drawing timelapse at 1.5× pen speed, with a pencil sprite following the tip, over the frozen first frame.
  2. The action at 1×.
  3. The money moment at 0.3×.
- **Money moment selection**: score recorded events and pick the highest. Events include grabs, throws, severs (the piece growing eyes scores highest), the closest call to Little Guy, big impulses near him, and the winning frame.
- **Epitaphs** come from an event log: "Held the walls for 4.0 s." "Caught 2 bombs. Threw one at a pigeon." "Lost two legs. Kept going." "Grew an arm mid-fight." "Was a leg. Became a hero."
- **Save clip** records the full replay through `canvas.captureStream(30)` and `MediaRecorder` to webm or mp4, with the title card burned into the first frame. Hide the button where it is unsupported.

## 12. Modes

### Story (the spine)

Five chapters of five levels plus the finale (see `levels.md`). Each chapter introduces one new mark or idea and has its own paper. Level goals:

- **HUG**: tutorial only.
- **SAVE n s**: survive the giant red countdown in the sky.
- **HOME**: Little Guy reaches the flag.
- **SCORE n**: n cargo through the goal.

**Badges**: each level has three badge slots. Clearing it with a hero of a kind you haven't cleared it with before fills a slot ("Cleared with: the Springy · the Worm · the Heavy"). This is the mastery axis. It pays for variety and never for efficiency.

### Sumo (unlocks after Chapter 1)

A raised ring on a page torn from a margin. Both creatures are drawn, both wake, and the first one pushed off the ring loses. Rounds last 12 s; at time-out the ring shrinks.

- **Ladder**: 12 pre-drawn opponents, each with a body-plan gimmick that asks for a specific counter (listed in `levels.md`). Beating the ladder unlocks the Champion's pencil.
- **Pass-and-play for two players**: best of five, 8 s to draw, same ink. Who draws first alternates each round and the second drawer sees the first creature. Countering is the point.
- Little Guy cheers from a perch beside the ring in a tiny gyōji hat; he is out of the fight and cannot lose it. The floor is lava: falling in loses. At time-out the ring shrinks until someone falls.

### Daily Doodle (unlocks after Chapter 1)

One challenge per calendar day, the same for everyone, derived from the date: a level from a pool of 12 dedicated daily arenas plus one modifier. Modifiers:

- **One Stroke**
- **No Heads**
- **Worms Only**
- **Giants Only**
- **Tiny Only**
- **Half Ink**
- **Exactly Two Friends**
- **Blind Draw**: ink is invisible until birth
- **Mirror**: strokes mirror across the centre
- **Heavy Ink**: every stroke counts as a lump

A clear stamps that day on a calendar page, and streaks show as a row of stamps. One-tap Save clip. There is no server and no leaderboard; it is local only.

### Sketchbook

- **Hall of Heroes**: every winning creature is saved: normalised strokes, name, kind, level, epitaph, date. Cap 300. The gallery is sketchbook pages with each hero idling with line boil. Tapping one opens a blank page where it lives, waves, and can be poked and dragged. That page must feel precious and cost almost nothing to build.
- **Doodle Pad**: sandbox. Blank paper and Little Guy, a pencil-drawn palette to drop any hazard, toggles for water, wind and gravity, and infinite ink.
- **Pencil Case**: cosmetic pencils unlocked by badges: Graphite (default), Blue Ballpoint, Wax Crayon, Felt Marker, Chalk on blackboard paper, Rainbow. Each changes stroke texture and voice timbre and nothing else.

## 13. Progression

- **Chapters**: the next chapter opens when 4 of the current 5 levels are cleared. The finale needs all of Chapter 5.
- **Badges** fill the Pencil Case at 10, 25, 45, 60 and 75 badges.
- **Sumo and Daily** unlock after Chapter 1. The Doodle Pad unlocks after 1-5.

## 14. Onboarding and hints

- **Words**: one handwritten title per level, plus at most one handwritten hint on the first level of each chapter (for example *zigzags are springy* on 2-1). That is all the text.
- **Teaching**: every new mark is taught by a level where using it almost guarantees a win, and the nameplate echoes it ("the Springy").
- **Adaptive ghost hint**: after three fails on a level, a faint non-photo-blue sketch of a reference solution's body (with no positions given away) fades in for 2 s.

## 17. Deliberately absent

These are absent on purpose, so the energy goes to the things that make Drew itself:

- recognising what a drawing depicts
- static or dead ink
- steering creatures after birth
- scoring for using less ink
- timers on menus
- energy systems, currencies, ads, loot
- text tutorials
