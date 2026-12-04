import { describe, expect, it } from 'vitest';
import { roleId } from '@ct/protocol';
import { targetCounts } from '../../src/setup/rules';
import { pid, seated } from '../helpers/game';

const NAMES = ['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gus'];
import { scene } from '../scenario';

const cast = { ann: 'vigormortis', bo: 'empath', cy: 'poisoner', di: 'oracle', ed: 't3', fi: 't4', gu: 't5' };
describe('Vigormortis', () => {
  it('turns an Outsider into a Townsfolk at setup, only when there is one, and after the other rules', () => {
    const counts = (n: number, roles: string[]) =>
      targetCounts(
        seated(NAMES.slice(0, n)).state,
        n,
        roles.map((r) => roleId(r)),
      ).counts;
    expect(counts(6, ['vigormortis'])).toEqual([4, 0, 1, 1]);
    // No Outsider to take away: the chart stands.
    expect(counts(5, ['vigormortis'])).toEqual([3, 0, 1, 1]);
    expect(counts(7, ['vigormortis'])).toEqual([5, 0, 1, 1]);
    // The Baron's two come first, wherever the Vigormortis is in the list.
    expect(counts(5, ['vigormortis', 'baron'])).toEqual([2, 1, 1, 1]);
    expect(counts(5, ['baron', 'vigormortis'])).toEqual([2, 1, 1, 1]);
    // The Godfather's choice comes after it: +1 is an Outsider the Vigormortis had none of to take.
    expect(counts(7, ['vigormortis', 'godfather'])).toEqual([4, 1, 1, 1]);
  });
  it('a killed Minion keeps their ability and poisons a Townsfolk neighbour', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['cy'], cy: ['ed'] })
      .decide('vigormortis', 'bo')
      .dawn();
    expect(s.alive('cy')).toBe(false);
    expect(s.impaired('bo')).toBe(true);
    s.dusk();
    expect(s.specs('cy')).toHaveLength(1);
  });
  it('the poison ends with the Vigormortis', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['cy'], cy: ['ed'] })
      .decide('vigormortis', 'bo')
      .dawn();
    s.execute('ann').dusk();
    expect(s.impaired('bo')).toBe(false);
  });
  it('a Minion already dead is no kill: they keep nothing and nobody is poisoned', () => {
    const s = scene(cast)
      .start()
      .dawn()
      .kill('cy')
      .dusk()
      .submit({ ann: ['cy'] })
      .review();
    expect(s.res.deaths).toEqual([]);
    expect(s.hasDecision('vigormortis')).toBe(false);
    expect(s.res.actors.find((a) => a.roleId === 'vigormortis')?.outcome).toBe('cy is already dead');
    s.dawn().dusk();
    expect(s.specs('cy')).toEqual([]);
  });
  it('a killed Townsfolk gets nothing', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['bo'] })
      .dawn();
    expect(s.alive('bo')).toBe(false);
    expect(s.state.conditions.filter((c) => c.type === 'poisoned')).toEqual([]);
  });
  it('ruling: the Scarlet Woman who takes over keeps the last poison and the kept ability', () => {
    const s = scene({ ...cast, di: 'scarlet_woman' })
      .start()
      .nextNight();
    s.submit({ ann: ['cy'], cy: ['ed'] })
      .decide('vigormortis', 'bo')
      .dawn();
    expect(s.impaired('bo')).toBe(true);
    s.execute('ann').dusk();
    expect(s.character('di')).toBe('vigormortis');
    expect(s.impaired('bo')).toBe(true);
    expect(s.specs('cy')).toHaveLength(1);
  });
  it('the Demon who takes over keeps only what the last Demon caused', () => {
    const s = scene({ ...cast, di: 'scarlet_woman', fi: 'mayor', gu: 'philosopher' })
      .start()
      .submit({ gu: ['mayor'] })
      .nextNight()
      .submit({ ann: ['cy'], cy: ['ed'] })
      .decide('vigormortis', 'bo')
      .dawn();
    expect(s.impaired('fi')).toBe(true);
    s.execute('ann').dusk();
    expect(s.character('di')).toBe('vigormortis');
    // The Mayor is drunk by the Philosopher's ability, which is not the Demon's: it ends with the Philosopher.
    s.kill('gu');
    expect(s.impaired('fi')).toBe(false);
    expect(s.impaired('bo')).toBe(true);
  });
  it('the poisoned neighbour is either closest Townsfolk, alive or dead', () => {
    const s = scene({ ann: 'vigormortis', bo: 'empath', cy: 'poisoner', di: 'butler', ed: 'sailor', fi: 'oracle' })
      .start()
      .dawn()
      .kill('bo')
      .dusk()
      .submit({ ann: ['cy'] })
      .review();
    expect(s.decision('vigormortis').options.map((o) => o.id)).toEqual([pid('bo'), pid('ed')]);
  });
});
