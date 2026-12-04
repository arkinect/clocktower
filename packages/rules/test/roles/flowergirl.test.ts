import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'flowergirl', bo: 't1', cy: 'd1', di: 't2', ed: 'm1' };
describe('Flowergirl', () => {
  it('learns whether a Demon voted, as recorded today', () => {
    const s = scene(cast).start();
    expect(s.truth('ann')).toEqual([]);
    s.dawn();
    s.act('flowergirl', 'demon_voted', ['yes']);
    s.dusk();
    expect(s.truth('ann')).toEqual(['Yes, a Demon voted today.']);
  });
  it('shows the answer recorded today, and needs one tonight', () => {
    const s = scene(cast).start().dawn();
    const fact = () => s.dayActions().find((d) => d.roleId === 'flowergirl');
    expect(fact()).toMatchObject({ recorded: null, neededTonight: true, preview: false });
    expect(s.act('flowergirl', 'demon_voted', ['yes'])).toMatchObject({
      summary: 'Recorded: a Demon voted today.',
      effective: true,
    });
    expect(s.act('flowergirl', 'demon_voted', ['no'])).toMatchObject({
      summary: 'Recorded: a Demon did not vote today.',
      effective: true,
    });
    expect(fact()?.recorded).toEqual(['no']);
    s.dusk().review();
    expect(s.hasDecision('flowergirl_voted')).toBe(false);
  });
  it('shows "No" by default, which dusk records, so Review does not ask', () => {
    const s = scene(cast).start().dawn();
    expect(s.dayActions().find((d) => d.roleId === 'flowergirl')).toMatchObject({ default: ['no'], recorded: null });
    s.dusk().review();
    expect(s.hasDecision('flowergirl_voted')).toBe(false);
    expect(s.truth('ann')).toEqual(['No, a Demon did not vote today.']);
  });
  it('a Philosopher who chooses it tonight had no day to record it: Review asks before dawn can be published', () => {
    const s = scene({ ...cast, ann: 'philosopher' })
      .start()
      .dawn();
    expect(s.dayActions().filter((d) => d.roleId === 'flowergirl')).toEqual([]);
    s.dusk().submit({ ann: ['flowergirl'] });
    s.review();
    const d = s.decision('flowergirl_voted');
    expect(d).toMatchObject({ required: true, chosen: null, title: 'Flowergirl: did a Demon vote on Day 1?' });
    s.g.st({ type: 'accept_all_defaults' });
    expect(s.decision('flowergirl_voted').chosen).toBeNull();
    expect(s.g.rejected(pid('st'), { type: 'publish_dawn', force: false })).toBe(
      'Waiting for a decision: Flowergirl: did a Demon vote on Day 1? Answer it or force.',
    );
    s.decide('flowergirl_voted', 'yes');
    expect(s.truth('ann')).toContain('Yes, a Demon voted today.');
    s.g.st({ type: 'publish_dawn', force: false });
    expect(s.state.phase.kind).toBe('day');
  });
  it('asks about the Demon by name, and about a dead Demon too, without naming the Flowergirl', () => {
    const s = scene({ ...cast, cy: 'imp', ed: 'poisoner' })
      .start()
      .dawn();
    const row = () => s.dayActions().find((d) => d.roleId === 'flowergirl');
    expect(row()).toMatchObject({ title: 'Flowergirl', prompt: 'Did cy vote today?' });
    s.dusk()
      .submit({ cy: ['cy'] })
      .dawn();
    expect(row()?.prompt).toBe('Did cy or ed vote today?');
    s.g.st({ type: 'mark_alive', playerId: pid('ed') as never, alive: false });
    s.g.st({ type: 'assign_character', playerId: pid('di') as never, roleId: 'imp' as never });
    expect(row()?.prompt).toBe('Did cy, di or ed vote today?');
  });
  it('a dead Flowergirl is not needed tonight', () => {
    const s = scene(cast).start().dawn().kill('ann');
    expect(s.dayActions().find((d) => d.roleId === 'flowergirl')?.neededTonight).toBe(false);
  });
  it('one row, however many hold the ability', () => {
    const s = scene({ ...cast, bo: 'philosopher' })
      .start()
      .submit({ bo: ['flowergirl'] })
      .dawn();
    expect(s.dayActions().filter((d) => d.roleId === 'flowergirl')).toHaveLength(1);
  });
  it('when Review asks, it says that a dead Demon counts', () => {
    const alive = scene({ ...cast, ann: 'philosopher' })
      .start()
      .dawn()
      .dusk()
      .submit({ ann: ['flowergirl'] })
      .review();
    expect(alive.decision('flowergirl_voted').description).toBe('Not recorded during the day.');
    const s = scene({ ...cast, ann: 'philosopher' })
      .start()
      .dawn()
      .kill('cy')
      .dusk()
      .submit({ ann: ['flowergirl'] })
      .review();
    expect(s.decision('flowergirl_voted').description).toBe('Not recorded during the day. Dead Demons count: cy.');
    // Two dead Demons, both named.
    const two = scene({ ...cast, ann: 'philosopher' })
      .start()
      .dawn()
      .kill('cy');
    two.g.st({ type: 'assign_character', playerId: pid('di') as never, roleId: 'imp' as never });
    two
      .kill('di')
      .dusk()
      .submit({ ann: ['flowergirl'] })
      .review();
    expect(two.decision('flowergirl_voted').description).toBe(
      'Not recorded during the day. Dead Demons count: cy, di.',
    );
  });
});
