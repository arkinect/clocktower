import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'psychopath', bo: 't1', cy: 'imp', di: 't2', ed: 't3', fi: 't4' };
const psycho = (s: ReturnType<typeof scene>) => s.dayActions().filter((d) => d.roleId === 'psychopath');

describe('Psychopath', () => {
  it('kills the player they choose, once every day', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('psychopath', 'kill', ['bo']).effective).toBe(true);
    expect(s.alive('bo')).toBe(false);
    // The dead player is still listed, until the day ends.
    expect(psycho(s)[0]?.fields[0]?.options).toContain(pid('bo'));
    s.dusk().dawn();
    expect(psycho(s)).toHaveLength(1);
    expect(psycho(s)[0]?.fields[0]?.options).not.toContain(pid('bo'));
    expect(s.act('psychopath', 'kill', ['di']).effective).toBe(true);
  });
  it('poisoned: nothing happens, and the Mathematician counts it, unless the Storyteller forces the kill', () => {
    const poisoned = () =>
      scene({ ...cast, di: 'poisoner', ed: 'mathematician' })
        .start()
        .submit({ di: ['ann'] })
        .dawn();
    const s = poisoned();
    expect(s.act('psychopath', 'kill', ['bo'])).toMatchObject({
      summary: 'The Psychopath is drunk or poisoned: nothing happens.',
      effective: false,
    });
    expect(s.alive('bo')).toBe(true);
    // A player with no ability poisoned tonight, so only the Psychopath counts.
    s.dusk()
      .submit({ di: ['fi'] })
      .review();
    expect(s.truth('ed')).toEqual(["1 player's ability worked abnormally."]);
    const forced = poisoned();
    forced.act('psychopath', 'kill', ['bo'], { mode: 'force_success' });
    expect(forced.alive('bo')).toBe(false);
  });
  it('a dead Psychopath chooses nobody', () => {
    const s = scene(cast).start().dawn().kill('ann');
    expect(psycho(s)).toEqual([]);
  });
});
