// Random commands in a Storyteller's game. Nothing may throw, no phone may learn what it should not, and a saved or
// replayed game must be the same game.
// Here with characters that have no ability.
import { describe, expect, it } from 'vitest';
import { eachSeed } from '../helpers/fuzz';
import { play } from '../helpers/fuzz-play';
import { PLAIN_SCRIPT } from '../helpers/plain';
import { TestGame } from '../helpers/game';

TestGame.oncePerPhase = true;

describe('fuzzed games', () => {
  it('with characters that have no ability, through every phase', () => {
    const reached = new Set<string>();
    eachSeed(
      30,
      (seed) =>
        play(seed, 120, PLAIN_SCRIPT, (g) => {
          const p = g.state.phase;
          reached.add(p.kind === 'day' && p.n > 1 ? 'later day' : p.kind);
        }),
      1,
    );
    expect([...reached].sort()).toEqual(['day', 'ended', 'later day', 'lobby', 'night', 'setup']);
  }, 60_000);
});
