# Drew: releasing on Google Play

What is finished is in the repository. What is left needs an account only the owner can open. Steps are in order.

## 1. Accounts (owner)

| Account | Cost | For |
|---|---|---|
| Google Play Console | one-time fee | publishing at all |
| Google payments profile (inside the Console) | free | being paid for the Art Box and packs |
| AdMob | free | the adverts players ask for |

A **personal** Play account opened after 13 November 2023 must run a closed test with at least 12 testers, opted in for 14 days in a row, before it may publish. Recruit about 20. Check the current rule in the Console before planning a date.

## 2. The upload key

```bash
keytool -genkeypair -v -keystore ~/drew-upload.jks -alias drew -keyalg RSA -keysize 2048 -validity 10000
```

Then `android/key.properties` (ignored by git; never commit it or the `.jks`):

```
storeFile=/Users/you/drew-upload.jks
storePassword=...
keyAlias=drew
keyPassword=...
```

Back up the key file and its password. Turn on Play App Signing so that Google holds the key that matters.

## 3. Real numbers instead of test ones

| Where | What |
|---|---|
| `src/walk/accounts.ts` | the AdMob rewarded ad unit id, and `test: false` |
| `android/app/src/main/res/values/strings.xml` | `admob_app_id` |
| Play Console → one-time products | `artbox` (about $4), `sweets` and `wild` (about $1 each), all non-consumable |

Until then the app shows Google's test adverts, and the shop stays hidden because Google returns no prices.

In AdMob, mark the app as directed to children. The code asks for child-directed, non-personal, "G" rated adverts for everybody (`design.md` §17); the account setting should agree.

## 4. Links that open the app

Dares are links to `https://drew-game.vercel.app/`. That site must serve the new game first (dares are answered in the browser by people without the app). For links to open the app directly, publish `/.well-known/assetlinks.json` there with the SHA-256 of the **Play App Signing** key (Console → App integrity):

```json
[{ "relation": ["delegate_permission/common.handle_all_urls"],
   "target": { "namespace": "android_app", "package_name": "com.drewgame.app", "sha256_cert_fingerprints": ["AA:BB:..."] } }]
```

## 5. Build

```bash
npm run verify
npm run android:release     # android/app/build/outputs/bundle/release/app-release.aab
```

Raise `versionCode` in `android/app/build.gradle` for every upload. `npm run android` makes a test app (`app-debug.apk`) that can be installed on any phone.

## 6. The store page

Pictures come from the game: `npm run store` writes `store/icon.png`, `store/feature.png` and `store/shot-*.png`.

**Name** (30 characters at most): Drew: Doodles Come Alive

**Short description** (80 at most): Draw anything. It wakes up, gets a name, and tries its best.

**Full description:**

> Your terrible drawing just opened its eyes.
>
> Draw a cat, a dragon, a potato with legs. The ink dries, colour floods in, and it's alive. It has a name. It has opinions. It will carry a very small man home, or fall in a hole trying.
>
> DRAW ANYTHING
> What you draw is what it can do. Long legs step over things. Springs bounce. Heavy scribbles smash boulders. Something with nine legs does something with nine legs.
>
> IT GUESSES WHAT YOU DREW
> "Percy. A horse. 81% sure." It is never less than sure. It is quite often wrong.
>
> KEEP THEM
> The ones who survive move in with you. They nap, they squabble, they play in a band. The plasters stay on.
>
> DARE A FRIEND
> Send a doodle as a link. Your friend draws something to push it off the page, right in the browser. Loser's doodle changes houses.
>
> Fill the Field Guide. Find new crayons. Mind the eraser.
>
> No forced adverts. No account. No internet needed. Your drawings stay on your phone.

## 7. Forms in the Console

- **Target age**: every group. This puts the game under the Families policy, which it is built for.
- **Content rating**: cartoon mishaps, no blood, no chat, no public user content. Dares are private links between people who already know each other; say so if asked about sharing.
- **Ads**: yes. **In-app purchases**: yes.
- **Data safety**: the game itself collects nothing and has no server. Google's advert and billing libraries do handle some data; copy the answers from their own current disclosure pages rather than from here.
- **Privacy policy**: required. `public/privacy.html`, served by the site.

## 8. Before the first release

- Play it on at least one cheap, real Android phone.
- Read the current ElevenLabs terms for sound effects and music in a paid game (CREDITS.md has the list of what was made there).
- Start with a small country and look at how many come back after a day and a week. The aim is 35% and 10%.
