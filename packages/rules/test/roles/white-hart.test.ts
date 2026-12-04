// The homebrew White Hart and its jinxes, as docs/white-hart.md sets them out (its acceptance tests among them).
import { describe, expect, it } from 'vitest';
import { roleId } from '@ct/protocol';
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
const hartRow = (s: ReturnType<typeof scene>) => s.dayActions().find((d) => d.roleId === 'white_hart');

describe('White Hart: setup', () => {
  it('all Minions learn one is in play, but not the Demon or the Marionette', () => {
    const s = scene({ ...cast, fi: 'marionette' }, { believed: { fi: 'empath' } }).start();
    const told = Object.keys(cast).filter((id) => s.inbox(id).includes('A White Hart is in play.'));
    expect(told).toEqual(['bo']);
    expect(s.g.view(pid('bo')).me.messages.find((m) => m.title === 'White Hart')?.kind).toBe('starting');
  });

  it('nobody learns it when only a Marionette thinks they are the White Hart', () => {
    const s = scene({ ...cast, ann: 'marionette' }, { believed: { ann: 'white_hart' } }).start();
    expect(s.inbox('bo')).not.toContain('A White Hart is in play.');
  });

  it('a Demon who becomes a Minion on the first day learns it, as a Minion would have', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'poisoner' as never });
    expect(s.inbox('cy')).toContain('A White Hart is in play.');
    s.g.st({ type: 'assign_character', playerId: pid('ed'), roleId: 'scarlet_woman' as never });
    expect(s.inbox('ed')).not.toContain('A White Hart is in play.');
  });

  it('stands in for the Damsel on its script: the Huntsman needs it instead', () => {
    const s = scene({ ann: 'huntsman', bo: 'imp', cy: 'empath', di: 'butler', ed: 'sailor' });
    expect(item(s, 'requires:huntsman:damsel')).toBeUndefined();
    expect(item(s, 'requires:huntsman:white_hart')).toEqual({
      id: 'requires:huntsman:white_hart',
      label: 'Huntsman needs the White Hart in play',
      done: false,
      blocking: true,
    });
    expect(s.g.tryAs(ST, { type: 'begin_first_night', force: false }).ok).toBe(false);
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: HART });
    expect(item(s, 'requires:huntsman:white_hart')?.done).toBe(true);
  });

  it('with no Huntsman, needs one: a Drunk who thinks they are the Huntsman will do', () => {
    const s = scene({ ann: 'white_hart', bo: 'imp', cy: 'empath', di: 'drunk', ed: 'sailor' });
    expect(item(s, 'requires:white_hart:huntsman')).toMatchObject({
      label: 'White Hart needs the Huntsman in play',
      done: false,
      blocking: true,
    });
    s.g.st({ type: 'set_believed', playerId: pid('di'), roleId: HUNTSMAN });
    expect(item(s, 'requires:white_hart:huntsman')?.done).toBe(true);
    expect(s.state.players.get(pid('di'))?.character).toBe('drunk');
  });

  it('Jinx (Huntsman & White Hart): a Drunk who thinks they are the Huntsman brings the White Hart', () => {
    const chars = { ann: 'empath', bo: 'imp', cy: 'clockmaker', di: 'drunk', ed: 'sailor' };
    const s = scene(chars, { believed: { di: 'huntsman' } });
    const row = () => item(s, 'jinx:huntsman:white_hart');
    expect(row()).toEqual({
      id: 'jinx:huntsman:white_hart',
      label: 'Jinx (Huntsman & White Hart): di thinks they are the Huntsman, so the White Hart must be in play',
      done: false,
      blocking: true,
    });
    s.g.st({ type: 'assign_character', playerId: pid('ann'), roleId: HART });
    expect(row()?.done).toBe(true);
    // Off a White Hart script the jinx asks nothing.
    const off = scene(chars, { believed: { di: 'huntsman' }, without: ['white_hart'] });
    expect(item(off, 'jinx:huntsman:white_hart')).toBeUndefined();
  });

  it('Jinx (Marionette & White Hart): the Marionette who thinks they are the Huntsman brings the White Hart', () => {
    const chars = { ann: 'imp', bo: 'marionette', cy: 'empath', di: 'butler', ed: 'sailor', fi: 'clockmaker' };
    const s = scene(chars, { believed: { bo: 'huntsman' } });
    const row = () => item(s, 'jinx:marionette:white_hart');
    expect(row()).toMatchObject({ done: false, blocking: true });
    expect(row()?.label).toMatch(/^Jinx \(Marionette & White Hart\): /);
    // Its own jinx asks, not the Damsel's, and not the Drunk's.
    expect(item(s, 'jinx:marionette:huntsman')).toBeUndefined();
    expect(item(s, 'jinx:huntsman:white_hart')).toBeUndefined();
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: HART });
    expect(row()?.done).toBe(true);
    const off = scene(chars, { believed: { bo: 'huntsman' }, without: ['white_hart'] });
    expect(item(off, 'jinx:marionette:white_hart')).toBeUndefined();
    expect(item(off, 'jinx:marionette:huntsman')).toBeDefined();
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

  it('a suggested distribution has the White Hart exactly when it has the Huntsman, in a seat of its type', () => {
    const EIGHT = ['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gus', 'hal'];
    const script = [HUNTSMAN, ...TOWN.slice(0, 5), HART, DAMSEL, ...OUT.slice(0, 2), ...MINION, ...DEMON];
    const g = seated(EIGHT, script);
    let hunted = 0;
    for (let seed = 0; seed < 30; seed++) {
      const d = suggestDistribution(g.state, makeRng(seed));
      if ('error' in d) throw new Error(d.error);
      const roles = Object.values(d);
      expect(roles.includes(HUNTSMAN), `seed ${seed}`).toBe(roles.includes(HART));
      expect(roles.includes(HART) && roles.includes(DAMSEL), `seed ${seed}`).toBe(false);
      if (roles.includes(HUNTSMAN)) hunted++;
    }
    expect(hunted).toBeGreaterThan(0);
  });

  it("autoplay's deal pairs them too", () => {
    const script = [HUNTSMAN, ...TOWN.slice(0, 6), HART, DAMSEL, ...OUT.slice(0, 2), ...MINION, ...DEMON];
    let hunted = 0;
    for (let seed = 0; seed < 30; seed++) {
      const g = seated(['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gus', 'hal'], script);
      const dealt = deal(g.state, seed);
      if (!dealt) throw new Error(`seed ${seed}: no deal`);
      const roles = [...dealt.players.values()].map((p) => p.character);
      const believed = [...dealt.setup.bag.values()];
      expect(roles.includes(HUNTSMAN) || believed.includes(HUNTSMAN), `seed ${seed}`).toBe(roles.includes(HART));
      expect(roles.includes(DAMSEL) && roles.includes(HART)).toBe(false);
      if (roles.includes(HART)) hunted++;
    }
    expect(hunted).toBeGreaterThan(0);
  });
});

describe('White Hart: the Minions’ guess', () => {
  it('a living Minion guesses the living White Hart: evil wins', () => {
    const s = scene(cast).start().dawn();
    expect(hartRow(s)).toMatchObject({ title: 'White Hart (ann)', order: 50, recorded: null });
    expect(hartRow(s)?.fields.map((f) => f.options)).toEqual([[pid('bo')], s.ids]);
    expect(s.act('white_hart', 'guess', ['bo', 'ann'])).toMatchObject({
      summary: 'bo guessed the White Hart: the good team loses.',
      effective: true,
    });
    expect(s.winners()).toEqual(['evil']);
    expect(hartRow(s)?.recorded).toEqual([pid('bo'), pid('ann')]);
    const ann = s.g.grimoire().players.find((p) => p.name === 'ann');
    expect(ann?.abilities.find((a) => a.roleId === 'white_hart')?.summary).toEqual([
      'bo guessed the White Hart: the good team loses.',
    ]);
  });

  it('a living Minion guesses the dead White Hart: evil wins', () => {
    const s = scene(cast).start().dawn().kill('ann');
    expect(s.act('white_hart', 'guess', ['bo', 'ann']).effective).toBe(true);
    expect(s.winners()).toEqual(['evil']);
  });

  it('a dead Minion guesses the dead White Hart: evil wins', () => {
    const s = scene(cast).start().dawn().kill('ann').kill('bo');
    // A dead Minion is still offered as the guesser.
    expect(hartRow(s)?.fields[0]?.options).toEqual([pid('bo')]);
    expect(s.act('white_hart', 'guess', ['bo', 'ann']).effective).toBe(true);
    expect(s.winners()).toEqual(['evil']);
  });

  it('a wrong guess sets Guess Used, and a later right guess by another Minion does nothing', () => {
    const s = scene({ ...cast, fi: 'poisoner' })
      .start()
      .dawn();
    expect(s.act('white_hart', 'guess', ['bo', 'ed'])).toMatchObject({
      summary: 'ed is not the White Hart: the guess is used up.',
      effective: false,
    });
    expect(s.state.abilities.get(hartRow(s)!.abilityId as never)?.used).toBe(true);
    s.dusk().dawn();
    expect(hartRow(s)).toBeUndefined();
    expect(s.winners()).toEqual([]);
  });

  it('a poisoned White Hart guessed right: nothing happens, and the guess is used up', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'add_condition', target: pid('ann'), condition: 'poisoned' });
    expect(s.act('white_hart', 'guess', ['bo', 'ann'])).toMatchObject({
      summary: 'The White Hart is drunk or poisoned: the guess has no effect and is used up.',
      effective: false,
    });
    expect(s.winners()).toEqual([]);
    s.dusk().dawn();
    expect(hartRow(s)).toBeUndefined();
  });

  it('a second Use the same day takes it back: no win, and the guess is not spent', () => {
    const s = scene(cast).start().dawn();
    s.act('white_hart', 'guess', ['bo', 'ann']);
    expect(s.act('white_hart', 'guess', [])).toMatchObject({
      summary: 'Taken back: no Minion guessed.',
      effective: true,
    });
    expect(s.winners()).toEqual([]);
    expect(hartRow(s)?.recorded).toBeNull();
    // A wrong one taken back is not spent either.
    s.act('white_hart', 'guess', ['bo', 'ed']);
    s.act('white_hart', 'guess', []);
    s.dusk().dawn();
    expect(hartRow(s)).toBeDefined();
    expect(s.act('white_hart', 'guess', [])).toMatchObject({ summary: 'Nothing to take back.', effective: false });
  });

  it('is not asked while nobody is the White Hart, nor when only a Marionette thinks it', () => {
    const s = scene({ ...cast, ann: 'marionette', bo: 't2' }, { believed: { ann: 'white_hart' } })
      .start()
      .dawn();
    expect(hartRow(s)).toBeUndefined();
  });

  it('autoplay: a Demon’s guess is a bluff and spends nothing; a Minion’s then wins', () => {
    const base = { ann: 'imp', bo: 'm1', cy: 'huntsman', di: 't2', ed: 't3', flo: 't4', gus: 'white_hart' };
    const s = auto(base).night();
    s.claim('white_hart', 'guess', 'ann', 'gus');
    expect(s.over).toBeUndefined();
    s.claim('white_hart', 'guess', 'bo', 'gus');
    expect(s.over).toBe('evil');
  });

  it('autoplay: a wrong guess spends it', () => {
    const base = { ann: 'imp', bo: 'm1', cy: 'huntsman', di: 't2', ed: 't3', flo: 't4', gus: 'white_hart' };
    const s = auto(base).night();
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
    s.act('white_hart', 'guess', ['bo', 'ed']);
    s.g.st({ type: 'assign_character', playerId: pid('ann'), roleId: 'empath' as never });
    s.g.st({ type: 'assign_character', playerId: pid('ed'), roleId: HART });
    expect(s.ids.map((id) => s.state.players.get(id)?.character)).not.toContain(HUNTSMAN);
    s.dusk().dawn();
    expect(hartRow(s)).toBeUndefined();
  });
});
