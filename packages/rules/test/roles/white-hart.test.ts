// The homebrew White Hart and its jinxes.
import { describe, expect, it } from 'vitest';
import { roleId } from '@ct/protocol';
import { findRole } from '../../src';
import { deal } from '../../src/setup/deal';
import { setupChecklist, suggestDistribution } from '../../src/setup/rules';
import { makeRng } from '../../src/util/rng';
import { auto } from '../autoplay/lib';
import { pid, seated } from '../helpers/game';
import { DEMON, MINION, OUT, TOWN } from '../helpers/plain';
import { scene, ST } from '../scenario';

const HART = roleId('white_hart');
const HUNTSMAN = roleId('huntsman');
const DAMSEL = roleId('damsel');
const cast = { ann: 'white_hart', bo: 'm1', cy: 'imp', di: 'huntsman', ed: 't3', fi: 't1' };
const item = (s: { state: Parameters<typeof setupChecklist>[0] }, id: string) =>
  setupChecklist(s.state).find((c) => c.id === id);
const types = (roles: readonly (string | null)[]) =>
  ['townsfolk', 'outsider', 'minion', 'demon'].map((t) => roles.filter((r) => r && findRole(r)?.type === t).length);
const AUTO = { ann: 'imp', bo: 'm1', cy: 'huntsman', di: 't2', ed: 't3', flo: 't4', gus: 'white_hart' };
const hartRow = (s: ReturnType<typeof scene>) => s.dayActions().find((d) => d.roleId === 'white_hart');

describe('White Hart: setup', () => {
  it('all Minions learn one is in play, but not the Demon or the Marionette', () => {
    const s = scene({ ...cast, fi: 'marionette' }, { believed: { fi: 'empath' } }).start();
    const told = Object.keys(cast).filter((id) => s.inbox(id).includes('A White Hart is in play.'));
    expect(told).toEqual(['bo']);
    expect(s.g.view(pid('bo')).me.messages.find((m) => m.title === 'White Hart')?.kind).toBe('starting');
  });

  it('a Marionette who thinks they are the White Hart: nobody is told or asked, and no Huntsman is needed', () => {
    const s = scene(
      { ...cast, ann: 'marionette', di: 't2' },
      { believed: { ann: 'white_hart' }, extra: ['white_hart'] },
    );
    expect(setupChecklist(s.state).filter((c) => c.id.startsWith('requires:'))).toEqual([]);
    s.start();
    expect(s.inbox('bo')).not.toContain('A White Hart is in play.');
    s.dawn();
    expect(hartRow(s)).toBeUndefined();
  });

  it('a Demon who becomes a Minion on the first day learns it, as a Minion would have', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'poisoner' as never });
    expect(s.inbox('cy')).toContain('A White Hart is in play.');
    s.g.st({ type: 'assign_character', playerId: pid('ed'), roleId: 'scarlet_woman' as never });
    expect(s.inbox('ed')).not.toContain('A White Hart is in play.');
  });

  it('on a script with it, the Huntsman needs the White Hart or the Damsel', () => {
    const chars = { ann: 'huntsman', bo: 'imp', cy: 'empath', di: 'butler', ed: 'sailor' };
    const s = scene(chars, { extra: ['white_hart'] });
    expect(item(s, 'requires:huntsman:damsel')).toEqual({
      id: 'requires:huntsman:damsel',
      label: 'Huntsman needs the White Hart or the Damsel in play',
      done: false,
      blocking: true,
    });
    expect(s.g.tryAs(ST, { type: 'begin_first_night', force: false }).ok).toBe(false);
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: HART });
    expect(item(s, 'requires:huntsman:damsel')?.done).toBe(true);
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: DAMSEL });
    expect(item(s, 'requires:huntsman:damsel')?.done).toBe(true);
  });

  it('a real White Hart needs a real Huntsman, and someone who only thinks they are one brings nothing', () => {
    const drunk = scene(
      { ann: 'white_hart', bo: 'imp', cy: 'empath', di: 'drunk', ed: 'sailor' },
      { believed: { di: 'huntsman' } },
    );
    expect(item(drunk, 'requires:white_hart:huntsman')).toMatchObject({
      label: 'White Hart needs the Huntsman in play',
      done: false,
      blocking: true,
    });
    // A Drunk who thinks they are the Huntsman brings no White Hart.
    const chars = { ann: 'imp', bo: 'marionette', cy: 'empath', di: 'drunk', ed: 'sailor', fi: 'clockmaker' };
    const s = scene(chars, { believed: { bo: 'seamstress', di: 'huntsman' }, extra: ['white_hart'] });
    expect(setupChecklist(s.state).filter((c) => !c.done && c.id !== 'bluffs')).toEqual([]);
  });

  it('Jinx (Marionette & Huntsman): brings the Damsel when she is on the script, and never the White Hart', () => {
    const chars = { ann: 'imp', bo: 'marionette', cy: 'empath', di: 'butler', ed: 'sailor', fi: 'clockmaker' };
    const s = scene(chars, { believed: { bo: 'huntsman' }, extra: ['white_hart'] });
    expect(item(s, 'jinx:marionette:huntsman')).toMatchObject({ done: false, blocking: true });
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: HART });
    expect(item(s, 'jinx:marionette:huntsman')?.done).toBe(false);
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: DAMSEL });
    expect(item(s, 'jinx:marionette:huntsman')?.done).toBe(true);
    // With the White Hart on the script and not the Damsel, nothing is added.
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: 'butler' as never });
    s.g.st({ type: 'set_script', roleIds: s.state.script.filter((r) => r !== DAMSEL) });
    expect(item(s, 'jinx:marionette:huntsman')).toBeUndefined();
  });

  it('cannot be in play with the Damsel', () => {
    const s = scene({ ...cast, ed: 'damsel' });
    expect(item(s, 'white_hart:damsel')).toEqual({
      id: 'white_hart:damsel',
      label: 'The White Hart replaces the Damsel: they cannot both be in play',
      done: false,
      blocking: true,
    });
    expect(item(scene(cast), 'white_hart:damsel')).toBeUndefined();
  });

  it('a suggested distribution brings the Huntsman for the White Hart, and the White Hart into an Outsider seat', () => {
    const EIGHT = ['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gus', 'hal'];
    const script = [HUNTSMAN, ...TOWN.slice(0, 5), HART, DAMSEL, ...OUT.slice(0, 2), ...MINION, ...DEMON];
    const g = seated(EIGHT, script);
    let hunted = 0;
    for (let seed = 0; seed < 30; seed++) {
      const d = suggestDistribution(g.state, makeRng(seed));
      if ('error' in d) throw new Error(d.error);
      const roles = Object.values(d);
      if (roles.includes(HART)) expect(roles, `seed ${seed}`).toContain(HUNTSMAN);
      if (roles.includes(HUNTSMAN)) expect(roles.includes(HART) || roles.includes(DAMSEL), `seed ${seed}`).toBe(true);
      expect(roles.includes(HART) && roles.includes(DAMSEL), `seed ${seed}`).toBe(false);
      // In an Outsider's seat: the counts are those of the chart, 5 Townsfolk and 1 Outsider.
      expect(types(roles), `seed ${seed}`).toEqual([5, 1, 1, 1]);
      if (roles.includes(HUNTSMAN)) hunted++;
    }
    expect(hunted).toBeGreaterThan(0);
  });

  it("autoplay's deal pairs them the same way", () => {
    const script = [HUNTSMAN, ...TOWN.slice(0, 6), HART, DAMSEL, ...OUT.slice(0, 2), ...MINION, ...DEMON];
    let hunted = 0;
    for (let seed = 0; seed < 30; seed++) {
      const g = seated(['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gus', 'hal'], script);
      const dealt = deal(g.state, seed);
      if (!dealt) throw new Error(`seed ${seed}: no deal`);
      const roles = [...dealt.players.values()].map((p) => p.character);
      if (roles.includes(HART)) expect(roles, `seed ${seed}`).toContain(HUNTSMAN);
      if (roles.includes(HUNTSMAN)) expect(roles.includes(HART) || roles.includes(DAMSEL), `seed ${seed}`).toBe(true);
      expect(roles.includes(DAMSEL) && roles.includes(HART)).toBe(false);
      expect(types(roles), `seed ${seed}`).toEqual([5, 1, 1, 1]);
      if (roles.includes(HART)) hunted++;
    }
    expect(hunted).toBeGreaterThan(0);
  });
});

describe('White Hart: the Minions’ guess', () => {
  it('a right guess of the living White Hart offers evil the win, and the Grimoire says so', () => {
    const s = scene(cast).start().dawn();
    expect(hartRow(s)).toMatchObject({ title: 'White Hart (ann)', emptyLabel: 'No', order: 50, recorded: null });
    expect(hartRow(s)?.fields[0]?.options).toEqual(['yes']);
    expect(s.act('white_hart', 'guess', ['yes'])).toMatchObject({
      summary: 'The White Hart was guessed: the good team loses.',
      effective: true,
    });
    expect(s.winners()).toEqual(['evil']);
    expect(hartRow(s)?.recorded).toEqual(['yes']);
    const ann = s.g.grimoire().players.find((p) => p.name === 'ann');
    expect(ann?.abilities.find((a) => a.roleId === 'white_hart')?.summary).toEqual([
      'The White Hart was guessed: the good team loses.',
    ]);
  });

  it('a right guess of the dead White Hart, by a living or a dead Minion: evil wins', () => {
    const s = scene(cast).start().dawn().kill('ann');
    expect(s.act('white_hart', 'guess', ['yes']).effective).toBe(true);
    expect(s.winners()).toEqual(['evil']);
    const dead = scene(cast).start().dawn().kill('ann').kill('bo');
    expect(dead.act('white_hart', 'guess', ['yes']).effective).toBe(true);
  });

  it('a recorded guess is spent: it is not asked again', () => {
    const s = scene(cast).start().dawn();
    s.act('white_hart', 'guess', ['yes']);
    s.dusk().dawn();
    expect(hartRow(s)).toBeUndefined();
  });

  it('a poisoned White Hart guessed right: nothing happens, and the guess is spent', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'add_condition', target: pid('ann'), condition: 'poisoned' });
    expect(s.act('white_hart', 'guess', ['yes'])).toMatchObject({
      summary: 'The guess has no effect because the White Hart is drunk or poisoned.',
      effective: false,
    });
    expect(s.winners()).toEqual([]);
    s.dusk().dawn();
    expect(hartRow(s)).toBeUndefined();
  });

  it('a second Use the same day takes it back: no win, and the guess is not spent', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('white_hart', 'guess', [])).toMatchObject({ summary: 'Nothing to take back.', effective: false });
    s.act('white_hart', 'guess', ['yes']);
    expect(s.act('white_hart', 'guess', [])).toMatchObject({
      summary: 'Taken back: no Minion guessed the White Hart.',
      effective: true,
    });
    expect(s.winners()).toEqual([]);
    expect(hartRow(s)?.recorded).toBeNull();
  });

  it('autoplay: a Demon’s guess is a bluff and spends nothing; a Minion’s then wins', () => {
    const s = auto(AUTO).night();
    s.claim('white_hart', 'guess', 'ann', 'gus');
    expect(s.over).toBeUndefined();
    s.claim('white_hart', 'guess', 'bo', 'gus');
    expect(s.over).toBe('evil');
  });

  it('autoplay: a wrong guess spends it', () => {
    const s = auto(AUTO).night();
    s.claim('white_hart', 'guess', 'bo', 'di');
    s.claim('white_hart', 'guess', 'bo', 'gus');
    expect(s.over).toBeUndefined();
  });
});

describe('White Hart: the Huntsman', () => {
  it('may choose a dead player', () => {
    const s = scene(cast).start();
    s.submit({ di: [] }).dawn().kill('ann').dusk();
    const spec = s.specs('di').find((x) => x.roleId === 'huntsman');
    expect(spec?.fields[0]?.options).toContain(pid('ann'));
    expect(spec?.prompt).toMatch(/^Jinx \(Huntsman & White Hart\): /);
  });

  it('picks the dead White Hart: a dead, not-in-play Townsfolk, told, and a later guess does nothing', () => {
    const s = scene(cast).start();
    s.submit({ di: [] }).dawn().kill('ann').dusk();
    s.submit({ di: ['ann'] }).review();
    expect(s.decision('huntsman_new_role').title).toBe('Huntsman found the White Hart (ann): they become…');
    expect([HUNTSMAN, HART, 't-town-3', 't-town-1']).not.toContain(s.decision('huntsman_new_role').default);
    s.decide('huntsman_new_role', 'empath').dawn();
    expect(s.character('ann')).toBe('empath');
    expect(s.alive('ann')).toBe(false);
    expect(s.inbox('ann')).toContain('Your role is now Empath');
    expect(hartRow(s)).toBeUndefined();
    expect(s.specs('di')).toEqual([]);
  });

  it('on a White Hart script, a Huntsman who came with the Damsel finds her', () => {
    const s = scene({ ...cast, ann: 'damsel' }, { extra: ['white_hart'] }).start();
    s.submit({ di: ['ann'] })
      .decide('huntsman_new_role', 'empath')
      .dawn();
    expect(s.character('ann')).toBe('empath');
  });

  it('a sober Huntsman picks the poisoned White Hart: the change still happens', () => {
    const s = scene({ ...cast, bo: 'poisoner' }).start();
    s.submit({ bo: ['ann'], di: ['ann'] })
      .decide('huntsman_new_role', 'empath')
      .dawn();
    expect(s.character('ann')).toBe('empath');
  });

  it('a poisoned Huntsman picks the White Hart: nothing happens, and the use is spent', () => {
    const s = scene({ ...cast, bo: 'poisoner' }).start();
    s.submit({ bo: ['di'], di: ['ann'] }).review();
    expect(s.hasDecision('huntsman_new_role')).toBe(false);
    s.nextNight();
    expect(s.character('ann')).toBe('white_hart');
    expect(s.specs('di')).toEqual([]);
  });

  it('picks someone else: nothing happens, and the use is spent', () => {
    const s = scene(cast).start();
    s.submit({ di: ['ed'] });
    expect(s.hasDecision('huntsman_new_role')).toBe(false);
    s.nextNight();
    expect(s.character('ann')).toBe('white_hart');
    expect(s.specs('di')).toEqual([]);
  });

  it('a dead Huntsman cannot choose', () => {
    const s = scene(cast).start();
    s.submit({ di: [] }).dawn().kill('di').dusk();
    expect(s.specs('di')).toEqual([]);
  });

  it('a White Hart made during the game brings no Huntsman, and shares the spent guess', () => {
    const s = scene({ ...cast, di: 't2' })
      .start()
      .dawn();
    s.g.st({ type: 'add_condition', target: pid('ann'), condition: 'poisoned' });
    s.act('white_hart', 'guess', ['yes']);
    s.g.st({ type: 'assign_character', playerId: pid('ann'), roleId: 'empath' as never });
    s.g.st({ type: 'assign_character', playerId: pid('ed'), roleId: HART });
    expect(s.ids.map((id) => s.state.players.get(id)?.character)).not.toContain(HUNTSMAN);
    s.dusk().dawn();
    expect(hartRow(s)).toBeUndefined();
  });
});
