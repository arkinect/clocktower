import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'fortune_teller', bo: 't1', cy: 'd1', di: 't2', ed: 'poisoner' };
const asks = (...pair: string[]) =>
  scene(cast, { fields: { fortune_teller: { herring: 'di' } } })
    .start()
    .submit({ ann: pair });
describe('Fortune Teller', () => {
  it('sees a Demon, reads the red herring as one, and sees none otherwise', () => {
    expect(asks('cy', 'bo').truth('ann')).toEqual(['cy and bo: Yes, one of them is a Demon.']);
    expect(asks('di', 'bo').truth('ann')).toEqual(['di and bo: Yes, one of them is a Demon.']);
    expect(asks('bo', 'ed').truth('ann')).toEqual(['bo and ed: No, neither is a Demon.']);
  });
  it('impaired, they are given the opposite', () => {
    const s = asks('bo', 'ed').submit({ ed: ['ann'] });
    expect(s.truth('ann')[0]).toMatch(/No/);
    expect(s.row('ann').suggested[0]).toMatch(/Yes/);
  });
  it('the setup checklist blocks until a good player is the red herring', () => {
    const s = scene(cast);
    const item = () => s.g.grimoire().setup.checklist.find((c) => c.id === 'red_herring');
    expect(item()).toMatchObject({ done: false, blocking: true });
    const field = s.g.grimoire().setup.fields.find((f) => f.field === 'herring');
    expect(field?.options.map((o) => o.id)).toEqual(['ann', 'bo', 'di'].map(pid));
    s.g.st({ type: 'set_setup_field', abilityId: s.ability('fortune_teller'), field: 'herring', value: pid('di') });
    expect(item()?.done).toBe(true);
    // No longer good: not done.
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: 't-minion-1' as never });
    expect(item()?.done).toBe(false);
  });
  it('a Drunk who thinks they are the Fortune Teller does not hold up setup', () => {
    const s = scene({ ...cast, ann: 'drunk' }, { believed: { ann: 'fortune_teller' } });
    expect(s.g.grimoire().setup.checklist.find((c) => c.id === 'red_herring')).toBeUndefined();
  });
  it('the suggested red herring is a good player whose character neither registers falsely nor is only believed', () => {
    const s = scene(
      { ann: 'fortune_teller', bo: 'recluse', cy: 'imp', di: 'drunk', ed: 'poisoner', fi: 't1' },
      {
        believed: { di: 'empath' },
      },
    );
    const field = { type: 'suggest_setup_field', abilityId: s.ability('fortune_teller'), field: 'herring' } as const;
    for (let seed = 1; seed <= 12; seed++) {
      s.g.seed = seed;
      s.g.st(field);
      const herring = (s.state.abilities.get(s.ability('fortune_teller'))?.state as { setup: { herring: string } })
        .setup.herring;
      expect(herring, `seed ${seed}`).toBe(pid('fi'));
    }
    s.g.st({ type: 'assign_character', playerId: pid('fi'), roleId: 't-minion-1' as never });
    expect(s.g.rejected(pid('st'), field)).toBe('Nothing to suggest.');
  });
});
