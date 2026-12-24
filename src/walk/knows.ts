// It knows what you drew. When the guess is good enough, what a drawing is supposed to be plays a
// small trick, once per walk: a present or a joke, never strength (design.md §15). A wrong guess
// plays its trick just as proudly.
import type { Mark } from '../render/creature';

export type GagFx = 'notes' | 'hearts' | 'snow' | 'rain' | 'confetti' | 'stars' | 'crumbs' | 'sparks' | 'milk' | 'swirl' | 'zzz' | 'bubbles' | 'petals' | 'dust' | 'glow';

export interface Gag {
  /** what Little Guy says, and what is answered */
  guy: string;
  back?: string;
  /** put on its head: on everybody's with `all` */
  mark?: Mark;
  all?: boolean;
  fx?: GagFx;
  /** s the effect goes on */
  dur?: number;
  /** crayon it gives (px of line), s of hurry, crayon ends */
  ink?: number;
  boost?: number;
  end?: number;
  /** everybody jumps */
  hop?: boolean;
  guyAct?: 'sleep' | 'flail' | 'happy';
  /** sound: a name the ear knows */
  ring?: 'pluck' | 'unlock' | 'coin' | 'stick' | 'best' | 'nope' | 'page';
}

const eat = (guy: string, back: string): Gag => ({ guy, back, fx: 'crumbs', dur: 0.9, ink: 120, guyAct: 'happy', ring: 'stick' });
const tune = (guy: string, back?: string): Gag => ({ guy, back, fx: 'notes', dur: 6, boost: 4, guyAct: 'happy', ring: 'pluck' });
const drive = (guy: string, back: string): Gag => ({ guy, back, fx: 'dust', dur: 4, boost: 4.5, guyAct: 'happy', ring: 'unlock' });
const swim = (guy: string, back: string): Gag => ({ guy, back, mark: 'bowl', fx: 'bubbles', dur: 6, ring: 'stick' });

const TABLE: Record<string, Gag> = {
  // ---- animals
  cat: { guy: 'here, kitty!', back: 'no.', fx: 'hearts', dur: 2 },
  dog: { guy: 'fetch!', back: 'FOUND IT', end: 1, fx: 'stars', dur: 0.8, ring: 'coin' },
  cow: { guy: 'does it do ink?', back: 'mooo', fx: 'milk', dur: 1.6, ink: 320, ring: 'coin' },
  sheep: { guy: 'one... two... zzz', back: 'baa. hey.', guyAct: 'sleep', fx: 'zzz', dur: 4 },
  rabbit: { guy: 'hop hop!', hop: true, boost: 3, ring: 'pluck' },
  frog: { guy: 'ribbit?', back: 'ribbit!', hop: true, boost: 3, ring: 'pluck' },
  kangaroo: { guy: 'hold on tight!', hop: true, boost: 4, ring: 'pluck' },
  elephant: { guy: 'do NOT sneeze', back: 'ah... ah...', hop: true, ink: 150 },
  lion: { guy: 'nice kitty?', back: 'ROAR', guyAct: 'flail', fx: 'swirl', dur: 0.8 },
  tiger: { guy: 'nice kitty?', back: 'GRRR', guyAct: 'flail', fx: 'swirl', dur: 0.8 },
  bear: { guy: 'big hug?', back: 'big hug.', fx: 'hearts', dur: 3, guyAct: 'happy' },
  'teddy-bear': { guy: 'TEDDY!!', back: 'hug me', fx: 'hearts', dur: 4, guyAct: 'happy' },
  pig: { guy: 'mud!', back: 'oink', fx: 'dust', dur: 3 },
  horse: { guy: 'giddy up!', back: 'neigh', fx: 'dust', dur: 4, boost: 4.5, guyAct: 'happy' },
  snail: { guy: 'can it go faster?', back: 'this IS fast', boost: 5, fx: 'dust', dur: 4 },
  spider: { guy: 'AAAAAA', back: 'I knit', guyAct: 'flail' },
  snake: { guy: 'is that a sock?', back: 'hisss', guyAct: 'flail' },
  dragon: { guy: 'does it do fire?', back: 'hic!', fx: 'sparks', dur: 2.5, ring: 'unlock' },
  bird: { guy: 'why are we walking?', back: "I'm scared of heights", fx: 'petals', dur: 1.5 },
  duck: { guy: 'it laid ink!', back: 'quack', ink: 320, ring: 'coin', fx: 'petals', dur: 1.2 },
  swan: { guy: 'so elegant', back: 'HONK', fx: 'petals', dur: 2 },
  owl: { guy: 'who?', back: 'who?', fx: 'petals', dur: 1 },
  parrot: { guy: 'hello!', back: 'hello!', fx: 'petals', dur: 1.5 },
  penguin: { guy: "aren't you cold?", back: "aren't you?", fx: 'snow', dur: 6 },
  bee: { guy: 'honey?', back: 'bzzzz', ink: 180, ring: 'coin' },
  butterfly: { guy: 'pretty...', back: 'I know', fx: 'petals', dur: 5 },
  bat: { guy: 'is it night?', back: 'what?', mark: 'shades', ring: 'stick' },
  // ---- wet
  fish: swim("it can't breathe!!", 'blub. thanks'),
  shark: swim('hat for the shark!', 'blub?'),
  whale: { guy: 'thar she blows!', back: 'pfffft', fx: 'milk', dur: 2, hop: true },
  dolphin: swim('it needs water!', 'eee eee!'),
  octopus: { guy: 'eight handshakes', back: 'pleased to meet you', fx: 'hearts', dur: 2, ink: 260, ring: 'coin' },
  crab: { guy: 'other way!!', back: 'sideways is a way', fx: 'dust', dur: 2 },
  'sea turtle': { guy: 'no rush', back: 'rush.', boost: 5, fx: 'dust', dur: 4 },
  mermaid: swim('sing something!', 'blub blub blub'),
  // ---- people
  snowman: { guy: "don't melt", back: 'is it hot?', fx: 'snow', dur: 8 },
  angel: { guy: 'am I dead?', back: 'not yet', fx: 'stars', dur: 3, ring: 'best' },
  'stick figure': { guy: 'a cousin!', back: 'dad?', fx: 'hearts', dur: 2 },
  skull: { guy: 'you look thin', back: "I'm on a diet", guyAct: 'flail' },
  tooth: { guy: 'brush brush', back: 'minty', fx: 'bubbles', dur: 3 },
  // ---- snacks
  apple: eat('snack! nom', 'did you BITE me'),
  banana: eat('snack! nom', 'watch the peel'),
  pear: eat('snack! nom', 'HEY'),
  strawberry: eat('one little bite', 'EXCUSE ME'),
  watermelon: eat('pfft. a seed', 'rude'),
  pineapple: eat('ow. spiky. nom', 'ha'),
  carrot: eat('crunch', 'HEY'),
  pizza: eat('one slice...', 'that was my leg'),
  'hot dog': eat('mustard?', 'NO'),
  hamburger: eat('nom', 'I saw that'),
  donut: eat("where's the middle?", 'you ate it'),
  cookie: eat('nom', 'crumbs!!'),
  'ice cream': eat('brain freeze!!', 'serves you right'),
  lollipop: eat('lick', 'EW'),
  mushroom: { guy: 'do we get bigger?', back: 'no.', fx: 'stars', dur: 1.5, ring: 'unlock' },
  'birthday cake': { guy: "it's my birthday?!", back: 'SURPRISE', mark: 'hat', all: true, fx: 'confetti', dur: 4, ink: 250, guyAct: 'happy', ring: 'best' },
  // ---- outside
  flower: { guy: 'sniff... ACHOO', back: 'bless you', hop: true, fx: 'petals', dur: 3 },
  sun: { guy: 'too bright!', back: "you're welcome", mark: 'shades', all: true, fx: 'glow', dur: 5, ring: 'stick' },
  moon: { guy: 'good night', back: "it's noon", guyAct: 'sleep', fx: 'zzz', dur: 4 },
  star: { guy: 'I made a wish', back: 'denied', fx: 'stars', dur: 4, ink: 150, ring: 'best' },
  cloud: { guy: "it's raining on ME", back: 'oops', fx: 'rain', dur: 6 },
  rainbow: { guy: 'all the crayons!', back: 'ta-da', fx: 'confetti', dur: 3, end: 1, ring: 'coin' },
  lightning: { guy: 'bzzzt', back: 'sorry', mark: 'soot', guyAct: 'flail', boost: 4, fx: 'sparks', dur: 1 },
  tornado: { guy: 'wooOOooo', back: 'wheee', fx: 'swirl', dur: 3.5, guyAct: 'flail', hop: true },
  campfire: { guy: 'marshmallows!', back: 'ow. hot. me', fx: 'sparks', dur: 7 },
  snowflake: { guy: 'tongue out!', back: "I'm unique", fx: 'snow', dur: 7 },
  cactus: { guy: 'hug? OW', back: 'every time', fx: 'hearts', dur: 0.6, guyAct: 'flail' },
  tree: { guy: 'it follows us', back: 'leaf me alone', fx: 'petals', dur: 4 },
  house: { guy: 'knock knock', back: "no one's in", ring: 'nope' },
  castle: { guy: 'I live here now', back: 'you do not', mark: 'crown', fx: 'stars', dur: 1.2, ring: 'best' },
  // ---- things
  car: drive('road trip!', 'beep beep'),
  bus: drive('one ticket please', 'exact change only'),
  truck: drive('honk honk!', 'HONK'),
  tractor: drive('to the farm!', 'putt putt'),
  train: drive('all aboard!', 'choo CHOO'),
  bicycle: drive('no hands!', 'please, hands'),
  skateboard: drive('watch this', 'oh no'),
  airplane: { guy: 'can it fly?', back: 'on paper', hop: true, boost: 3 },
  helicopter: { guy: 'can it fly?', back: 'brrrrr', hop: true, fx: 'swirl', dur: 2 },
  'hot air balloon': { guy: 'up up and...', back: 'nope', hop: true },
  'flying saucer': { guy: 'take me to your leader', back: "you're the leader", fx: 'glow', dur: 4, ring: 'unlock' },
  sailboat: { guy: 'captain!', back: 'land ahoy', mark: 'shades' },
  hat: { guy: "it's a hat with a hat", back: 'fancy', mark: 'hat', ring: 'stick' },
  crown: { guy: 'your majesty', back: 'you may rise', mark: 'crown', fx: 'stars', dur: 1.5, ring: 'best' },
  umbrella: { guy: "it's raining!", back: 'under here!', fx: 'rain', dur: 6 },
  eyeglasses: { guy: 'can it see?', back: 'everything', mark: 'shades', ring: 'stick' },
  sock: { guy: 'it smells', back: 'I know', fx: 'dust', dur: 2 },
  bed: { guy: 'just a minute... zzz', back: 'shhh', guyAct: 'sleep', fx: 'zzz', dur: 5 },
  chair: { guy: 'finally, a seat', back: 'get off', guyAct: 'happy' },
  table: { guy: 'tea?', back: 'two sugars', ink: 120, ring: 'coin' },
  toilet: { guy: "DON'T LOOK", back: 'flush', fx: 'milk', dur: 1, ink: 200, guyAct: 'flail' },
  bathtub: { guy: 'bath time!', back: 'squeak', fx: 'bubbles', dur: 6 },
  television: { guy: "what's on?", back: 'us', fx: 'glow', dur: 4, ring: 'unlock' },
  'alarm clock': { guy: "WE'RE LATE", back: 'RIIING', hop: true, boost: 6, ring: 'best' },
  'light bulb': { guy: 'an idea!', back: 'ding', fx: 'glow', dur: 4, ink: 200, ring: 'unlock' },
  candle: { guy: "don't blow", back: 'please', fx: 'sparks', dur: 4 },
  guitar: tune('play it!', 'twang'),
  piano: tune('play it!', 'plink plonk'),
  drums: tune('ba dum tss', 'thank you'),
  trumpet: tune('toot!', 'TOOT'),
  sword: { guy: "I'm a KNIGHT", back: "I'm the sword", fx: 'stars', dur: 1.5, guyAct: 'happy', ring: 'best' },
  cannon: { guy: 'is it loaded?', back: '...yes', mark: 'soot', hop: true, fx: 'sparks', dur: 0.8 },
  anvil: { guy: 'so heavy', back: "you're heavy", ring: 'nope' },
  'soccer ball': { guy: 'GOOOAL', back: 'ow', hop: true, fx: 'confetti', dur: 2 },
  book: { guy: 'read to me?', back: 'once upon a...', guyAct: 'sleep', fx: 'zzz', dur: 4 },
};

export const gagFor = (label: string | null): Gag | null => (label && Object.hasOwn(TABLE, label) ? TABLE[label] : null);
export const GAGS = Object.keys(TABLE);
/** as sure as this before the trick is played */
export const GAG_SURE = 0.2;
