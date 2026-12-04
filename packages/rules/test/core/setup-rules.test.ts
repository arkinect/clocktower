// Setup rules read straight: the checklist's items, the warnings, the suggested deal and bluffs, and believed options.
import { describe, expect, it } from 'vitest';
import { roleId, type RoleId } from '@ct/protocol';
import { findRole } from '../../src';
import { makeRng } from '../../src/util/rng';
import {
  believedOptions,
  setupChecklist,
  setupWarnings,
  suggestBluffs,
  suggestDistribution,
} from '../../src/setup/rules';
import { pid, seated } from '../helpers/game';
import { DEMON, MINION, OUT, TOWN } from '../helpers/plain';
import { scene } from '../scenario';

const FIVE = ['ann', 'bo', 'cy', 'di', 'ed'];
const EIGHT = [...FIVE, 'fi', 'gus', 'hal'];
const HUNTSMAN = roleId('huntsman');
const DAMSEL = roleId('damsel');
const item = (s: { state: Parameters<typeof setupChecklist>[0] }, id: string) =>
  setupChecklist(s.state).find((c) => c.id === id);
const types = (roles: readonly RoleId[]) =>
  ['townsfolk', 'outsider', 'minion', 'demon'].map((t) => roles.filter((r) => findRole(r)?.type === t).length);
const deals = (g: ReturnType<typeof seated>, seeds: number) =>
  Array.from({ length: seeds }, (_, seed) => {
    const d = suggestDistribution(g.state, makeRng(seed));
    if ('error' in d) throw new Error(d.error);
    return Object.values(d);
  });

describe('the checklist', () => {
  it('asks for everyone seated, each with a character, and one Demon', () => {
    const g = seated(FIVE);
    g.as(null, { type: 'join', id: pid('fi'), name: 'fi', rolePreference: 'none', wantsStoryteller: false });
    g.st({ type: 'set_seating', order: FIVE.map(pid) });
    expect(setupChecklist(g.state).slice(0, 3)).toEqual([
      { id: 'seated', label: 'Seat everyone (1 unseated)', done: false, blocking: true },
      {
        id: 'roles',
        label: 'Assign a character to every seated player (5 left)',
        done: false,
        blocking: true,
      },
      { id: 'demon', label: 'Exactly one Demon is assigned', done: false, blocking: false },
    ]);
    g.st({ type: 'set_seating', order: [...FIVE, 'fi'].map(pid) });
    expect(item(g, 'seated')).toMatchObject({ label: 'Everyone is seated', done: true });
  });

  it('nobody seated is not everyone seated, nor everyone with a character', () => {
    const g = seated([]);
    expect(item(g, 'seated')).toMatchObject({ label: 'Everyone is seated', done: false });
    expect(item(g, 'roles')).toMatchObject({ label: 'Every seated player has a character', done: false });
  });

  it('counts the Demons only once everyone has a character', () => {
    const s = scene({ ann: 'd1', bo: 'd2', cy: 't1', di: 't2', ed: 't3' });
    expect(item(s, 'roles')).toMatchObject({ label: 'Every seated player has a character', done: true });
    expect(item(s, 'demon')).toMatchObject({ label: 'Exactly one Demon is assigned (2 assigned)', done: false });
    s.g.as(null, { type: 'join', id: pid('fi'), name: 'fi', rolePreference: 'none', wantsStoryteller: false });
    expect(item(s, 'roles')?.done).toBe(false);
    expect(item(s, 'demon')?.label).toBe('Exactly one Demon is assigned');
    const one = scene({ ann: 'd1', bo: 't4', cy: 't1', di: 't2', ed: 't3' });
    expect(item(one, 'demon')).toMatchObject({ label: 'Exactly one Demon is assigned', done: true });
  });

  it('a character that needs another in play says so, and blocks until it is', () => {
    const s = scene(
      { ann: 'huntsman', bo: 'imp', cy: 'empath', di: 'butler', ed: 'sailor' },
      { without: ['white_hart'] },
    );
    expect(item(s, 'requires:huntsman:damsel')).toEqual({
      id: 'requires:huntsman:damsel',
      label: 'Huntsman needs the Damsel in play',
      done: false,
      blocking: true,
    });
  });

  it('asks for three bluffs, good and not in play, unless the Demon comes with none', () => {
    const s = scene({ ann: 'imp', bo: 'poisoner', cy: 'empath', di: 'butler', ed: 'sailor' });
    expect(item(s, 'bluffs')).toEqual({
      id: 'bluffs',
      label: 'Choose 3 Demon bluffs (good roles not in play)',
      done: false,
      blocking: true,
    });
    s.g.st({ type: 'set_bluffs', roleIds: ['clockmaker', 'fisherman'] as never });
    expect(item(s, 'bluffs')?.done).toBe(false);
    s.g.st({ type: 'set_bluffs', roleIds: ['clockmaker', 'fisherman', 'gossip'] as never });
    expect(item(s, 'bluffs')?.done).toBe(true);
    s.g.st({ type: 'assign_character', playerId: pid('ed'), roleId: roleId('gossip') });
    expect(item(s, 'bluffs')?.done).toBe(false);
    const monsta = scene({ ann: 'lil_monsta', bo: 'poisoner', cy: 'empath', di: 'butler', ed: 'sailor' });
    expect(item(monsta, 'bluffs')).toBeUndefined();
  });
});

describe('the warnings', () => {
  it('a table over 15, or a script with no Demon', () => {
    const names = Array.from({ length: 16 }, (_, i) => `p${i}`);
    expect(setupWarnings(seated(names).state)).toContain('16 players seated: the normal range is 5 to 15.');
    expect(setupWarnings(seated(names.slice(0, 15)).state).join()).not.toContain('normal range');
    const g = seated(FIVE, [...TOWN, ...MINION]);
    expect(setupWarnings(g.state)).toContain('No Demon is enabled. The game cannot start.');
  });

  it('a script short of a type for the table', () => {
    const g = seated([...EIGHT, 'ivy', 'jo'], [...TOWN, ...OUT, MINION[0] as RoleId, ...DEMON]);
    expect(setupWarnings(g.state)).toContain('Only 1 minion roles enabled but 2 needed.');
  });

  it('types given out that differ from the target, once everyone has a character', () => {
    const chars = { ann: 'd1', bo: 't4', cy: 't1', di: 't2', ed: 't3' };
    expect(setupWarnings(scene(chars).state)).toContain('Assigned types (4/0/0/1) differ from target (3/0/1/1).');
    const s = scene(chars);
    s.g.as(null, { type: 'join', id: pid('fi'), name: 'fi', rolePreference: 'none', wantsStoryteller: false });
    expect(setupWarnings(s.state).join()).not.toContain('Assigned types');
    // Nobody seated is nobody given a character.
    expect(setupWarnings(seated([]).state).join()).not.toContain('Assigned types');
  });

  it('the Marionette away from the Demon', () => {
    const s = scene({ ann: 'imp', bo: 'empath', cy: 'marionette', di: 'sailor', ed: 't1' });
    expect(setupWarnings(s.state)).toContain('Marionette (cy) does not sit next to the Demon.');
  });

  it('the Marionette next to either of two Demons is next to the Demon', () => {
    const s = scene({ ann: 'imp', bo: 'marionette', cy: 'empath', di: 'sailor', ed: 'd1' });
    expect(setupWarnings(s.state).join()).not.toContain('does not sit next to');
  });
});

describe('the suggested deal', () => {
  it('needs seated players, and a Demon on the script', () => {
    expect(suggestDistribution(seated([]).state, makeRng(1))).toEqual({ error: 'Seat players first.' });
    expect(suggestDistribution(seated(FIVE, [...TOWN, ...MINION]).state, makeRng(1))).toEqual({
      error: 'No Demon is enabled.',
    });
  });

  it('draws the Demon at random from the script', () => {
    const demons = new Set(deals(seated(FIVE), 20).map((d) => d.find((r) => DEMON.includes(r))));
    expect(demons).toEqual(new Set(DEMON));
  });

  it('counts the Minions it drew: the Baron as the only Minion always brings two Outsiders', () => {
    const g = seated(FIVE.concat('fi', 'gus'), [...TOWN, ...OUT, roleId('baron'), ...DEMON]);
    for (const d of deals(g, 10)) expect(types(d)).toEqual([3, 2, 1, 1]);
  });

  it("counts a Townsfolk's rule only when the Townsfolk is drawn", () => {
    const g = seated(FIVE.concat('fi', 'gus'), [
      ...TOWN.slice(0, 6),
      roleId('balloonist'),
      ...OUT,
      ...MINION,
      ...DEMON,
    ]);
    const all = deals(g, 40);
    const balloonist = (d: RoleId[]) => d.includes(roleId('balloonist'));
    expect(all.filter(balloonist).every((d) => types(d)[1] === 1)).toBe(true);
    expect(all.filter((d) => !balloonist(d)).every((d) => types(d)[1] === 0)).toBe(true);
    expect(all.some((d) => !balloonist(d))).toBe(true);
    expect(all.some(balloonist)).toBe(true);
  });

  it('brings in what a drawn character needs, in a seat of its type', () => {
    const g = seated(EIGHT, [HUNTSMAN, ...TOWN.slice(0, 4), DAMSEL, ...OUT.slice(0, 2), ...MINION, ...DEMON]);
    for (const d of deals(g, 10)) {
      expect(d).toContain(HUNTSMAN);
      expect(d).toContain(DAMSEL);
      expect(types(d)).toEqual([5, 1, 1, 1]);
    }
  });

  it('with what it needs off the script, puts a spare Townsfolk in its place', () => {
    const g = seated(EIGHT, [HUNTSMAN, ...TOWN.slice(0, 5), ...OUT, ...MINION, ...DEMON]);
    for (const d of deals(g, 10)) {
      expect(d).not.toContain(HUNTSMAN);
      expect(types(d)).toEqual([5, 1, 1, 1]);
    }
    const short = seated(EIGHT, [HUNTSMAN, ...TOWN.slice(0, 4), ...OUT, ...MINION, ...DEMON]);
    expect(suggestDistribution(short.state, makeRng(1))).toEqual({
      error: 'Not enough enabled roles of each type for this player count.',
    });
  });
});

describe('characters that may not be dealt together', () => {
  it('never suggests the Vigormortis with the Scarlet Woman', () => {
    const vigormortis = roleId('vigormortis');
    const sw = roleId('scarlet_woman');
    const g = seated(EIGHT, [...TOWN, ...OUT, sw, ...MINION, vigormortis, ...DEMON]);
    const all = deals(g, 80);
    expect(all.some((d) => d.includes(vigormortis) && d.includes(sw))).toBe(false);
    // Both are drawn, each with something else.
    expect(all.some((d) => d.includes(vigormortis))).toBe(true);
    expect(all.some((d) => d.includes(sw))).toBe(true);
  });
});

describe('suggested bluffs', () => {
  it('three, Townsfolk first, then Outsiders', () => {
    const many = scene({ ann: 'imp', bo: 'poisoner', cy: 'empath', di: 'butler', ed: 'sailor' });
    const b = suggestBluffs(many.state, makeRng(1));
    expect(b.map((r) => findRole(r)?.type)).toEqual(['townsfolk', 'townsfolk', 'townsfolk']);
    const g = seated(FIVE, [...TOWN.slice(0, 4), ...OUT.slice(0, 2), ...MINION, ...DEMON]);
    const chars = [TOWN[0], TOWN[1], TOWN[2], MINION[0], DEMON[0]] as RoleId[];
    FIVE.forEach((n, i) => g.st({ type: 'assign_character', playerId: pid(n), roleId: chars[i] as RoleId }));
    const few = suggestBluffs(g.state, makeRng(1));
    expect(few[0]).toBe(TOWN[3]);
    expect(new Set(few.slice(1))).toEqual(new Set(OUT.slice(0, 2)));
  });
});

describe('believed options', () => {
  it("leave out what is in play and what others believe, but keep a player's own", () => {
    const s = scene(
      { ann: 'drunk', bo: 'marionette', cy: 'imp', di: 'empath', ed: 'sailor' },
      { believed: { ann: 'artist', bo: 'clockmaker' } },
    );
    const options = believedOptions(s.state, pid('ann'));
    expect(options).toContain('artist');
    expect(options).not.toContain('clockmaker');
    expect(options).not.toContain('empath');
    expect(believedOptions(s.state, pid('cy'))).toEqual([]);
  });
});
