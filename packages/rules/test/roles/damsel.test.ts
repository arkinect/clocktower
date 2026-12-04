import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'damsel', bo: 'm1', cy: 'imp', di: 't1', ed: 't3' };
describe('Damsel', () => {
  it('all Minions learn one is in play, but not the Demon or the Marionette', () => {
    const s = scene({ ...cast, di: 'marionette' }, { believed: { di: 'empath' } }).start();
    const told = Object.keys(cast).filter((id) => s.inbox(id).includes('A Damsel is in play.'));
    expect(told).toEqual(['bo']);
    // As what they start knowing, given on the first night.
    expect(s.g.view(pid('bo')).me.messages.find((m) => m.title === 'Damsel')?.kind).toBe('starting');
  });
  it('nobody learns it when only a Marionette thinks they are the Damsel', () => {
    const s = scene({ ...cast, ann: 'marionette' }, { believed: { ann: 'damsel' } }).start();
    expect(s.inbox('bo')).not.toContain('A Damsel is in play.');
    s.dawn();
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'poisoner' as never });
    expect(s.inbox('cy')).not.toContain('A Damsel is in play.');
  });
  it('a Damsel changed at setup leaves no guess behind', () => {
    const s = scene(cast);
    s.g.st({ type: 'assign_character', playerId: pid('ann'), roleId: 'empath' as never });
    s.start().dawn();
    expect([...s.state.abilities.values()].some((a) => a.roleId === 'damsel')).toBe(false);
    expect(s.dayActions()).toEqual([]);
  });
  it('a right guess offers evil the win, and the Grimoire says so', () => {
    const s = scene(cast).start().dawn();
    const summary = () =>
      s.g
        .grimoire()
        .players.find((p) => p.name === 'ann')
        ?.abilities.find((a) => a.roleId === 'damsel')?.summary;
    expect(summary()).toEqual([]);
    expect(s.act('damsel', 'guess', ['yes']).effective).toBe(true);
    expect(s.winners()).toContain('evil');
    const ann = s.g.grimoire().players.find((p) => p.name === 'ann');
    expect(ann?.abilities.find((a) => a.roleId === 'damsel')?.summary).toEqual([
      'The Damsel was guessed: the good team loses.',
    ]);
  });
  it('only a right guess is recorded, as yes or no, and it is spent', () => {
    const s = scene(cast).start().dawn();
    const row = s.dayActions().find((d) => d.roleId === 'damsel');
    expect(row).toMatchObject({ title: 'Damsel (ann)', preview: true, emptyLabel: 'No', order: 50 });
    expect(row?.fields[0]?.options).toEqual(['yes']);
    s.act('damsel', 'guess', ['yes']);
    expect(s.dayActions()[0]?.recorded).toEqual(['yes']);
    s.dusk().dawn();
    expect(s.dayActions()).toEqual([]);
  });
  it('a second Use takes it back: no win, and the guess is not spent', () => {
    const s = scene(cast).start().dawn();
    s.act('damsel', 'guess', ['yes']);
    s.act('damsel', 'guess', []);
    expect(s.winners()).not.toContain('evil');
    expect(s.dayActions()[0]?.recorded).toBeNull();
  });
  it('a right guess of a dead Damsel does nothing', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'mark_alive', playerId: pid('ann') as never, alive: false });
    expect(s.act('damsel', 'guess', ['yes']).effective).toBe(false);
    expect(s.winners()).not.toContain('evil');
  });
  it('the guess outlives the character, but is not asked while nobody is the Damsel', () => {
    const s = scene({ ...cast, di: 'huntsman' }, { without: ['white_hart'] })
      .start()
      .submit({ di: ['ann'] })
      .decide('huntsman_new_role', 'empath');
    s.dawn();
    const kept = [...s.state.abilities.values()].find((a) => a.roleId === 'damsel' && a.holder.kind === 'game');
    // Kept by the game, as the Storyteller's to run.
    expect(kept).toMatchObject({ holder: { kind: 'game' }, origin: { kind: 'storyteller' } });
    expect(s.dayActions().filter((d) => d.roleId === 'damsel')).toEqual([]);
  });
  it('is not asked when only a Marionette thinks they are the Damsel', () => {
    const s = scene({ ...cast, ann: 'marionette', bo: 't2' }, { believed: { ann: 'damsel' } })
      .start()
      .dawn();
    expect(s.dayActions().filter((d) => d.roleId === 'damsel')).toEqual([]);
  });
  it('a Demon who becomes a Minion on the first day learns it, as a Minion would have', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'poisoner' as never });
    expect(s.inbox('cy')).toContain('A Damsel is in play.');
    expect(s.g.view(pid('cy')).me.messages.find((m) => m.title === 'Damsel')?.kind).toBe('starting');
    // Only a Demon made a Minion: not a Townsfolk made one, nor a Demon made anything else.
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: 'scarlet_woman' as never });
    expect(s.inbox('di')).not.toContain('A Damsel is in play.');
    const other = scene(cast).start().dawn();
    other.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'empath' as never });
    expect(other.inbox('cy')).not.toContain('A Damsel is in play.');
    const later = scene(cast).start().nextNight().dawn();
    later.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'poisoner' as never });
    expect(later.inbox('cy')).not.toContain('A Damsel is in play.');
  });
  it('a right guess of a drunk or poisoned Damsel does nothing', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'add_condition', target: pid('ann'), condition: 'drunk' });
    expect(s.act('damsel', 'guess', ['yes'])).toMatchObject({
      effective: false,
      summary: 'The guess has no effect because the Damsel is drunk, poisoned or dead.',
    });
    expect(s.winners()).toEqual([]);
  });
  it('a guess recorded today stays on the Day tab after the Damsel is changed, so it can be taken back', () => {
    const s = scene(cast).start().dawn();
    s.act('damsel', 'guess', ['yes']);
    s.g.st({ type: 'assign_character', playerId: pid('ann'), roleId: 'empath' as never });
    // The game holds the guess now, with today's on it.
    const row = () => s.dayActions().find((d) => d.roleId === 'damsel');
    expect(row()?.recorded).toEqual(['yes']);
    s.g.st({ type: 'day_action', abilityId: row()!.abilityId, action: 'guess', values: [], mode: 'accept' });
    expect(s.g.data).toMatchObject({ effective: true, summary: 'Taken back: no Minion guessed the Damsel.' });
    expect(s.winners()).toEqual([]);
    expect(row()).toBeUndefined();
  });
  it('with no guess today, there is nothing to take back', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('damsel', 'guess', [])).toMatchObject({ effective: false, summary: 'Nothing to take back.' });
    expect(s.dayActions()[0]?.recorded).toBeNull();
  });
});
