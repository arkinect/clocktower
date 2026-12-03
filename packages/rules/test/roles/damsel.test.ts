import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'damsel', bo: 'm1', cy: 'imp', di: 't1', ed: 't3' };
describe('Damsel', () => {
  it('all Minions learn one is in play, but not the Demon or the Marionette', () => {
    const s = scene({ ...cast, di: 'marionette' }, { believed: { di: 'empath' } }).start();
    const told = Object.keys(cast).filter((id) => s.inbox(id).includes('A Damsel is in play.'));
    expect(told).toEqual(['bo']);
  });
  it('a right guess offers evil the win', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('damsel', 'guess', ['yes']).effective).toBe(true);
    expect(s.winners()).toContain('evil');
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
    const s = scene({ ...cast, di: 'huntsman' })
      .start()
      .submit({ di: ['ann'] })
      .decide('huntsman_new_role', 'empath');
    s.dawn();
    expect([...s.state.abilities.values()].some((a) => a.roleId === 'damsel' && a.holder.kind === 'game')).toBe(true);
    expect(s.dayActions().filter((d) => d.roleId === 'damsel')).toEqual([]);
  });
  it('is not asked when only a Marionette thinks they are the Damsel', () => {
    const s = scene({ ...cast, ann: 'marionette', bo: 't2' }, { believed: { ann: 'damsel' } })
      .start()
      .dawn();
    expect(s.dayActions().filter((d) => d.roleId === 'damsel')).toEqual([]);
  });
});
