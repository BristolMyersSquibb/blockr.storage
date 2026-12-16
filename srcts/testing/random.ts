// A generator of numbers in [0, 1) from a seed, mulberry32, for the tests that
// run random steps, so that a failing run repeats with its seed.

/** A generator of numbers in [0, 1) from the seed, mulberry32. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
