// Random commands in a Storyteller's game. Nothing may throw, no phone may learn what it should not, and a saved or
// replayed game must be the same game.
// The second half of the games with the real roles. The games are split over two files so they run side by side.
import { describe, it } from 'vitest';
import { defaultScript } from '../../src';
import { eachSeed, FIRST_SEED, FUZZ_GAMES } from '../helpers/fuzz';
import { play } from '../helpers/fuzz-play';
import { TestGame } from '../helpers/game';

TestGame.oncePerPhase = true;

const FIRST_HALF = Math.ceil(FUZZ_GAMES / 2);

describe('fuzzed games', () => {
  it(
    `the last ${FUZZ_GAMES - FIRST_HALF} of ${FUZZ_GAMES} with the real roles`,
    () => {
      eachSeed(FUZZ_GAMES - FIRST_HALF, (seed) => play(seed, 200, defaultScript()), FIRST_SEED + FIRST_HALF);
    },
    60_000 + FUZZ_GAMES * 2000,
  );
});
