// The homebrew White Hart and its jinxes.
import { describe, expect, it } from 'vitest';
import { roleId } from '@ct/protocol';
import { allRoles, findRole } from '../../src';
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

  it('replaces the Damsel on the script: the one listed last stays', () => {
    const g = seated(['ann'], [DAMSEL, HUNTSMAN, HART]);
    expect(g.state.script).toEqual([HUNTSMAN, HART]);
    g.st({ type: 'set_script', roleIds: [...g.state.script, DAMSEL] });
    expect(g.state.script).toEqual([HUNTSMAN, DAMSEL]);
    // "All roles" lists them in sheet order, the Damsel last: the official game.
    g.st({ type: 'set_script', roleIds: allRoles().map((r) => r.id) });
    expect(g.state.script).toContain(DAMSEL);
    expect(g.state.script).not.toContain(HART);
  });

  it('the Huntsman needs it in play, in place of the Damsel', () => {
    const chars = { ann: 'huntsman', bo: 'imp', cy: 'empath', di: 'butler', ed: 'sailor' };
    const s = scene(chars, { extra: ['white_hart'] });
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
    // A Drunk or a Marionette who thinks they are the Huntsman brings no White Hart (nor the Marionette's Damsel, who
    // is off the script).
    const chars = { ann: 'imp', bo: 'marionette', cy: 'empath', di: 'drunk', ed: 'sailor', fi: 'clockmaker' };
    for (const believed of [
      { bo: 'huntsman', di: 'seamstress' },
      { bo: 'seamstress', di: 'huntsman' },
    ]) {
      const s = scene(chars, { believed, extra: ['white_hart'] });
      expect(setupChecklist(s.state).filter((c) => !c.done && c.id !== 'bluffs')).toEqual([]);
    }
  });

  it('a suggested distribution has the White Hart exactly when it has the Huntsman, in an Outsider seat', () => {
    const EIGHT = ['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gus', 'hal'];
    const script = [HUNTSMAN, ...TOWN.slice(0, 5), HART, ...OUT.slice(0, 2), ...MINION, ...DEMON];
    const g = seated(EIGHT, script);
    let hunted = 0;
    for (let seed = 0; seed < 30; seed++) {
      const d = suggestDistribution(g.state, makeRng(seed));
      if ('error' in d) throw new Error(d.error);
      const roles = Object.values(d);
      if (roles.includes(HART)) expect(roles, `seed ${seed}`).toContain(HUNTSMAN);
      expect(roles.includes(HUNTSMAN), `seed ${seed}`).toBe(roles.includes(HART));
      // In an Outsider's seat: the counts are those of the chart, 5 Townsfolk and 1 Outsider.
      expect(types(roles), `seed ${seed}`).toEqual([5, 1, 1, 1]);
      if (roles.includes(HUNTSMAN)) hunted++;
    }
    expect(hunted).toBeGreaterThan(0);
  });

  it("autoplay's deal pairs them the same way", () => {
    const script = [HUNTSMAN, ...TOWN.slice(0, 6), HART, ...OUT.slice(0, 2), ...MINION, ...DEMON];
    let hunted = 0;
    for (let seed = 0; seed < 30; seed++) {
      const g = seated(['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gus', 'hal'], script);
      const dealt = deal(g.state, seed);
      if (!dealt) throw new Error(`seed ${seed}: no deal`);
      const roles = [...dealt.players.values()].map((p) => p.character);
      if (roles.includes(HART)) expect(roles, `seed ${seed}`).toContain(HUNTSMAN);
      expect(roles.includes(HUNTSMAN), `seed ${seed}`).toBe(roles.includes(HART));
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

describe('White Hart: killed by an evil player', () => {
  const guessed = (s: ReturnType<typeof scene>) => s.act('white_hart', 'guess', ['yes']);
  const LOST = 'An evil player killed the White Hart: its ability is gone.';
  const ability = (s: ReturnType<typeof scene>) =>
    s.g
      .grimoire()
      .players.find((p) => p.name === 'ann')
      ?.abilities.find((a) => a.roleId === 'white_hart');

  it('by the Demon at night: the guess is no longer asked, and the Grimoire says why', () => {
    const s = scene(cast).start();
    s.submit({ di: [] }).dawn().dusk();
    s.submit({ cy: ['ann'], di: [] }).dawn();
    expect(s.alive('ann')).toBe(false);
    expect(hartRow(s)).toBeUndefined();
    expect(ability(s)?.summary).toEqual([LOST]);
  });

  it('by the Psychopath by day: the guess is no longer asked', () => {
    const s = scene({ ...cast, bo: 'psychopath' })
      .start()
      .dawn();
    expect(s.act('psychopath', 'kill', ['ann']).effective).toBe(true);
    expect(hartRow(s)).toBeUndefined();
    expect(ability(s)?.summary).toEqual([LOST]);
  });

  it('autoplay: a Minion who guesses it anyway wins nothing', () => {
    const s = auto({ ...AUTO, bo: 'psychopath' }).night();
    s.claim('psychopath', 'kill', 'bo', 'gus');
    expect(s.alive('gus')).toBe(false);
    s.claim('white_hart', 'guess', 'bo', 'gus');
    expect(s.over).toBeUndefined();
  });

  it('by the Assassin, or by an evil Townsfolk: the same', () => {
    const assassin = scene({ ...cast, bo: 'assassin' }).start();
    assassin.submit({ di: [] }).dawn().dusk();
    assassin.submit({ bo: ['ann'], cy: ['ed'], di: [] }).dawn();
    expect(assassin.alive('ann')).toBe(false);
    expect(hartRow(assassin)).toBeUndefined();
    // A Gossip turned evil is on the evil team: their kill takes it too.
    const gossip = scene({ ...cast, fi: 'gossip' }).start();
    gossip.submit({ di: [] }).dawn();
    gossip.g.st({ type: 'set_alignment', playerId: pid('fi'), alignment: 'evil' });
    expect(gossip.alignment('fi')).toBe('evil');
    gossip.act('gossip', 'statement', ['true']);
    gossip
      .dusk()
      .submit({ cy: ['ed'], di: [] })
      .decide('gossip_victim', 'ann')
      .dawn();
    expect(gossip.alive('ann')).toBe(false);
    expect(hartRow(gossip)).toBeUndefined();
  });

  it('executed, killed by a good player, or marked dead by the Storyteller: still guessable', () => {
    const executed = scene(cast).start().dawn().execute('ann').dusk().dawn();
    expect(executed.alive('ann')).toBe(false);
    expect(guessed(executed).effective).toBe(true);
    const gossip = scene({ ...cast, fi: 'gossip' }).start();
    gossip.submit({ di: [] }).dawn();
    gossip.act('gossip', 'statement', ['true']);
    gossip
      .dusk()
      .submit({ cy: ['ed'], di: [] })
      .decide('gossip_victim', 'ann')
      .dawn();
    expect(gossip.alive('ann')).toBe(false);
    expect(guessed(gossip).effective).toBe(true);
    const marked = scene(cast).start().dawn().kill('ann');
    expect(guessed(marked).effective).toBe(true);
  });

  it('the Psychopath’s kill taken back: the ability is back', () => {
    const s = scene({ ...cast, bo: 'psychopath' })
      .start()
      .dawn();
    s.act('psychopath', 'kill', ['ann']);
    s.act('psychopath', 'kill', []);
    expect(s.alive('ann')).toBe(true);
    expect(ability(s)?.summary).toEqual([]);
    expect(guessed(s).effective).toBe(true);
  });

  it('the Huntsman finds nothing in it: no change, and the use is spent', () => {
    const s = scene({ ...cast, bo: 'psychopath' }).start();
    s.submit({ di: [] }).dawn();
    s.act('psychopath', 'kill', ['ann']);
    s.dusk()
      .submit({ cy: ['ed'], di: ['ann'] })
      .review();
    expect(s.hasDecision('huntsman_new_role')).toBe(false);
    s.nextNight();
    expect(s.character('ann')).toBe('white_hart');
    expect(s.specs('di')).toEqual([]);
  });
});
