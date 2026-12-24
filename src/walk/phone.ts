// The Android side of the game: buzzes, the share sheet, the back button, links that open the
// app, the shop and the adverts. Loaded only inside the app; the web never downloads it.
import { App as Shell } from '@capacitor/app';
import { AdMob, MaxAdContentRating, RewardAdPluginEvents } from '@capacitor-community/admob';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases';
import { ACCOUNTS } from './accounts';
import { phone, type Buzz } from './native';
import { shop, type Till } from './shop';

const quiet = () => {};

const BUZZ: Record<Buzz, () => Promise<unknown>> = {
  tap: () => Haptics.impact({ style: ImpactStyle.Light }),
  born: () => Haptics.impact({ style: ImpactStyle.Medium }).then(() => new Promise((r) => setTimeout(r, 70))).then(() => Haptics.impact({ style: ImpactStyle.Light })),
  knock: () => Haptics.impact({ style: ImpactStyle.Medium }),
  boom: () => Haptics.impact({ style: ImpactStyle.Heavy }).then(() => new Promise((r) => setTimeout(r, 60))).then(() => Haptics.vibrate({ duration: 90 })),
  win: () => Haptics.notification({ type: NotificationType.Success }),
};

const CHUNK = 3 * 256 * 1024; // a multiple of 3, so the pieces of base64 join up

function base64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}

/** A file other apps may open, in the cache where Android can clear it away. */
async function lay(file: File): Promise<string> {
  const path = `clips/${file.name}`;
  const all = new Uint8Array(await file.arrayBuffer());
  await Filesystem.writeFile({ path, directory: Directory.Cache, data: base64(all.subarray(0, CHUNK)), recursive: true });
  for (let i = CHUNK; i < all.length; i += CHUNK) await Filesystem.appendFile({ path, directory: Directory.Cache, data: base64(all.subarray(i, i + CHUNK)) });
  return (await Filesystem.getUri({ path, directory: Directory.Cache })).uri;
}

async function share(o: { text: string; url?: string; file?: File }) {
  try {
    if (o.file) await Share.share({ text: o.text, files: [await lay(o.file)] });
    else await Share.share({ text: `${o.text} ${o.url ?? ''}`.trim() });
    return 'shared' as const;
  } catch (e) {
    return /cancel/i.test((e as Error).message) ? ('no' as const) : ('failed' as const);
  }
}

// ------------------------------------------------------------------- the till

let ready = false;
let loading = false;
let retry = 20;

/** One advert is kept ready, so the button is only ever there when it works. */
function stock() {
  if (ready || loading) return;
  loading = true;
  AdMob.prepareRewardVideoAd({ adId: ACCOUNTS.rewarded, isTesting: ACCOUNTS.test, npa: true })
    .then(() => ((ready = true), (retry = 20)))
    .catch(() => (setTimeout(stock, retry * 1000), (retry = Math.min(600, retry * 2))))
    .finally(() => (loading = false));
}

const till: Till = {
  async prices() {
    const { products } = await NativePurchases.getProducts({ productIdentifiers: ['artbox', 'sweets', 'wild'], productType: PURCHASE_TYPE.INAPP });
    return Object.fromEntries(products.map((p) => [p.identifier, p.priceString]));
  },
  async buy(id) {
    const t = await NativePurchases.purchaseProduct({ productIdentifier: id, productType: PURCHASE_TYPE.INAPP });
    // "1" is paid; a cash payment that is still on its way arrives later through owned()
    return t.purchaseState === undefined || t.purchaseState === '1';
  },
  async owned() {
    const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
    return purchases.filter((p) => p.purchaseState === '1').map((p) => p.productIdentifier);
  },
  advertReady: () => ready,
  async advert() {
    if (!ready) return false;
    ready = false;
    let earned = false;
    let done: () => void = quiet;
    const closed = new Promise<void>((r) => (done = r));
    const ears = await Promise.all([
      AdMob.addListener(RewardAdPluginEvents.Rewarded, () => void (earned = true)),
      AdMob.addListener(RewardAdPluginEvents.Dismissed, () => done()),
      AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => done()),
    ]);
    // resolves once the reward is earned, which is before the player closes the advert
    AdMob.showRewardVideoAd().catch(() => done());
    await closed;
    for (const e of ears) void e.remove();
    stock();
    return earned;
  },
};

async function openShop() {
  // Everybody is treated as a child here: no tracking, no personal adverts, nothing above "G".
  // That is why the game never has to ask how old anyone is.
  AdMob.initialize({ tagForChildDirectedTreatment: true, tagForUnderAgeOfConsent: true, maxAdContentRating: MaxAdContentRating.General, initializeForTesting: ACCOUNTS.test })
    .then(stock)
    .catch(quiet);
  await shop.open(till);
}

export function start(o: { back(): boolean; link(url: string): void }) {
  phone.buzz = (k) => void BUZZ[k]().catch(quiet);
  phone.share = share;
  void Shell.addListener('backButton', () => {
    if (!o.back()) void Shell.minimizeApp();
  });
  void Shell.addListener('appUrlOpen', (e) => o.link(e.url));
  void Shell.addListener('resume', () => void shop.recheck());
  void openShop();
}
