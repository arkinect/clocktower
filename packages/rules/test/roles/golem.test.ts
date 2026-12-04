import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'golem', bo: 't1', cy: 'imp', di: 't2', ed: 't3' };
describe('Golem', () => {
  it('kills a non-Demon nominee; nothing happens to the Demon, and the use is spent', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('golem', 'nominated', ['bo']).effective).toBe(true);
    expect(s.alive('bo')).toBe(false);
    const t = scene(cast).start().dawn();
    expect(t.act('golem', 'nominated', ['cy']).effective).toBe(false);
    expect(t.alive('cy')).toBe(true);
    expect(t.state.abilities.get(t.ability('golem'))?.used).toBe(true);
  });
  it('the Day tab asks whom they nominated, anyone but themself', () => {
    const s = scene(cast).start().dawn();
    expect(s.dayActions().find((d) => d.roleId === 'golem')?.fields[0]?.options).toEqual(
      ['bo', 'cy', 'di', 'ed'].map(pid),
    );
  });
  it('a dead nominee: nothing happens', () => {
    const s = scene(cast).start().dawn().kill('bo');
    expect(s.act('golem', 'nominated', ['bo'])).toMatchObject({
      summary: 'bo is already dead: nothing happens.',
      effective: false,
    });
  });
  it('poisoned: nothing happens, and the Mathematician counts it', () => {
    const s = scene({ ...cast, di: 'poisoner', ed: 'mathematician' })
      .start()
      .submit({ di: ['ann'] })
      .dawn();
    expect(s.act('golem', 'nominated', ['bo']).effective).toBe(false);
    expect(s.alive('bo')).toBe(true);
    // A player with no ability poisoned tonight, so only the Golem counts.
    s.dusk()
      .submit({ di: ['bo'] })
      .review();
    expect(s.truth('ed')).toEqual(["1 player's ability worked abnormally."]);
  });
});
