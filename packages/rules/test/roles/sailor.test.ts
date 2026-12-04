import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'sailor', bo: 't1', cy: 'imp', di: 't2', ed: 't3' };
describe('Sailor', () => {
  it("can't die at night", () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['bo'], cy: ['ann'] });
    s.decide('sailor', 'bo').dawn();
    expect(s.alive('ann')).toBe(true);
  });
  it("poisoned by another player's ability, dies, and that is logged as a malfunction", () => {
    const s = scene({ ...cast, bo: 'poisoner' })
      .start()
      .nextNight()
      .submit({ bo: ['ann'], ann: ['di'], cy: ['ann'] });
    s.decide('sailor', 'di').review();
    expect(s.res.malfunctions).toContainEqual(
      expect.objectContaining({ playerId: pid('ann'), detail: 'Sailor protection failed' }),
    );
    s.dawn();
    expect(s.alive('ann')).toBe(false);
  });
  it('dies when they are the drunk one', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['bo'], cy: ['ann'] });
    s.decide('sailor', 'ann').dawn();
    expect(s.alive('ann')).toBe(false);
  });
  it('choosing themselves makes them drunk with no decision', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['ann'] });
    expect(s.hasDecision('sailor')).toBe(false);
    s.dawn();
    expect(s.impaired('ann')).toBe(true);
  });
  it('making the Innkeeper drunk drops the Innkeeper question, and its saved answer waits for it', () => {
    const s = scene({ ann: 'sailor', bo: 'innkeeper', cy: 'imp', di: 't2', ed: 't3' })
      .start()
      .nextNight()
      .submit({ ann: ['bo'], bo: ['di', 'ed'], cy: ['di'] });
    const other = s
      .decide('sailor', 'ann')
      .decision('innkeeper')
      .options.find((o) => o.id !== s.decision('innkeeper').default);
    s.decide('innkeeper', other?.id as string).decide('sailor', 'bo');
    expect(s.res.decisions.map((d) => d.key.kind)).toEqual(['sailor']);
    s.decide('sailor', 'ann');
    expect(s.decision('innkeeper').chosen).toBe(other?.id);
    s.decide('sailor', 'bo');
    s.g.st({ type: 'publish_dawn' });
    expect(s.state.phase.kind).toBe('day');
  });
  it('dies to the Assassin, whose kill nothing stops', () => {
    const s = scene({ ...cast, di: 'assassin' })
      .start()
      .nextNight()
      .submit({ ann: ['bo'], di: ['ann'] })
      .decide('sailor', 'bo')
      .dawn();
    expect(s.alive('ann')).toBe(false);
  });
  it('whoever they made drunk stays drunk until dusk, even if the Sailor, or anyone else, becomes someone else that day', () => {
    for (const changed of ['ann', 'di']) {
      const s = scene(cast)
        .start()
        .submit({ ann: ['bo'] })
        .dawn();
      expect(s.impaired('bo')).toBe(true);
      s.g.st({ type: 'assign_character', playerId: pid(changed), roleId: 'empath' as never });
      expect(s.impaired('bo'), changed).toBe(true);
    }
  });
});
