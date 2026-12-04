// The seeded random numbers every suggestion draws from.
import { describe, expect, it } from 'vitest';
import { makeRng } from '../../src/util/rng';

describe('random numbers', () => {
  it('cannot pick from nothing', () => {
    expect(() => makeRng(1).pick([])).toThrow('pick from empty list');
  });

  it('a shuffle is a new list with the same items, and leaves the one given alone', () => {
    const given = [1, 2, 3, 4, 5, 6];
    const out = makeRng(7).shuffle(given);
    expect(given).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...out].sort()).toEqual(given);
    expect(out).not.toEqual(given);
  });
});
