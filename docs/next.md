# Drew: the next version (proposal, 2026-12-24)

Nothing here is built yet. Picture: [next.png](next.png). The last three screens are a mock-up, drawn from real strangers' doodles; the first is the game today.

## The bet

**Today a drawing is a tool you use for six seconds and throw away. Make it someone you keep.**

Drew becomes the game where your own terrible drawings come alive, get names, get hurt, get patched up, and stay. Levels support that instead of being the product.

Why now: Drawquarium (keep fish you drew yourself) got 128,000+ likes on one post and 70,000 wishlists in a week, then launched on Steam in November 2026 at 98% positive. Its fish swim. Ours fight, fall apart and sing, and ours is on a phone.

## What I measured (2026-12-24)

Real doodles from Google's Quick, Draw! collection, run through the current engine and levels, plus recorded play on a phone-sized screen.

| Finding | Number |
|---|---|
| Real face drawings that become one creature | 10% (average 2.9 creatures per face) |
| Real cats / dogs / houses that become one creature | 53% / 72% / 85% |
| Eyes on an animal with a body and a head | land on the body: the head is "the largest loop" |
| First launch before the player may draw | about 36 s of tutorial, then one more button |
| Average level, share of real doodles that win | 46% |
| Levels 1-2 and 1-3 | 29% and 25%, harder than every level tested in Chapter 5 |
| Hardest | 3-1 Gust 4%, 4-5 Kraken 14% |
| Size of a whole creature as a link | about 160 characters (longest seen: 367) |

The win test is rough: 28 doodles per level, one spot, no thinking player. Read it as a ranking. Not checked: sound by ear, and speed on a real phone.

Other things the recordings show:
- The action uses the bottom quarter of the screen. Little Guy is about 20 px tall. A wooden desk fills the top and bottom of modern phones.
- Everything is beige, black and sticky-note yellow, so a clip of it doesn't stop a thumb.
- Creatures have no mouths, and the brows look cross most of the time.
- Every level has a three-line tip to read, and a win takes several seconds to get past.
- 26 levels is one evening of play. After that only the Daily is new.

## 1. Being born (first, because everything rests on it)

- **Read drawings like a person.**
  - Eyes and mouths you drew become its real eyes and mouth: they blink and talk.
  - Marks inside a body belong to that body.
  - The head is the part that looks like a head, not the biggest loop.
  - Target: at least 90% of real faces and animals come out as one creature with its face in the right place.
- **Colour floods in.** The ink dries, watercolour bursts into the closed shapes, the eyes pop open, it makes its first noise.
- **It guesses what you drew, with total confidence.** "Gerald, a horse. 94% sure." A small model on the phone, trained on Quick, Draw!, with no server.
  - Being right is magic. Being wrong is the best joke in the game.
  - It gives instincts: cats purr and chase, birds flap uselessly, a house's door is its mouth.
  - It never changes the physics. The body still decides what it can do.
- **How you drew it is who it is.** Scribbled in a hurry: jumpy. Drawn slowly: proud. Huge: sleepy.
- **Faces and voices.** Real mouths, about 12 readable moods, and a mumbling voice of its own.
- **First launch.** A blank page, Little Guy alone, a pencil. No menu, no tutorial. First birth within 10 seconds.
- **The camera.** Full screen on every phone, zoomed in so faces read, and following the action.

## 2. The Long Walk (the new main mode)

Little Guy has to get home, and home is very far away. One endless page scrolls by.

- You draw one creature. It carries, drags or throws him along by itself.
- Trouble arrives: bombs, ninjas, gaps, floods, scissors, boulders. Time slows whenever your pencil touches the page.
- **When it loses a leg, you draw a new one,** in whatever crayon you have, stuck on with tape. The old leg grows eyes and runs after you shouting "wait!".
- By 400 metres your cat is mostly spare parts.
- Runs last one to three minutes, end in disaster, and restart in under a second.
- Everyone gets the same walk each day, so distances compare.

It reuses what already works (hazards, snapping, growing limbs, slow time) and never runs out. Stretches are generated, then played by thousands of real doodles before they ship.

The 26 levels stay as short postcards along the way, reordered by measured difficulty, with the unfair ones rebuilt or cut.

## 3. Home (why you open it tomorrow)

- **The title screen is your page.** Everyone you've drawn lives there: napping, squabbling, riding each other, waving at you. Scars and taped-on legs stay.
- **The band.** Each body is an instrument: springs go boing, heavies are tubas, loops hoot, many legs drum, worms are kazoos. Tap play and your worst drawings sing together. More friends, bigger song.
- **The Field Guide.** A page for each thing you can draw, starting around 100. Each is filled with *your* drawing of it and what it does.
- **While you were away.** One small event a day ("Brenda ate the moon"), and one daily prompt.

## 4. Spreading

- **Dares.** Send a link. Your friend sees your creature waiting in the Sumo ring, draws a challenger with a finger in the browser, and the fight plays. No install, account or server. "Send one back" is the only button. If they install, their creature should come with them (Google Play can pass a short text through an install; length to be tested).
- **Clips.** Each run cuts itself into a vertical video of about 8 seconds: pen, birth, disaster, name card. One tap to share.
- **No public gallery.** People will draw rude things. Private links avoid running a moderation desk.

## 5. Money

| What | When |
|---|---|
| **Ads you ask for**: second wind once per walk, borrow a rare crayon for a day | from launch, never in the first session |
| **The Art Box**, one payment around $4: all crayons and papers, second winds without ads | from launch |
| Single crayon packs, around $1 | from launch |
| Subscription | only once new content arrives weekly, or it earns refunds and one-star reviews |
| Forced ads and banners | not at launch; test later only if the numbers need it |

Being realistic: the median mobile game keeps about 22% of players after a day and under 4% after a week. Ads-only casual games earn very roughly $0.01–0.05 per daily player (a weak source). So retention decides whether this makes money. Aim: 35% and 10%.

## 6. Technology

- **Keep** the TypeScript simulation. Its repeatability is what makes links, replays and robot testing possible.
- **New** drawing layer on the graphics chip, for watercolour, light and particles. Same art style.
- **Android** through Capacitor, with native ads, billing, vibration, sharing and video export. iPhone later from the same code.
- **Prove early:** sim plus new visuals at 60 fps on a cheap Android phone.

## 7. Cut

The 36-second tutorial, the wooden desk, permanent tip strips, three badge circles per level, the forced replay after every win, and the Daily's separate arenas and rules (the Daily becomes a walk).

## 8. Rules in CLAUDE.md and design.md this changes

- "It never guesses what a drawing depicts": it now guesses, for jokes and instincts only.
- "Graphite means alive": creatures now carry colour. Red stays danger, yellow stays goals.
- "No ads or currencies": ads you ask for, and a shop with no currency.

## 9. Order, and the test each step has to pass

| Step | Test with real people |
|---|---|
| 1. Being born | Five friends, no instructions: a laugh or an "aww" within 10 seconds |
| 2. The Long Walk | They start a third run without being asked |
| 3. Home and the band | They draw someone just to add to the band |
| 4. Dares and clips | A friend who gets a link sends one back |
| 5. Android, shop, store page | Google's closed test, then a small-country launch to read retention |

A step that fails its test gets redesigned before the next one starts.

## 10. Needed from Mehmet

- A Google Play developer account (one-time fee) and, later, an AdMob account.
- Google's rule for personal accounts created after 13 November 2023: at least 12 testers opted in for 14 days in a row before launch. Friends who liked it are the list; recruit about 20, since some will drop out.
- The age decision. The game will attract children, so the plan is "everyone", with an age question and child-safe ads for young players.

## Sources

- [Creative Bloq on Drawquarium](https://www.creativebloq.com/news/an-anti-ai-indie-game-about-keeping-hand-drawn-fish-has-become-a-surprise-viral-hit), [Drawquarium on Steam](https://store.steampowered.com/app/4045480/Drawquarium/)
- [Crossy Road: sharing and retention](https://www.pocketgamer.biz/crossy-road-sharing-retention/)
- [Google Play testing rule](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335?hl=en), [Install Referrer](https://developer.android.com/google/play/installreferrer)
- [Retention benchmarks, GameAnalytics 2026](https://gamedevreports.substack.com/p/gameanalytics-mobile-and-pc-game), [ad revenue estimates](https://gamegrowthadvisor.com/blog/2026-03-17-mobile-game-kpis-benchmarks-2026/)
- [Quick, Draw! dataset, CC BY 4.0](https://github.com/googlecreativelab/quickdraw-dataset)
