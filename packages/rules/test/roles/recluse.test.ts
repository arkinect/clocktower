import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';

const cast = { ann: 'empath', bo: 'recluse', cy: 't1', di: 'd1', ed: 't2' };
describe('Recluse', () => {
  it('registers truthfully by default', () => {
    expect(scene(cast).start().truth('ann')).toEqual(['0 of your alive neighbours are evil.']);
  });
  it('can register evil to one asker, which counts as a malfunction', () => {
    const s = scene(cast).start().review();
    const d = s.res.decisions.find((x) => x.key.kind === 'registration');
    s.g.st({ type: 'decide', key: d!.key, option: 'minion' });
    expect(s.truth('ann')).toEqual(['1 of your alive neighbours is evil.']);
    expect(s.res.malfunctions.map((m) => m.cause)).toContain('recluse');
  });
  it('can register as an evil character to someone who learns characters', () => {
    const s = scene({ ann: 'ravenkeeper', bo: 'recluse', cy: 'imp', di: 't2', ed: 't3' })
      .start()
      .nextNight()
      .submit({ cy: ['ann'] })
      .review();
    s.answer('ann', ['bo']);
    expect(s.truth('ann')).toEqual(['bo is the Recluse.']);
    // The truth first, then every Minion and Demon on the script.
    const options = s.decision('registration').options;
    expect(options[0]).toEqual({ id: 'truthful', label: 'Truthfully (Recluse)' });
    expect(options.map((o) => o.id)).toEqual(expect.arrayContaining(['poisoner', 'scarlet_woman', 'imp']));
    s.decide('registration', 'imp');
    expect(s.truth('ann')).toEqual(['bo is the Imp.']);
    expect(s.res.malfunctions.map((m) => m.cause)).toContain('recluse');
  });
  it('a poisoned Recluse asks nothing', () => {
    const s = scene({ ...cast, cy: 'poisoner' })
      .start()
      .submit({ cy: ['bo'] });
    expect(s.res.decisions.some((x) => x.key.kind === 'registration')).toBe(false);
  });
  it('a Marionette who only thinks she is the Recluse registers as what she is, with nothing to decide', () => {
    const s = scene({ ...cast, bo: 'marionette', cy: 'imp', di: 't1' }, { believed: { bo: 'recluse' } })
      .start()
      .review();
    expect(s.res.decisions.some((x) => x.key.kind === 'registration')).toBe(false);
    expect(s.truth('ann')).toEqual(['1 of your alive neighbours is evil.']);
  });
});
