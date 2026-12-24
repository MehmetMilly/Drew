// What did they draw? The model arrives after the first frame; until then nobody is sure.
import { createGuesser, type Guess, type Guesser } from '../guess/model';

let g: Guesser | null = null;
const files = import.meta.glob('../guess/model.bin', { query: '?url', import: 'default' });

export async function loadGuess() {
  try {
    const url = (await Object.values(files)[0]?.()) as string | undefined;
    if (url) g = createGuesser(await (await fetch(url)).arrayBuffer());
  } catch (e) {
    console.warn('no guesser', e);
  }
}
export function guess(strokes: { x: number; y: number }[][]): Guess[] {
  try {
    return g ? g(strokes, 5) : [];
  } catch {
    return [];
  }
}
