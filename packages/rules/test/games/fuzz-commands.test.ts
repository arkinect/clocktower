// Random commands in a Storyteller's game: every command is used, and a resolved night writes only what dawn carries
// over.
import { describe, expect, it } from 'vitest';
import { Command } from '@ct/protocol';
import { defaultScript, resolveNight, type GameStateT } from '../../src';
import { autoplayCommands } from '../../src/phases/autoplay';
import { CARRIED, eachSeed, fuzzGame } from '../helpers/fuzz';
import { TestGame } from '../helpers/game';

TestGame.oncePerPhase = true;

describe('fuzzed games', () => {
  it('use every command, and a resolved night changes only what dawn carries over', () => {
    // publish() in phases/night.ts copies these from the resolved night, and sends results and notices itself.
    // Anything else a night hook writes (a message straight to the inbox, a pending notice, the published seating,
    // a prompt, an event) would be lost without a word. A role that needs one of those at night fails here first.
    const script = defaultScript();
    const carried = new Set<string>(CARRIED);
    const used = new Set<string>();
    let n = 0;
    eachSeed(
      40,
      (seed) =>
        fuzzGame(seed, 200, script, (g, command) => {
          used.add(command.type);
          if (g.state.phase.kind !== 'night' || ++n % 3) return;
          // A copy, so the night is resolved from this very state and not answered from an earlier one's memo.
          const state = structuredClone(g.state);
          const after = resolveNight(state).after;
          for (const key of Object.keys(state) as (keyof GameStateT)[]) {
            if (!carried.has(key)) expect(after[key], `the night wrote to ${key}`).toEqual(state[key]);
          }
        }),
      2000,
    );
    // Autoplay's commands are played in autoplay-games.test.ts, and no role in the app asks by prompt yet.
    const elsewhere = new Set<string>([...autoplayCommands.map((c) => c.type), 'resolve_prompt']);
    const all = Command.options.map((o) => o.shape.type.value);
    expect(all.filter((type) => !elsewhere.has(type) && !used.has(type))).toEqual([]);
  }, 120_000);
});
