import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { nameOf, pid } from '../helpers/game';

describe('Balloonist', () => {
  it('adds an Outsider at setup, unless the Storyteller chooses +0', () => {
    const counts = (o?: Parameters<typeof scene>[1]) =>
      scene({ ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2', ed: 'm1' }, o).g.grimoire().setup.counts.target;
    expect(counts()).toEqual([2, 1, 1, 1]);
    expect(counts({ fields: { balloonist: { outsiders: '+1' } } })).toEqual([2, 1, 1, 1]);
    expect(counts({ fields: { balloonist: { outsiders: '+0' } } })).toEqual([3, 0, 1, 1]);
  });
  it('holds setup until the choice is made', () => {
    const item = (s: ReturnType<typeof scene>) => s.g.grimoire().setup.checklist.find((c) => c.id === 'balloonist');
    const unset = scene({ ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2', ed: 'm1' });
    expect(item(unset)).toMatchObject({ done: false, blocking: true, label: 'Balloonist: Outsiders +0 or +1' });
    const set = scene(
      { ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2', ed: 'm1' },
      { fields: { balloonist: { outsiders: '+0' } } },
    );
    expect(item(set)).toMatchObject({ done: true, label: 'Balloonist: Outsiders +0 or +1 (chosen: +0)' });
  });
  it('leaves the Godfather no Outsider to remove after +0', () => {
    const s = scene(
      { ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2', ed: 'godfather' },
      { fields: { balloonist: { outsiders: '+0' } } },
    );
    const field = s.g.grimoire().setup.fields.find((f) => f.title.startsWith('Godfather'));
    expect(field?.options.map((o) => o.id)).toEqual(['+1']);
  });
  it('names a player with no character as having none', () => {
    const s = scene({ ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2' });
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: null });
    s.start();
    expect(s.decision('balloonist').options.find((o) => o.id === pid('di'))?.label).toBe('di (no character)');
  });

  it('shows a type different from last night, and may return to an earlier one', () => {
    const s = scene({ ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2' }).start();
    s.decide('balloonist', 'bo');
    expect(s.truth('ann')).toEqual(['bo']);
    s.nextNight();
    expect(s.decision('balloonist').options.map((o) => o.id)).toEqual([pid('cy')]);
    expect(s.truth('ann')).toEqual(['cy']);
    s.nextNight();
    expect(s.decision('balloonist').options.map((o) => o.id)).toEqual([pid('bo'), pid('di')]);
  });
  it('when impaired, the false name is picked with the result rather than as a decision', () => {
    const s = scene(
      { ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2', ed: 'poisoner' },
      { fields: { balloonist: { outsiders: '+0' } } },
    )
      .start()
      .submit({ ed: ['ann'] })
      .review();
    expect(s.hasDecision('balloonist')).toBe(false);
    const row = s.row('ann');
    expect(row).toMatchObject({ impaired: true, confirmation: false });
    expect(row.alternatives).toEqual([['bo'], ['cy'], ['di'], ['ed']]);
    expect(row.alternatives).toContainEqual(row.final);
    // Tomorrow's type differs from whoever the answer that went out named.
    s.g.st({ type: 'override_result', resultKey: row.key, lines: ['cy'] });
    s.nextNight();
    expect(s.decision('balloonist').options.map((o) => o.id)).toEqual([pid('bo'), pid('di'), pid('ed')]);
  });
  it('impaired, a player of the same type as last night is false information, and one of another type is not', () => {
    const mathematician = (shown: string) => {
      const s = scene(
        { ann: 'balloonist', bo: 't1', cy: 'imp', di: 't2', ed: 'poisoner', fi: 'mathematician' },
        { fields: { balloonist: { outsiders: '+0' } } },
      )
        .start()
        .decide('balloonist', 'bo')
        .nextNight()
        .submit({ ed: ['ann'] })
        .review();
      const row = s.row('ann');
      expect(row.truth).toEqual(['(impaired, no true information)']);
      s.g.st({ type: 'override_result', resultKey: row.key, lines: [shown] });
      return s.truth('fi');
    };
    expect(mathematician('di')).toEqual(["1 player's ability worked abnormally."]);
    expect(mathematician('cy')).toEqual(["0 players' abilities worked abnormally."]);
  });
  it("counts whoever babysits Lil' Monsta as the Demon, and the Minion who chooses as a Minion", () => {
    const cast = { ann: 'lil_monsta', bo: 'balloonist', cy: 't1', di: 't2', ed: 't3', fi: 't4', gu: 't5' };
    const s = scene(cast, { fields: { lil_monsta: { minion: 'baron' }, balloonist: { outsiders: '+0' } } }).start();
    const labels = () =>
      Object.fromEntries(s.decision('balloonist').options.map((o) => [nameOf(o.id), /\((.*)\)/.exec(o.label)?.[1]]));
    const night = (sitter: string) =>
      s
        .nextNight()
        .submit({ ann: [sitter] })
        .decide('lil_monsta', 'none');
    // Night 0: still the Lil' Monsta character.
    expect(labels()).toMatchObject({ ann: 'demon' });
    s.decide('balloonist', 'cy');
    // The keeper babysits: a Minion character, but the Demon.
    night('ann');
    expect(labels()).toEqual({ ann: 'demon' });
    // A Townsfolk babysits: they are the Demon, and the keeper is only a Minion.
    night('di');
    expect(labels()).toMatchObject({ ann: 'minion', cy: 'townsfolk' });
    expect(labels()).not.toHaveProperty('di');
    s.decide('balloonist', 'ann');
    night('di');
    expect(labels()).toMatchObject({ di: 'demon', cy: 'townsfolk' });
    expect(labels()).not.toHaveProperty('ann');
  });
  it('with nobody of another type than last night’s, shows nobody, and may show any type the next night', () => {
    const s = scene({ ann: 'balloonist', bo: 't1', cy: 'd1', di: 't2', ed: 't3' }).start();
    s.decide('balloonist', 'bo');
    // Everyone else is now a Townsfolk, the type shown last night.
    s.dawn().g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 't-town-4' as never });
    s.dusk().review();
    expect(s.hasDecision('balloonist')).toBe(false);
    expect(s.truth('ann')).toEqual(['There is no player of a different character type to show.']);
    s.nextNight();
    expect(s.decision('balloonist').options).toHaveLength(4);
  });
});
