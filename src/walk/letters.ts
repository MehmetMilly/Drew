// The post (design.md §15): one letter a day from someone who lives at Home.
import type { Doodle } from './store';

type Line = (a: string, b: string, thing: string) => string;
const NEWS: Line[] = [
  (a) => `${a} ate the moon. We are dealing with it.`,
  () => 'I have started a newspaper. Nothing has happened.',
  (a, b) => `${a} and ${b} are not speaking. It is about a hat.`,
  () => 'I tried to fold myself into a plane. Do not ask.',
  () => 'Somebody left a triangle in the garden. It is still there.',
  (a) => `${a} says they were a bridge once. We all clapped.`,
  () => 'Is it true you can hear the Eraser at night?',
  () => 'I counted my legs again. Same as before.',
  () => 'We held a vote. You are still the favourite.',
  () => 'The grass is very loud today.',
  (a) => `${a} has learned to whistle. Please come home.`,
  () => 'I saw a perfectly straight line. I cried a little.',
  (_a, _b, t) => `Everyone thinks I am a ${t}. I let them.`,
  (a) => `I lent ${a} an arm. I would like it back.`,
  () => 'I went for a walk and met myself coming back.',
  (a, b) => `${a} raced ${b}. Both of them lost.`,
  () => 'I have decided to be tall. Will report back.',
  (a) => `${a} is hiding. Nobody has told ${a} we stopped looking.`,
  () => 'A cloud came down to look at us. It was polite.',
  () => 'I found a smudge and named it Kevin.',
  (a) => `Thank you for ${a}. We think. We are not sure what it does.`,
];
const HELLO = ['Dear Little Guy,', 'To whoever has the scarf,', 'Dear small one,', 'Hello from the page,', 'Dear you,'];

export function letter(day: number, friends: Doodle[]): { text: string[]; from: Doodle | null } {
  const at = (n: number, k: number) => ((((day * 7919 + n * 104729) >>> 0) % 9973) + 0) % k;
  const from = friends.length ? friends[at(1, friends.length)] : null;
  const rest = friends.filter((f) => f !== from);
  const a = rest.length ? rest[at(2, rest.length)].name : 'Somebody',
    b = rest.length > 1 ? rest[(at(2, rest.length) + 1) % rest.length].name : 'the letterbox';
  return { text: [HELLO[at(3, HELLO.length)], NEWS[(day * 5) % NEWS.length](a, b, from?.label ?? 'mistake')], from };
}
