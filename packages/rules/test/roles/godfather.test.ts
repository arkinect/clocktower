import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';

const cast = { ann: 'godfather', bo: 'recluse', cy: 'imp', di: 'zealot', ed: 't2' };
const opts = { fields: { godfather: { outsiders: '+1' } } };
describe('Godfather', () => {
  it('learns the Outsiders', () => {
    const s = scene(cast, opts).start();
    expect(s.truth('ann')).toEqual(['Outsiders in play: Recluse, Zealot']);
  });
  it('may hide the Recluse', () => {
    const s = scene(cast, opts).start().decide('godfather_recluse', 'hide');
    expect(s.truth('ann')).toEqual(['Outsiders in play: Zealot']);
  });
  it('kills after an Outsider died today', () => {
    const s = scene(cast, opts).start().dawn();
    s.execute('di')
      .dusk()
      .submit({ ann: ['ed'] })
      .dawn();
    expect(s.alive('ed')).toBe(false);
  });
  it('sleeps otherwise, unless the Storyteller says so; they can still submit, which records nothing', () => {
    const s = scene(cast, opts).start().nextNight();
    expect(s.specs('ann')).toEqual([]);
    s.g.as(s.ids[0] as never, { type: 'submit_night', actions: {} });
    expect(s.decision('godfather_trigger').default).toBe('no');
  });
  it("as Lil' Monsta's Minion, learns the Outsiders the night after becoming the Godfather", () => {
    const s = scene(
      { ann: 'lil_monsta', bo: 'damsel', cy: 'poisoner', di: 'recluse', ed: 't3', fi: 't4', gu: 't5' },
      { fields: { lil_monsta: { minion: 'godfather' } } },
    )
      .start()
      .dawn();
    expect(s.character('ann')).toBe('godfather');
    expect(s.inbox('ann')).toContain('A Damsel is in play.');
    expect(s.inbox('ann').join(' ')).not.toMatch(/Outsiders in play/);
    s.dusk().submit({ ann: ['ann'] });
    expect(s.truth('ann')).toEqual(['Outsiders in play: Damsel, Recluse']);
    s.decide('lil_monsta', 'none').dawn();
    expect(s.inbox('ann')).toContain('Outsiders in play: Damsel, Recluse');
    // Once only.
    s.dusk().submit({ ann: ['ann'] });
    expect(s.hasDecision('godfather_recluse')).toBe(false);
  });
  it('changes the Outsider count by the setup field', () => {
    const s = scene({ ...cast, bo: 't1', di: 't3' }, opts);
    expect(s.g.grimoire().setup.counts.target).toEqual([2, 1, 1, 1]);
  });
});
