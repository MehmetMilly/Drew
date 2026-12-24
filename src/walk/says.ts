// What everyone shouts on the walk. Short, plain, never mean. {x} is what the game thinks a
// drawing is ("dog"), when it has a guess.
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
    return label ? pick(MEET_KNOWN, this.rnd()).replace('{x}', label) : pick(MEET_UNKNOWN, this.rnd());
  }
}

/** The line under a newborn's name. */
export function verdict(label: string | null, p: number, r: number): string {
  if (!label) return pick(['no idea what this is', 'a creature. probably', 'one of a kind', 'science is baffled', 'do not ask'], r);
  const a = /^[aeiou]/.test(label) ? 'an' : 'a';
  const pc = Math.max(3, Math.min(99, Math.round(p * 100)));
  if (p > 0.75) return `${a} ${label}. ${pc}% sure.`;
  if (p > 0.4) return pick([`${a} ${label}? ${pc}% sure.`, `probably ${a} ${label}`], r);
  return pick([`${a} ${label}?? ${pc}% sure.`, `could be ${a} ${label}`, `${a} ${label}, sort of`], r);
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
