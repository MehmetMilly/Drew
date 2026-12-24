// Creature data: anatomy, stats, brain and face state. Pure data; behaviour lives
// in anatomy.ts, actuators.ts, locomotion.ts and brain.ts.
import type { Kind } from './names';

export interface Limb {
  tip: number;
  chain: number[]; // tip first, toward the root
  root: number; // first welded / junction particle (envelope centre)
  len: number;
  foot: boolean;
  spring: number; // spring index in creature.springs, -1 none
  group: 0 | 1;
  // gait
  swing: boolean;
  swingT: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  // reach / grab
  reaching: boolean;
  turn: number; // rad: the arm's pose swung about its root (shape matching follows it)
  ext: number; // pose stretch, 1 = as drawn
  joint: number[]; // bend constraints straddling the root: slack while the limb is posed
  jointK: number[];
  free: boolean; // hangs only from its root (nothing else tied to it): can swing as one piece
  turnMin: number; // rad: how far the limb may swing before it would fold onto the body next to it
  turnMax: number;
  grab: number; // constraint id of a grab, -1 none
  grabBody: number; // body id held, -1 none
}

export interface Spring {
  c: number; // constraint id
  a: number; // proximal end particle
  b: number; // distal end particle
  distal: number[]; // particles on the far side (move with the spring in shape matching)
  ax: number; // rest axis (unit, a→b) in rest frame
  ay: number;
  len0: number;
  state: 'idle' | 'compress' | 'extend' | 'recover';
  t: number;
  cool: number;
  leg: boolean;
  zig: number[]; // skin part indices that render this spring (for the drawn zigzag)
}

export interface Lump {
  centre: number;
  ring: number[];
  ink: number;
}

export interface Loop {
  ring: number[];
  links: number[]; // constraint ids of the ring (intact test)
  area: number;
}

/** A patch of the body something drawn rides on: it follows these particles as they move. */
export interface Anchor {
  ids: number[];
  /** where those particles were when it was attached */
  ax: number[];
  ay: number[];
}

/** A closed area of the body: it fills with colour, and one of them is the head. */
export interface RoomPart {
  /** its outline particles */
  ids: number[];
  /** outline vertices bound to body links, like a skin */
  n: number;
  pa: Int32Array;
  pb: Int32Array;
  t: Float32Array;
  off: Float32Array;
  /** drawn position, for the bloom at birth */
  dx: Float32Array;
  dy: Float32Array;
  area: number;
  /** where a face sits in it, and the radius of the space there (drawn coordinates) */
  fx: number;
  fy: number;
  fr: number;
  anchor: Anchor;
  /** outline particles it was drawn with (a head that lost most of them is gone) */
  full: number;
  color: number;
  bornAt: number;
}

/** A stroke drawn inside the body (a spot, a window, a nose): no physics, it rides along. */
export interface MarkPart {
  x: Float32Array;
  y: Float32Array;
  width: Float32Array;
  time: Float32Array;
  anchor: Anchor;
  role: 'deco' | 'eye' | 'mouth';
  color: number;
  serial: number;
}

/** The face the player drew: the game plays it, instead of adding its own. */
export interface DrawnFace {
  anchor: Anchor;
  eyes: { x: number; y: number; rx: number; ry: number; kind: 'ring' | 'dot' }[];
  mouth: { x: number; y: number; w: number; h: number; open: boolean; curve: number } | null;
}

export interface Face {
  lookX: number;
  lookY: number;
  wantX: number;
  wantY: number;
  saccade: number;
  blink: number; // seconds until next blink
  blinkT: number; // >0 while blinking
  doubleBlink: boolean;
  squash: number; // 0..1 impact squash on eye shapes
  surprise: number;
  happy: number;
  dizzy: number;
  hurt: number;
  strain: number;
  /** 0..1: something is coming for it or for Little Guy */
  fear: number;
  upsideT: number;
  /** -1..1: eyes slide toward the side the creature faces (a face turning to profile). */
  side: number;
}

export interface Brain {
  /** the walk: a pause it must keep (edge of a pit, a bomb ahead) */
  halt: boolean;
  mode: 'idle' | 'walk' | 'reach' | 'guard' | 'intercept' | 'brace' | 'carry' | 'sleep';
  /** level plan (design §8) driving the walk/reach targets; 'toy' on the blank page */
  plan: 'toy' | 'guard' | 'intercept' | 'brace' | 'hug' | 'carry' | 'escort' | 'score' | 'sumo' | 'walk' | 'bridge' | 'ride';
  /** carry: the hands go for Little Guy himself */
  reachGuy: boolean;
  /** carry: spring legs jump now (a wall, ledge or gap ahead, or the goal above) */
  jump: boolean;
  /** carry: level time it last tossed Little Guy over a wall or pit, and where (its arm swings there) */
  tossT: number;
  tossX: number;
  tossY: number;
  /** body id the hands are after, -1 */
  targetBody: number;
  targetX: number | null;
  reachX: number;
  reachY: number;
  hasReach: boolean;
  /** world time at which the body may start acting on the latest decision (eyes lead). */
  actAt: number;
  intentAt: number;
  intentX: number;
  intentY: number;
  wave: number;
  gaitPhase: number;
  dir: number;
  wantVx: number;
  jumpCool: number;
  lean: number;
}

export interface Stats {
  ink: number;
  mass: number;
  w: number;
  h: number;
  size: number;
  strength: number;
  speed: number;
  balance: number;
  legLen: number;
  reach: number;
  buoyancy: number;
  stride: number;
  cadence: number;
}

export type Gait = 'walk' | 'scurry' | 'hop' | 'roll' | 'inch';

export interface Creature {
  id: number;
  alive: boolean;
  /** 0: the player's; 1: a Sumo opponent (sumo.ts) */
  team: number;
  bornAt: number;
  ids: number[];
  cons: number[]; // constraint ids owned (structural + bends)
  loops: Loop[];
  lumps: Lump[];
  springs: Spring[];
  limbs: Limb[];
  /** where the face sits: a closed area, a single loop, a scribble or (nothing else) a line's end */
  head: { kind: 'room' | 'loop' | 'lump' | 'point'; loop: number; point: number; r: number; ids: number[] };
  rooms: RoomPart[];
  /** index in rooms of the head read at birth, -1 none */
  headRoom: number;
  marks: MarkPart[];
  drawn: DrawnFace | null;
  /** taped-on parts: a joint made after birth */
  tapes: { c: number; color: number }[];
  /** who it is, from how it was drawn: in a hurry, slowly, huge, in heavy scribbles */
  temper: 'sweet' | 'jumpy' | 'proud' | 'sleepy' | 'grumpy';
  /** crayon it was drawn with (render only) */
  color: number;
  kind: Kind;
  /** How this body plan moves (from geometry only): legs walk, many legs scurry,
   *  spring legs hop, a legless loop rolls, a legless line inches. */
  gait: Gait;
  /** The drawn front: +1 if the head sits right of the body's middle, -1 left, 0 symmetric. */
  front: number;
  /** Mirror scale of the rest shape: 1 = as drawn, -1 = turned around. Eases toward flipTo. */
  flip: number;
  flipTo: number;
  turnedAt: number;
  lastX?: number; // HOME: centroid x last step (stall check) // sim time a turnaround last ran (turning is intent: it never tears)
  /** While rolling, the upright cheat is off so the body can turn over. */
  rolling: boolean;
  name: string;
  firstName: string;
  seed: number;
  stats: Stats;
  brain: Brain;
  face: Face;
  /** skin part indices (world.skins) drawn by this creature */
  skins: number[];
  /** original strokes (for Hall, ghosts, grafting) */
  strokes: { x: number; y: number }[][];
  /** all of it in drawing order, with what has no physics: eyes, a mouth, stripes. This is what is kept */
  page: { x: number; y: number }[][];
  /** the walk: in a leap until this time, carried forward at vx */
  leapUntil: number;
  leapVx: number;
  /** the walk: legless bodies bounce; when the next bounce may start */
  bounceAt: number;
  bounceV: number;
  /** the walk: how fast it really goes (smoothed px/s), how hard it tries on top, s it has been stalled */
  pace: number;
  /** where it last made headway on the walk, and how often it has hopped there since */
  jamX: number;
  jams: number;
  /** the walk: riding along on somebody bigger: who, the particle it stands on, since when */
  aboard: { on: number; seat: number; since: number } | null;
  /** the walk: × its pace while it catches up or celebrates */
  hurry: number;
  push: number;
  stallT: number;
  /** the walk: it lies across something as a bridge (land.ts deck) */
  bridge: { x0: number; x1: number; home: Float64Array; since: number; usedAt: number } | null;
  /** the walk: it was drawn facing the other way and is shown turning around as it wakes */
  turned: boolean;
  isPiece: boolean;
  grownFrom: number; // creature id this piece came from, -1
  announce: string | null; // "Kevin grew an arm!"
  wetUntil: number;
}

export function newFace(seed: number): Face {
  return {
    lookX: 0,
    lookY: 0,
    wantX: 0,
    wantY: 0,
    saccade: 0,
    blink: 2 + (seed % 300) / 100,
    blinkT: 0,
    doubleBlink: true,
    squash: 0,
    surprise: 0,
    happy: 0,
    dizzy: 0,
    hurt: 0,
    strain: 0,
    fear: 0,
    upsideT: 0,
    side: 0,
  };
}

export function newBrain(): Brain {
  return {
    halt: false,
    mode: 'idle',
    plan: 'toy',
    reachGuy: false,
    jump: false,
    tossT: -9,
    tossX: 0,
    tossY: 0,
    targetBody: -1,
    targetX: null,
    reachX: 0,
    reachY: 0,
    hasReach: false,
    actAt: 0,
    intentAt: -10,
    intentX: 0,
    intentY: 0,
    wave: 0,
    gaitPhase: 0,
    dir: 1,
    wantVx: 0,
    jumpCool: 0,
    lean: 0,
  };
}
