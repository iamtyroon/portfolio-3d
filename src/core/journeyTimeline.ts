/**
 * Hotspot 4, Journey: he rises, walks forward, and as his last foot lands his earlier selves peel off
 * backward along his path, one per career entry. Everything on stage is a function of one clock, the
 * story: leaving just runs it backward, so an interrupted Journey always finds its way home.
 */
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (x: number, a: number, b: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The stage floor, and the top of the throne's base where his feet rest (tools/build_throne.py). */
export const FLOOR_Y = -0.32;
const DAIS_Y = -0.11;

/** Story seconds at which his last foot lands. Baked into public/models/journey.json. */
export const JOURNEY_LANDING = 3.828;
/** Story seconds at which the figures stand still and can be explored. The clock stops there. */
export const JOURNEY_READY = 5.7;

const SINK_START = 1.25;
const SINK_SECONDS = 1.95;
/** Far enough down for the top of the throne to be under the floor. */
export const THRONE_DEPTH = 2.3;

/** How far the throne has sunk into the ground: a heavy start, then it drops away. */
export function throneSink(story: number): number {
  return THRONE_DEPTH * Math.pow(clamp01((story - SINK_START) / SINK_SECONDS), 2.1);
}

/** Height of what he stands on: the throne's base lowers him until it is flush with the floor. */
export const groundUnderHim = (story: number): number => Math.max(FLOOR_Y, DAIS_Y - throneSink(story));

/** 0 = the way he sat, 1 = the baked rise and walk. */
export const leaveSeat = (story: number): number => smoothstep(story, 0.1, 0.95);

/** Metres between figures, and the longest the line may get before they stand closer together. */
const SPACING = 0.9;
const LONGEST_LINE = 5.4;

/** Metres behind the present figure (index 0) of each earlier one. */
export const echoDistance = (index: number, count: number): number =>
  index * Math.min(SPACING, LONGEST_LINE / Math.max(1, count - 1));

const FAINTEST = 0.12;

/** Solid today (index 0), fading to nearly nothing for the oldest. */
export function echoOpacity(index: number, count: number): number {
  if (index === 0) return 1;
  return FAINTEST + (1 - FAINTEST) * Math.pow(1 - index / (count - 1), 1.35);
}

const PEEL_SECONDS = 1.1;
/** Seconds over which the whole line leaves his body. */
const PEEL_STAGGER = 0.42;

/**
 * How far along its way back a figure is, 0..1. The oldest goes first, because it has furthest to go.
 * They burst out of him and brake smoothly.
 */
export function echoPeel(index: number, count: number, story: number): number {
  const wait = count > 2 ? (PEEL_STAGGER * (count - 1 - index)) / (count - 2) : 0;
  return 1 - Math.pow(1 - clamp01((story - JOURNEY_LANDING - wait) / PEEL_SECONDS), 4);
}

/** The strike of the pulse, 1 as his foot lands and gone in half a second. */
export const pulseStrike = (story: number, delay = 0): number => {
  const t = story - JOURNEY_LANDING - delay;
  return t < 0 ? 0 : Math.exp(-6 * t);
};

/** Real seconds the way back takes from a point in the story. */
export const rewindSeconds = (story: number): number => 0.8 + 2.0 * clamp01(story / JOURNEY_READY);
