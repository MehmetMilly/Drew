// The Field Guide's contents (design.md §15): every thing the guesser can name that is worth a
// page, in chapters, and which of them Little Guy may ask for.
import { LABELS } from '../guess/labels';

export const CHAPTERS: { title: string; things: string[] }[] = [
  { title: 'Four legs, mostly', things: ['cat', 'dog', 'horse', 'cow', 'pig', 'sheep', 'rabbit', 'mouse', 'bear', 'panda', 'lion', 'tiger', 'elephant', 'giraffe', 'zebra', 'camel', 'kangaroo', 'monkey', 'hedgehog', 'raccoon', 'squirrel', 'rhinoceros'] },
  { title: 'Things that flap', things: ['bird', 'duck', 'owl', 'parrot', 'penguin', 'swan', 'flamingo', 'bat', 'bee', 'butterfly', 'mosquito'] },
  { title: 'Wet things', things: ['fish', 'shark', 'whale', 'dolphin', 'octopus', 'crab', 'lobster', 'sea turtle', 'crocodile', 'frog', 'snail'] },
  { title: 'Please keep away', things: ['spider', 'snake', 'ant', 'scorpion', 'dragon', 'skull'] },
  { title: 'People, sort of', things: ['face', 'smiley face', 'stick figure', 'angel', 'mermaid', 'snowman', 'teddy-bear', 'hand', 'foot', 'tooth', 'eye'] },
  { title: 'Snacks', things: ['apple', 'banana', 'pear', 'strawberry', 'grapes', 'watermelon', 'pineapple', 'carrot', 'broccoli', 'mushroom', 'potato', 'bread', 'pizza', 'hot dog', 'hamburger', 'donut', 'cookie', 'ice cream', 'lollipop', 'birthday cake'] },
  { title: 'Outside', things: ['tree', 'palm tree', 'cactus', 'flower', 'sun', 'moon', 'star', 'cloud', 'rainbow', 'lightning', 'snowflake', 'tornado', 'mountain', 'campfire', 'house', 'castle', 'windmill', 'lighthouse'] },
  { title: 'Things that go', things: ['car', 'bus', 'truck', 'tractor', 'train', 'bicycle', 'skateboard', 'airplane', 'helicopter', 'hot air balloon', 'flying saucer', 'sailboat', 'submarine'] },
  { title: 'Things to wear', things: ['hat', 'crown', 'shoe', 'sock', 'pants', 't-shirt', 'eyeglasses', 'bowtie', 'umbrella'] },
  { title: 'Indoors', things: ['chair', 'table', 'bed', 'toilet', 'bathtub', 'television', 'alarm clock', 'light bulb', 'candle', 'teapot', 'coffee cup', 'frying pan', 'spoon', 'fork', 'toothbrush', 'broom', 'book', 'pencil', 'envelope', 'key', 'scissors', 'ladder'] },
  { title: 'Loud or pointy', things: ['guitar', 'piano', 'drums', 'trumpet', 'soccer ball', 'hammer', 'axe', 'anvil', 'sword', 'cannon'] },
].map((c) => ({ ...c, things: c.things.filter((t) => LABELS.includes(t)) }));

export const THINGS = CHAPTERS.flatMap((c) => c.things);
const KNOWN = new Set(THINGS);
export const inGuide = (label: string) => KNOWN.has(label);

/** Easy to draw and easy to recognise: the first things he asks for. */
export const FIRST_WISHES = ['cat', 'fish', 'house', 'flower', 'snail', 'sun', 'ice cream', 'bird', 'tree', 'snowman', 'mushroom', 'star', 'octopus', 'spider', 'apple', 'duck', 'cactus', 'butterfly', 'pizza', 'rabbit'].filter((t) => KNOWN.has(t));

/** Nothing here suits as a wish: too vague to judge fairly. */
const VAGUE = new Set(['face', 'eye', 'foot', 'hand', 'moon', 'potato', 'cookie', 'mosquito', 'ant', 'scorpion', 'lobster', 'raccoon', 'rhinoceros', 'bread', 'table', 'pencil']);
export const WISHES = THINGS.filter((t) => !VAGUE.has(t));

const PLURAL = new Set(['pants', 'eyeglasses', 'grapes', 'drums', 'scissors']);
const BARE = new Set(['broccoli', 'bread', 'lightning']);
/** "a cat", "an owl", "some grapes", "the sun" */
export function aThing(t: string): string {
  if (t === 'sun' || t === 'moon') return 'the ' + t;
  if (PLURAL.has(t) || BARE.has(t)) return 'some ' + t;
  return (/^[aeiou]/.test(t) && !/^u[nk]/.test(t) ? 'an ' : 'a ') + t;
}

/** Today's thing: the same for everyone. */
export const thingOfDay = (day: number) => WISHES[(day * 37 + 11) % WISHES.length];

export function nextWish(guide: Record<string, unknown>, walks: number, not: string | null): string {
  const easy = FIRST_WISHES.filter((t) => !guide[t] && t !== not);
  const all = WISHES.filter((t) => !guide[t] && t !== not);
  const pool = walks < 14 && easy.length > 3 ? easy : all.length ? all : WISHES;
  return pool[Math.floor(Math.random() * pool.length)];
}
