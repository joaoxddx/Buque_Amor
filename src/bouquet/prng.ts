export interface Rng {
  next: () => number;
  range: (min: number, max: number) => number;
  int: (min: number, max: number) => number;
  pick: <T>(items: readonly T[]) => T;
  chance: (probability: number) => boolean;
  gaussian: () => number;
}

/**
 * Deterministic 32-bit PRNG (Mulberry32) seeded by an integer.
 */
export function createRng(seed: number): Rng {
  let state = (seed >>> 0) || 1;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + (max - min) * next();

  const int = (min: number, max: number): number =>
    Math.floor(range(min, max + 0.999999));

  const pick = <T>(items: readonly T[]): T =>
    items[Math.min(items.length - 1, Math.floor(next() * items.length))];

  const chance = (probability: number): boolean => next() < probability;

  const gaussian = (): number => {
    const u1 = Math.max(1e-7, next());
    const u2 = next();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  };

  return { next, range, int, pick, chance, gaussian };
}

/**
 * Generates a clean, readable 6-digit seed number.
 */
export function generateRandomSeed(exclude?: number): number {
  let candidate = 100000 + Math.floor(Math.random() * 900000);
  if (exclude !== undefined && candidate === exclude) {
    candidate = ((candidate - 100000 + 137531) % 900000) + 100000;
  }
  return candidate;
}
