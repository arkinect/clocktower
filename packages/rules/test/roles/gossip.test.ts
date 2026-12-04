import { describe, expect, it } from 'vitest';
import { pid } from '../helpers/game';
import { scene } from '../scenario';
import { resolveNight, type GameStateT } from '../../src';
import { clone } from '../../src/util/clone';

const cast = { ann: 'gossip', bo: 't1', cy: 'imp', di: 'poisoner', ed: 'sailor' };
const said = (value: string) => {
  const s = scene(cast).start().dawn();
  s.act('gossip', 'statement', [value]);
  return s;
};
describe('Gossip', () => {
  it('a true statement costs a life tonight, and protections hold', () => {
    const s = said('true').dusk().decide('gossip_victim', 'ed');
    expect(s.res.deaths).toEqual([]);
    s.decide('gossip_victim', 'bo').dawn();
    expect(s.alive('bo')).toBe(false);
  });
  it('is a switch on the Day tab, off by default, that can be turned back off', () => {
    const s = scene(cast).start().dawn();
    const row = () => s.dayActions().find((d) => d.roleId === 'gossip');
    expect(row()).toMatchObject({ control: 'toggle', default: ['false'], recorded: null, order: 10, preview: false });
    expect(s.act('gossip', 'statement', ['true'])).toMatchObject({
      summary: 'Statement recorded: true.',
      effective: true,
    });
    expect(row()?.recorded).toEqual(['true']);
    s.act('gossip', 'statement', ['false']);
    expect(row()?.recorded).toEqual(['false']);
    s.dusk();
    expect(s.hasDecision('gossip_victim')).toBe(false);
  });
  it('poisoned or killed before their slot, they kill nobody', () => {
    const poisoned = said('true')
      .dusk()
      .submit({ di: ['ann'] })
      .review();
    expect(poisoned.res.deaths).toEqual([]);
    const killed = said('true')
      .dusk()
      .submit({ cy: ['ann'] })
      .review();
    expect(killed.res.deaths).toEqual([pid('ann')]);
    expect(killed.hasDecision('gossip_victim')).toBe(false);
  });
  it("a statement is that day's: the next day starts off again, and nothing wakes that night", () => {
    const s = said('true').dusk().decide('gossip_victim', 'bo').dawn();
    expect(s.dayActions().find((d) => d.roleId === 'gossip')?.recorded).toBeNull();
    s.dusk().review();
    expect(s.hasDecision('gossip_victim')).toBe(false);
  });
  it('the victim suggested is any living player but the Gossip', () => {
    const s = said('true').dusk().review();
    const suggested = new Set(
      Array.from({ length: 30 }, (_, i) => {
        const w = clone(s.state) as GameStateT;
        if (w.phase.kind === 'night') w.phase.seed = i * 7919 + 1;
        return resolveNight(w).decisions.find((d) => d.key.kind === 'gossip_victim')?.default;
      }),
    );
    expect([...suggested].sort()).toEqual(['bo', 'cy', 'di', 'ed'].map(pid).sort());
    expect(s.decision('gossip_victim').options.map((o) => o.id)).toContain(pid('ann'));
  });
});
