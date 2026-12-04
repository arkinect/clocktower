// The game as rules read it: unknown players, who holds what, duplicates the script allows, and the Demon's votes.
import { describe, expect, it } from 'vitest';
import { roleId, type RoleId } from '@ct/protocol';
import { defineRole, registerRole } from '../../src';
import { Reader } from '../../src/derive/reader';
import { bluffCandidates } from '../../src/setup/rules';
import { phaseMoment, SETUP_MOMENT, type AbilityInstance as Instance, type GameState } from '../../src/model/state';
import { pid } from '../helpers/game';
import { TRAVELLER } from '../helpers/plain';
import { scene, type Scene } from '../scenario';

const reader = (s: Scene) => new Reader(s.state, phaseMoment(s.state));
const fake = (id: string, rule: 'self' | 'good') => {
  const d = defineRole({
    id: roleId(id),
    name: id,
    type: 'townsfolk',
    abilityText: 'Duplicates.',
    setupRules: { duplicates: rule },
  });
  registerRole(d);
  return d.id;
};
const SAME = fake('r-same', 'self');
const GOOD = fake('r-good', 'good');

describe('an id that is no player', () => {
  it('is nobody: not alive, no character, good, and no player to read', () => {
    const r = reader(scene({ ann: 'imp', bo: 't1', cy: 't2', di: 't3', ed: 'm1' }));
    const zz = pid('zz');
    expect(r.isAlive(zz)).toBe(false);
    expect(r.name(zz)).toBe('(nobody)');
    expect(r.character(zz)).toBeNull();
    expect(r.alignmentOf(zz)).toBe('good');
    expect(() => r.player(zz)).toThrow(`No player ${zz}`);
  });
});

describe('who holds what', () => {
  it("a player's abilities are their own, and each is found by its character", () => {
    const s = scene({ ann: 'imp', bo: 'empath', cy: 'empath', di: 't3', ed: 'm1' });
    const r = reader(s);
    expect(r.abilitiesOf(pid('bo')).map((a) => a.roleId)).toEqual(['empath']);
    expect(r.abilityOf(pid('bo'), roleId('empath'))?.holder).toEqual({ kind: 'player', id: pid('bo') });
    expect(r.abilityOf(pid('bo'), roleId('imp'))).toBeUndefined();
    expect(r.hasAbility(pid('bo'), roleId('empath'))).toBe(true);
    expect(r.hasAbility(pid('ann'), roleId('empath'))).toBe(false);
    expect(r.playersWith(roleId('empath'))).toEqual([pid('bo'), pid('cy')]);
  });

  it('what a player was told they are is in play for the bluffs', () => {
    const s = scene({ ann: 'imp', bo: 'drunk', cy: 'empath', di: 't3', ed: 'm1' }, { believed: { bo: 'artist' } });
    expect(reader(s).believedInPlay).toEqual(['artist']);
    expect(bluffCandidates(s.state)).not.toContain('artist');
  });
});

describe('characters several players may hold', () => {
  const on = (extra: RoleId[]) => reader(scene({ ann: 'imp', bo: 't1', cy: 't2', di: 't3', ed: 'm1' }, { extra }));

  it('a rule for itself lets only itself repeat', () => {
    const r = on([SAME]);
    expect(r.mayDuplicate(SAME)).toBe(true);
    expect(r.mayDuplicate(roleId('empath'))).toBe(false);
  });

  it('a rule for the good lets any good player character repeat, not an evil one or a Traveller', () => {
    const r = on([GOOD, ...TRAVELLER]);
    expect(r.mayDuplicate(roleId('empath'))).toBe(true);
    expect(r.mayDuplicate(roleId('imp'))).toBe(false);
    expect(r.mayDuplicate(TRAVELLER[0] as RoleId)).toBe(false);
  });

  it('applies only from the script', () => {
    const s = scene({ ann: 'imp', bo: 't1', cy: 't2', di: 't3', ed: 'm1' });
    expect(new Reader(s.state, SETUP_MOMENT).mayDuplicate(SAME)).toBe(false);
  });
});

describe('whether the Demon voted', () => {
  const withVotes = (votes: { day: number; demon: boolean | null }[]) => {
    const s = scene({ ann: 'imp', bo: 't1', cy: 't2', di: 't3', ed: 'm1' });
    const base = s.state;
    const nominations = votes.map((v, i) => ({
      id: i,
      day: v.day,
      nominator: pid('bo'),
      nominee: pid('cy'),
      lines: [],
      vote: v.demon === null ? null : { voters: [], spent: [], needed: 3, demon: v.demon },
    }));
    const autoplay = { ...(base.autoplay ?? {}), nominations } as unknown as GameState['autoplay'];
    return new Reader({ ...base, autoplay }, SETUP_MOMENT);
  };

  it('is asked of one day: any vote that day, and none on others', () => {
    const r = withVotes([
      { day: 1, demon: true },
      { day: 2, demon: false },
      { day: 2, demon: true },
      { day: 3, demon: false },
      // A nomination not yet voted on.
      { day: 4, demon: null },
    ]);
    expect([1, 2, 3, 4].map(r.demonVoted)).toEqual([true, true, false, false]);
  });
});

describe('a setup value', () => {
  it('is the latest any holder of the role stored, passing over a holder with none', () => {
    const s = scene({ ann: 'imp', bo: 'fortune_teller', cy: 't2', di: 't3', ed: 'm1' });
    const ft = s.ability('fortune_teller');
    const first = s.state.abilities.get(ft) as Instance;
    const later = { ...first, id: 'later', state: {} } as Instance;
    const abilities = new Map([
      [ft, { ...first, state: { setup: { herring: 'cy' } } }],
      ['later', later],
    ]) as GameState['abilities'];
    const r = new Reader({ ...s.state, abilities }, SETUP_MOMENT);
    expect(r.setupValue(roleId('fortune_teller'), 'herring')).toBe('cy');
    expect(r.setupValue(roleId('fortune_teller'), 'other')).toBeNull();
  });
});
