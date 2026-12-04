// One fuzzed game with the checks every fuzz test makes: nothing a phone should not learn, and a saved or replayed game
// is the same game.
import { expect } from 'vitest';
import type { RoleId } from '@ct/protocol';
import { loadState, replay, saveState } from '../../src';
import { fuzzGame } from './fuzz';
import type { TestGame } from './game';
import { assertHidden } from './hidden';

export function play(
  seed: number,
  steps: number,
  script: readonly RoleId[],
  check: (g: TestGame) => void = () => undefined,
) {
  let n = 0;
  const { game } = fuzzGame(seed, steps, script, (g) => {
    if (++n % 11 === 0) assertHidden(g);
    check(g);
  });
  const saved = saveState(game.state);
  expect(loadState(saved).state).toEqual(game.state);
  expect(saveState(replay(game.code, game.createdAt, game.log)), 'the replay').toBe(saved);
}
