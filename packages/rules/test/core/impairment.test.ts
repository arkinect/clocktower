// Who is drunk or poisoned: poison that lasts while its source works, poison an ability makes, shields, and causes.
import { describe, expect, it } from 'vitest';
import { roleId } from '@ct/protocol';
import { computeImpairment, defineRole, registerRole } from '../../src';
import { phaseMoment } from '../../src/model/state';
import { pid } from '../helpers/game';
import { scene, type Scene } from '../scenario';

const fake = (def: Parameters<typeof defineRole>[0]) => {
  const d = defineRole(def);
  registerRole(d);
  return d.id;
};
// A shield over everyone, held by a player or by the Storyteller.
const WARD = fake({
  id: roleId('i-ward'),
  name: 'Ward',
  type: 'townsfolk',
  abilityText: 'Nobody is drunk or poisoned.',
  ability: { shieldsFrom: () => true },
});
const FABLED_WARD = fake({
  id: roleId('i-fabled-ward'),
  name: 'Fabled Ward',
  type: 'fabled',
  abilityText: 'Nobody is drunk or poisoned.',
  ability: { shieldsFrom: () => true },
});
const SELF_WARD = fake({
  id: roleId('i-self-ward'),
  name: 'Self Ward',
  type: 'townsfolk',
  abilityText: 'You are sober and healthy.',
  ability: { shieldsFrom: (ctx, c) => c.target === ctx.holder },
});

const poison = (s: Scene, id: string) => s.g.st({ type: 'add_condition', target: pid(id), condition: 'poisoned' });
const causes = (s: Scene, id: string) => computeImpairment(s.state, phaseMoment(s.state))[pid(id)]?.causes;

describe('poison that lasts while its source works', () => {
  const drunkEmpath = () =>
    scene({ ann: 'philosopher', bo: 'imp', cy: 'poisoner', di: 'empath', ed: 'virgin' })
      .start()
      .submit({ ann: ['empath'] })
      .review()
      .dawn();

  it("the Philosopher's Empath is sober while the Philosopher is poisoned, or dead", () => {
    const s = drunkEmpath();
    expect(s.impaired('di')).toBe(true);
    poison(s, 'ann');
    expect(s.impaired('di')).toBe(false);
    const dead = drunkEmpath().kill('ann');
    expect(dead.impaired('di')).toBe(false);
  });
});

describe('poison an ability makes', () => {
  it('is not made by a No Dashii who is poisoned', () => {
    const s = scene({ ann: 'clockmaker', bo: 'no_dashii', cy: 'empath', di: 'poisoner', ed: 'butler' }).start();
    expect(s.impaired('cy')).toBe(true);
    poison(s, 'bo');
    expect(s.impaired('cy')).toBe(false);
  });

  it('is one cause, though it reaches a player twice', () => {
    // The Vigormortis kills both Minions beside the Empath, and both times poisons the Empath.
    const s = scene({ ann: 'm1', bo: 'empath', cy: 'm2', di: 'vigormortis', ed: 't3', fi: 't4', gu: 't5' })
      .start()
      .nextNight()
      .submit({ di: ['cy'] })
      .decide('vigormortis', 'bo')
      .dawn()
      .dusk()
      .submit({ di: ['ann'] })
      .decide('vigormortis', 'bo')
      .dawn();
    expect(s.state.conditions.filter((c) => c.target === pid('bo'))).toHaveLength(2);
    expect(causes(s, 'bo')).toEqual(['poisoned:Vigormortis']);
  });
});

describe('shields', () => {
  it('a shield over others works only while its holder is alive and neither drunk nor poisoned', () => {
    const s = scene({ ann: WARD, bo: 't1', cy: 'd1', di: 't2', ed: 't3' }).start();
    poison(s, 'bo');
    expect(s.impaired('bo')).toBe(false);
    poison(s, 'ann');
    expect(s.impaired('bo')).toBe(true);
    expect(s.impaired('ann')).toBe(false);
    const dead = scene({ ann: WARD, bo: 't1', cy: 'd1', di: 't2', ed: 't3' }).start().dawn().kill('ann');
    poison(dead, 'bo');
    expect(dead.impaired('bo')).toBe(true);
  });

  it("the Storyteller's shield works for everyone", () => {
    const s = scene({ ann: 't4', bo: 't1', cy: 'd1', di: 't2', ed: 't3' }, { extra: [FABLED_WARD] });
    s.g.st({ type: 'set_storyteller_characters', roleIds: [FABLED_WARD] });
    s.start();
    poison(s, 'bo');
    expect(s.impaired('bo')).toBe(false);
  });

  it('one shield is enough', () => {
    const s = scene({ ann: WARD, bo: SELF_WARD, cy: 'd1', di: 't2', ed: 't3' }).start();
    poison(s, 'di');
    expect(s.impaired('di')).toBe(false);
  });
});

describe('what counts as a malfunction', () => {
  it("is another character's poison, not the Storyteller's", () => {
    const s = scene({ ann: 'empath', bo: 'imp', cy: 'poisoner', di: 'butler', ed: 'virgin' }).start();
    poison(s, 'ann');
    s.review();
    expect(s.res.malfunctions.map((m) => m.cause)).toEqual([]);
    const by = scene({ ann: 'empath', bo: 'imp', cy: 'poisoner', di: 'butler', ed: 'virgin' })
      .start()
      .submit({ cy: ['ann'] })
      .review();
    expect(by.res.malfunctions.map((m) => m.cause)).toEqual(['poisoned:Poisoner']);
  });
});
