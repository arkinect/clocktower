import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'inquisitor', bo: 't1', cy: 'imp', di: 'm1', ed: 't3' };
describe('Inquisitor', () => {
  it('kills a good nominee; nothing happens to an evil one, and the use is spent', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('inquisitor', 'nominated', ['bo']).effective).toBe(true);
    expect(s.alive('bo')).toBe(false);
    for (const nominee of ['cy', 'di']) {
      const t = scene(cast).start().dawn();
      expect(t.act('inquisitor', 'nominated', [nominee]).effective).toBe(false);
      expect(t.alive(nominee)).toBe(true);
      expect(t.state.abilities.get(t.ability('inquisitor'))?.used).toBe(true);
    }
  });
  it('the Day tab asks whom they nominated, anyone but themself, until it is spent', () => {
    const s = scene(cast).start().dawn();
    const row = () => s.dayActions().find((d) => d.roleId === 'inquisitor');
    expect(row()).toMatchObject({ preview: true, recorded: null });
    expect(row()?.fields[0]?.options).toEqual(['bo', 'cy', 'di', 'ed'].map(pid));
    s.act('inquisitor', 'nominated', ['di']);
    expect(row()?.recorded).toEqual([pid('di')]);
    s.dusk().dawn();
    expect(row()).toBeUndefined();
  });
  it('a dead nominee: nothing happens', () => {
    const s = scene(cast).start().dawn().kill('bo');
    expect(s.act('inquisitor', 'nominated', ['bo'])).toMatchObject({
      summary: 'bo is already dead: nothing happens.',
      effective: false,
    });
  });
  it('poisoned: nothing happens, and the Mathematician counts it', () => {
    const s = scene({ ...cast, di: 'poisoner', ed: 'mathematician' })
      .start()
      .submit({ di: ['ann'] })
      .dawn();
    expect(s.act('inquisitor', 'nominated', ['bo'])).toMatchObject({
      summary: 'The Inquisitor is drunk or poisoned: nothing happens.',
      effective: false,
    });
    expect(s.alive('bo')).toBe(true);
    // A player with no ability poisoned tonight, so only the Inquisitor counts.
    s.dusk()
      .submit({ di: ['bo'] })
      .review();
    expect(s.truth('ed')).toEqual(["1 player's ability worked abnormally."]);
  });
});
