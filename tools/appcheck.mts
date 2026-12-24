// npx tsx tools/appcheck.mts: the phone side of the Android app (src/walk/phone.ts) without a phone.
// The page runs with Capacitor's real bridge script; behind it a stand-in answers the way Android
// would. Only methods that exist in the plugins' own Android code are offered, so a wrong name fails.
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
const NM = 'node_modules/';
const headers = ['@capacitor/app', '@capacitor/filesystem', '@capacitor/haptics', '@capacitor/share', '@capacitor-community/admob', '@capgo/native-purchases'].map((p) => {
  const src = files(`${NM}${p}/android/src/main`).filter((f) => /\.(java|kt)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
  const name = /@CapacitorPlugin\([^)]*?name\s*=\s*"(\w+)"/s.exec(src)?.[1] ?? /@CapacitorPlugin[\s\S]*?class (\w+)/.exec(src)?.[1];
  if (!name) throw new Error(`no plugin name in ${p}`);
  const methods = [...src.matchAll(/@PluginMethod(?:\(([^)]*)\))?\s+(?:@\w+(?:\([^)]*\))?\s+)*(?:public |open |override |final )*(?:void|fun) (\w+)/g)].map((m) => (/RETURN_NONE/.test(m[1] ?? '') ? { name: m[2] } : { name: m[2], rtype: 'promise' }));
  return { name, methods: [...methods, { name: 'addListener' }, { name: 'removeListener' }, { name: 'removeAllListeners', rtype: 'promise' }] };
});

const bridge = readFileSync(`${NM}@capacitor/android/capacitor/src/main/assets/native-bridge.js`, 'utf8');
/** What Android would say back. */
const phone = `(() => {
  const log = (window.__calls = []);
  const ears = {};
  window.__owned = [];
  window.__reward = true;
  window.__files = {};
  const say = (d, data, error) => setTimeout(() => window.Capacitor.fromNative({ callbackId: d.callbackId, pluginId: d.pluginId, methodName: d.methodName, success: !error, data, error, save: false }), 4);
  window.__emit = (ev, data) => (ears[ev] ?? []).forEach((d) => window.Capacitor.fromNative({ callbackId: d.callbackId, pluginId: d.pluginId, methodName: 'addListener', success: true, data, save: true }));
  const NAMES = { artbox: '$3.99', sweets: '$0.99', wild: '$0.99' };
  const sold = (id) => ({ productIdentifier: id, purchaseState: '1', transactionId: 't', isAcknowledged: true });
  const DO = {
    'AdMob.prepareRewardVideoAd': (o) => ({ adUnitId: o.adId }),
    'AdMob.showRewardVideoAd': () => { setTimeout(() => { if (window.__reward) __emit('onRewardedVideoAdReward', { type: 'x', amount: 1 }); setTimeout(() => __emit('onRewardedVideoAdDismissed', {}), 20); }, 20); return { type: 'x', amount: 1 }; },
    'NativePurchases.getProducts': (o) => ({ products: o.productIdentifiers.map((id) => ({ identifier: id, priceString: NAMES[id] })) }),
    'NativePurchases.getPurchases': () => ({ purchases: window.__owned.map(sold) }),
    'NativePurchases.purchaseProduct': (o) => { if (window.__refuse) throw 'Purchase cancelled'; window.__owned.push(o.productIdentifier); return sold(o.productIdentifier); },
    'Filesystem.writeFile': (o) => { window.__files[o.path] = o.data; return { uri: 'file:///cache/' + o.path }; },
    'Filesystem.appendFile': (o) => { window.__files[o.path] += o.data; return {}; },
    'Filesystem.getUri': (o) => ({ uri: 'file:///cache/' + o.path }),
    'Share.share': (o) => { if (window.__refuse) throw 'Share canceled'; return { activityType: 'chat' }; },
  };
  window.androidBridge = { postMessage(raw) {
    const d = JSON.parse(raw);
    if (d.type !== 'message' && !d.pluginId) return;
    log.push({ m: d.pluginId + '.' + d.methodName, o: d.options });
    if (d.methodName === 'addListener') return void (ears[d.options.eventName] ??= []).push(d);
    if (d.methodName === 'removeListener') { for (const k in ears) ears[k] = ears[k].filter((e) => e.callbackId !== d.options.callbackId); return; }
    try { say(d, (DO[d.pluginId + '.' + d.methodName] ?? (() => ({})))(d.options)); } catch (e) { say(d, null, { message: String(e) }); }
  } };
})();`;

const server = await createServer({ server: { port: 5194, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
const p = await ctx.newPage();
let bad = 0;
const check = (what: string, ok: boolean, more: unknown = '') => {
  if (!ok) bad++;
  console.log(`  ${ok ? '✓' : '✗'} ${what}${ok ? '' : '   ' + JSON.stringify(more)}`);
};
p.on('pageerror', (e) => check('page error: ' + e.message, false));
const js = <T,>(s: string) => p.evaluate(s) as Promise<T>;
const calls = (m: string) => js<{ m: string; o: Record<string, unknown> }[]>(`__calls.filter((c) => c.m === ${JSON.stringify(m)})`);

await p.addInitScript({ content: phone + `\n;window.Capacitor = window.Capacitor || {};\n${bridge}\n;window.Capacitor.PluginHeaders = ${JSON.stringify(headers)};` });
await p.addInitScript(`if (!localStorage.drew2) localStorage.setItem('drew2', JSON.stringify({ v: 1, walks: 9, metres: 900, best: 100, friends: [] }))`);
await p.goto('http://127.0.0.1:5194/?home');
await p.waitForFunction('window.drew && window.__calls.some((c) => c.m === "AdMob.prepareRewardVideoAd")', null, { timeout: 8000 }).catch(() => {});
await p.waitForTimeout(300);

const init = (await calls('AdMob.initialize'))[0]?.o;
check('adverts: everybody is treated as a child', init?.tagForChildDirectedTreatment === true && init?.tagForUnderAgeOfConsent === true && init?.maxAdContentRating === 'General', init);
const prep = (await calls('AdMob.prepareRewardVideoAd'))[0]?.o;
check('adverts: one kept ready, not personal', prep?.npa === true, prep);
await js(`import('/src/walk/shop.ts').then((m) => (window.shop = m.shop)).then(() => 1)`);
await js(`import('/src/walk/native.ts').then((m) => (window.nat = m)).then(() => 1)`);
await js(`import('/src/walk/store.ts').then((m) => (window.st = m)).then(() => 1)`);
check('shop: three offers with Google\'s prices', (await js<string>(`shop.offers().map((o) => o.id + o.price).join()`)) === 'artbox$3.99,sweets$0.99,wild$0.99', await js(`shop.offers()`));
check('advert watched to the end: second wind', (await js(`shop.wind()`)) === true);
await p.waitForTimeout(60);
check('advert: the next one is fetched', (await calls('AdMob.prepareRewardVideoAd')).length === 2 && (await js(`shop.till.advertReady()`)) === true);
check('advert closed early: nothing', (await js(`(window.__reward = false, shop.wind())`)) === false);
const before = await js<number>(`st.save().box.length`);
check('buying: cancelled costs nothing', (await js(`(window.__refuse = true, shop.buy('sweets'))`)) === false && (await js(`st.save().box.length`)) === before);
check('buying Sweet Shop: three crayons', (await js(`(window.__refuse = false, shop.buy('sweets'))`)) === true && (await js(`st.save().box.length`)) === before + 3);
await js(`(window.__owned.push('artbox'), window.__emit('resume', {}), 1)`);
await p.waitForTimeout(150);
check('bought elsewhere: arrives when the app is opened', (await js(`shop.owns('wild') && shop.offers().length === 0`)) === true, await js(`st.save().owned`));
check('Art Box: second wind without an advert', (await js(`(window.__reward = false, shop.wind())`)) === true);

const size = 2_000_003;
const sent = await js<string>(`nat.share({ text: 'look', file: new File([Uint8Array.from({ length: ${size} }, (_, i) => (i * 7) & 255)], 'Drew.mp4', { type: 'video/mp4' }) })`);
const got = await js<{ n: number; ok: boolean; o: { files: string[] } }>(`(() => { const [k] = Object.keys(__files), s = atob(__files[k]); let ok = true; for (let i = 0; i < s.length; i += 997) if (s.charCodeAt(i) !== ((i * 7) & 255)) ok = false; return { n: s.length, ok, o: __calls.filter((c) => c.m === 'Share.share').pop().o }; })()`);
check('sharing a clip: every byte arrives', sent === 'shared' && got.n === size && got.ok && got.o.files[0].endsWith('/clips/Drew.mp4'), { sent, ...got });
check('sharing: backing out is not an error', (await js(`(window.__refuse = true, nat.share({ text: 'a', url: 'b' }))`)) === 'no');
await js(`nat.buzz('born')`);
await p.waitForTimeout(150);
check('buzz', (await calls('Haptics.impact')).length === 2);

const back = () => js(`(__emit('backButton', { canGoBack: false }), 1)`);
await back();
await p.waitForTimeout(80);
check('back at Home: leaves the app', (await calls('App.minimizeApp')).length === 1, await js('drew.mode'));
await js(`(drew.setOff(null, 0), 1)`);
await p.waitForTimeout(500);
await js(`(drew.game.idle = false, 1)`);
await back();
await p.waitForTimeout(80);
check('back on a walk: pause', (await js(`drew.game.paused`)) === true);
await back();
await p.waitForTimeout(80);
check('back again: carry on', (await js(`drew.game.paused`)) === false && (await js('drew.mode')) === 'walk');
const dare = await js<string>(`(async () => { const { strangers } = await import('/src/walk/strangers.ts'); const { dareText } = await import('/src/walk/dares.ts'); return dareText({ ...strangers()[3], id: 'x' }); })()`);
await js(`(__emit('appUrlOpen', { url: 'https://drew-game.vercel.app/#d=${dare}' }), 1)`);
await p.waitForTimeout(1200);
check('a dare tapped in a chat opens the ring', (await js('drew.mode')) === 'duel', await js('drew.mode'));
await back();
await p.waitForTimeout(900);
check('back from a dare: Home', (await js('drew.mode')) === 'home', await js('drew.mode'));

console.log(bad ? `\n${bad} WRONG` : '\nALL GOOD');
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
