// What everyone shouts on the walk. Short, plain, never mean. {x} is what the game thinks a
// drawing is ("dog"), when it has a guess.
import { aThing } from './things';

const pick = <T>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))];

/** Little Guy, on meeting a newborn. */
const MEET_KNOWN = ['{x}!!', 'a {x}!', '{x}?!', 'oh! {x}!', 'big {x}!', 'my {x}!!'];
const MEET_UNKNOWN = ['what is that', 'hello??', 'it has a face', 'um. hi', 'whoa', 'is that... legs?', 'oh wow', 'friend?'];

export const LINES = {
  stuckHole: ['um.', 'nope', 'too far!', 'little help?', 'gap!', "can't!"],
  stuckWall: ['too tall', 'up??', 'hm.', 'little help?', 'wall!'],
  stuckSpikes: ['pointy!', 'nope nope', 'ow in advance', 'sharp!'],
  stuckPond: ['wet!', "can't swim", 'cold?', 'glub?'],
  bridge: ['walk on me!', 'I got this', 'go go go', 'hurry...', 'ow. go.', 'step lightly'],
  piece: ['wait!!', 'wait for me!', 'HEY', "I'm fine!!", 'come back!', 'legs?!'],
  hurt: ['ow!', 'OW', 'my bits!', 'hey!', 'rude!', 'ow ow'],
  shatter: ['HA!', 'bonk!', 'is that all?', 'boom!', 'next!'],
  jam: ['nom', 'missed!', 'HA!', 'nice try'],
  throwIt: ['yeet', 'no thanks', 'yours!', 'bye bye'],
  graft: ['ooh!', 'new bit!', 'better!', 'fancy!', 'upgrade!'],
  freed: ['FREE!', 'thank you!!', 'finally!', 'hi hi hi', "let's GO"],
  letgo: ['wait for me!', 'done? done.', 'my back...', 'coming!'],
  bomb: ['BOMB', 'um BOMB', 'not good', 'aaaa'],
  ball: ['ROCK', 'big ball!', 'look out!', 'eek'],
  snips: ['scissors!!', 'mind your legs', 'duck!', 'snip snip...'],
  wind: ['so windy', 'my scarf!', 'whoooa'],
  wakes: ["what's that noise", 'uh oh', 'is that... pink?', 'RUN'],
  near: ['faster!!', 'GO GO GO', 'it smells pink', 'aaaaaa'],
  bail: ['jump!!', 'nope!', 'aaah!'],
  left: ['bye...', 'go without me', 'tell my story'],
  leap: ['wheee!', 'hup!', 'whoa!', 'again!'],
  poke: ['hehe', 'hey!', 'boop', 'what?', 'that tickles', ':)'],
  lifted: ['eek!', 'whoa!', 'put me down', 'I can fly', 'careful!', 'up!'],
  thrown: ['wheeee!', 'again!', 'waaah!', 'yeeeah!'],
  woken: ['five more minutes', 'hm? what', "I wasn't asleep", 'mmf'],
  tag: ['got you!', 'tag!', 'your turn!', 'ha!'],
  guyHome: ['shall we?', 'hi!', 'nice day for it', 'I forgot my keys', 'this is fine', 'ready when you are'],
  wished: ["that's it!!", 'YES', 'perfect!', 'exactly that!', "it's beautiful"],
  bell: ['GO!', 'FIGHT!', 'BONK!', 'off you go!'],
  knock: ['BONK', 'BOF', 'DONK', 'WHAP', 'SPLONK', 'BOING', 'POW'],
  boast: ['come on then', 'is that a pencil?', 'I do push-ups', 'I ate a crayon', 'who drew you', "I'm undefeated", 'mind the edge'],
  out: ['waaaaah', 'worth iiiit', 'tell my muuum', 'nooooo', 'byeeee'],
  won: ['HA!', 'who is next', 'I meant to do that', 'champion!', 'easy', 'again!'],
  notWish: ['close enough', 'not quite', 'hm. no', "that's not one"],
} as const;

export type LineKey = keyof typeof LINES;

export class Says {
  private n = 0;
  private last = '';
  constructor(private rnd: () => number) {}
  line(k: LineKey): string {
    for (let q = 0; q < 4; q++) {
      const s = pick(LINES[k], this.rnd());
      if (s !== this.last) return (this.last = s);
    }
    return this.last;
  }
  meet(label: string | null): string {
    this.n++;
    return label ? pick(MEET_KNOWN, this.rnd()).replace('a {x}', aThing(label)).replace('{x}', label) : pick(MEET_UNKNOWN, this.rnd());
  }
}

/** The line under a newborn's name. */
export function verdict(label: string | null, p: number, r: number): string {
  if (!label) return pick(['no idea what this is', 'a creature. probably', 'one of a kind', 'science is baffled', 'do not ask'], r);
  const it = aThing(label);
  const pc = Math.max(3, Math.min(99, Math.round(p * 100)));
  if (p > 0.75) return `${it}. ${pc}% sure.`;
  if (p > 0.4) return pick([`${it}? ${pc}% sure.`, `probably ${it}`], r);
  return pick([`${it}?? ${pc}% sure.`, `could be ${it}`, `${it}, sort of`], r);
}

/** How it ended, for the card. */
const ENDS: Record<string, string[]> = {
  'rubbed out': ['rubbed out', 'erased. gone. poof', 'tidied away'],
  blast: ['blown up', 'went off with a bang', 'hugged a bomb'],
  fell: ['fell in a hole', 'forgot about gravity', 'still falling'],
  spiked: ['sat on a pencil', 'got the point'],
  squashed: ['flattened by paper', 'rolled over'],
  snipped: ['snipped', 'cut short'],
  stamped: ['stamped NOPE', 'rejected'],
  erased: ['nibbled away', 'eaten by crumbs'],
  drowned: ['cannot swim', 'went for a paddle'],
};
export const ending = (cause: string, r: number) => pick(ENDS[cause] ?? [cause], r);

/** Small talk at Home. {x} is what the speaker is thought to be. */
export const CHATS: readonly (readonly [string, string])[] = [
  ['who drew you?', 'a finger'],
  ['nice legs', 'thanks, all mine'],
  ['do I look like a {x}?', 'sort of'],
  ["what's off the page?", "don't."],
  ['I was very brave', 'you fell over'],
  ['are we famous?', 'in here, yes'],
  ['which end is your front?', 'rude'],
  ['I have a plan', 'oh no'],
  ['you smell of crayon', 'thank you'],
  ['is it lunch?', 'always'],
  ['I met the Eraser', 'and??'],
  ['are you a circle?', 'emotionally'],
  ['race you', 'you win'],
  ['I think I am art', 'I think so too'],
  ['did you hear that', 'that was me'],
  ['how do you sit down', 'I never found out'],
];
