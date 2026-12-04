import { describe, expect, it } from 'vitest';
import type { RoleId } from '@ct/protocol';
import { replay, saveState } from '../../src';
import { begin, cast, pid, ST, TestGame, seated } from '../helpers/game';
import { DEMON, MINION, OUT, TOWN } from '../helpers/plain';
import { scene } from '../scenario';

const FIVE = {
  Ann: TOWN[0]!,
  Bo: TOWN[1]!,
  Cy: TOWN[2]!,
  Di: MINION[0]!,
  Ed: DEMON[0]!,
};

describe('a five-player game with ability-less characters', () => {
  it('runs from lobby to ended', () => {
    const g = new TestGame();
    g.as(null, { type: 'join', id: ST, name: 'Storyteller', rolePreference: 'none', wantsStoryteller: true });
    expect(g.state.storytellerId).toBe(ST);
    for (const n of Object.keys(FIVE)) {
      g.as(null, { type: 'join', id: pid(n), name: n, rolePreference: 'none', wantsStoryteller: false });
    }
    g.st({ type: 'open_setup' });
    expect(g.state.seats).toHaveLength(5);
    g.st({ type: 'set_script', roleIds: Object.values(FIVE).concat(TOWN[3]!, TOWN[4]!, TOWN[5]!) });
    g.st({ type: 'randomise_seating' });
    g.st({ type: 'publish_seating' });
    g.st({
      type: 'assign_many',
      assignments: Object.fromEntries(Object.entries(FIVE).map(([n, r]) => [pid(n), r])),
    });
    g.st({ type: 'suggest_bluffs' });
    expect(g.grimoire().setup.checklist.filter((c) => c.blocking && !c.done)).toEqual([]);
    g.st({ type: 'begin_first_night', force: false });
    expect(g.state.phase.kind).toBe('night');
    expect(g.view(pid('Ed')).me.messages.some((m) => m.title === 'Demon information')).toBe(true);
    expect(g.view(pid('Di')).me.messages.some((m) => m.title === 'Your fellow Minions')).toBe(true);
    expect(g.view(pid('Ann')).me.messages).toEqual([]);
    g.as(pid('Ann'), { type: 'seen_role' });
    g.st({ type: 'open_collecting' });
    for (const n of Object.keys(FIVE)) g.as(pid(n), { type: 'submit_night', actions: {} });
    g.st({ type: 'close_collecting', force: false });
    g.st({ type: 'publish_dawn', force: false });
    expect(g.state.phase).toEqual({ kind: 'day', n: 1 });
    expect(g.view(pid('Ann')).me.messages.at(-1)?.lines).toEqual(['You learned nothing.']);

    g.st({ type: 'record_nomination', nominator: pid('Ann'), nominee: pid('Di') });
    g.st({ type: 'record_vote', nominee: pid('Di'), count: 3, voters: null });
    g.st({ type: 'record_execution', playerId: pid('Di'), died: true });
    // Chosen, not yet executed: that happens as the night starts.
    expect(g.player(pid('Di')).life.alive).toBe(true);
    g.st({ type: 'set_notes', text: 'Quiet day.' });
    expect(g.grimoire().notes).toBe('Quiet day.');

    g.st({ type: 'start_night' });
    expect(g.state.phase).toMatchObject({ kind: 'night', n: 1, stage: 'collecting' });
    expect(g.player(pid('Di')).life.alive).toBe(false);
    expect(g.player(pid('Di')).life.cause).toBe('execution');
    g.as(pid('Di'), { type: 'use_ghost_vote' });
    expect(g.player(pid('Di')).life.ghostVoteUsed).toBe(true);
    g.st({ type: 'close_collecting', force: true });
    g.st({ type: 'publish_dawn', force: true });
    g.st({ type: 'record_execution', playerId: pid('Ed'), died: true });
    expect(g.state.gameEnd).toEqual([]);
    g.st({ type: 'start_night' });
    expect(g.state.gameEnd.map((x) => x.winner)).toEqual(['good']);
    g.st({ type: 'confirm_game_end', key: g.state.gameEnd[0]!.key });
    expect(g.state.phase).toMatchObject({ kind: 'ended', winner: 'good' });

    expect(replay(g.code, g.createdAt, g.log)).toEqual(g.state);
    expect(saveState(replay(g.code, g.createdAt, g.log))).toBe(saveState(g.state));
  });
});

describe('a suggested game end by day', () => {
  it('is listed once however often the day is re-read, and once dismissed does not come back', () => {
    const s = scene({ ann: 'imp', bo: 'm1', cy: 't1', di: 't2', ed: 't3', fi: 't4' }).start().dawn();
    const ends = () => s.state.gameEnd.map((g) => g.key);
    s.g.st({ type: 'mark_alive', playerId: pid('ann'), alive: false });
    expect(ends()).toEqual(['no_demon']);
    s.g.st({ type: 'mark_alive', playerId: pid('cy'), alive: false });
    expect(ends()).toEqual(['no_demon']);
    s.g.st({ type: 'dismiss_game_end', key: 'no_demon' });
    s.g.st({ type: 'mark_alive', playerId: pid('di'), alive: false });
    expect(ends()).toEqual([]);
  });
});

describe('a suggested game end at dawn', () => {
  it('is not listed twice when still open from the day, and once dismissed does not come back', () => {
    const s = scene({ ann: 'imp', bo: 'm1', cy: 't1', di: 't2', ed: 't3', fi: 't4' }).start().dawn();
    const ends = () => s.state.gameEnd.map((g) => g.key);
    s.g.st({ type: 'mark_alive', playerId: pid('ann'), alive: false });
    s.g.st({ type: 'start_night', force: true });
    s.dawn();
    expect(ends()).toEqual(['no_demon']);
    s.g.st({ type: 'dismiss_game_end', key: 'no_demon' });
    s.g.st({ type: 'start_night', force: true });
    s.dawn();
    expect(ends()).toEqual([]);
  });
});

describe('a night with nobody to wake', () => {
  it('lists nobody as acting, and logs nothing', () => {
    const s = scene({ ann: 'imp', bo: 'm1', cy: 't1', di: 't2', ed: 't3' }).start().review();
    expect(s.res.actors).toEqual([]);
    expect(s.res.log).toEqual([]);
  });
});

describe('the dispatcher', () => {
  it('rejects a bad schema, a wrong actor and a wrong phase', () => {
    const g = seated(['Ann', 'Bo']);
    expect(g.rejected(pid('Ann'), { type: 'open_setup' })).toMatch(/Storyteller/);
    expect(g.rejected(ST, { type: 'open_setup' })).toMatch(/right now/);
    expect(g.rejected(ST, { type: 'start_night' })).toMatch(/right now/);
    expect(g.rejected(pid('nobody'), { type: 'seen_role' })).toMatch(/Unknown player/);
    expect(g.rejected(pid('Ann'), { type: 'rename_player', playerId: pid('Bo'), name: 'x' }));
  });

  it('ignores nothing silently: a rejected command changes no state and logs nothing', () => {
    const g = seated(['Ann']);
    const before = g.state;
    const logged = g.log.length;
    g.rejected(pid('Ann'), { type: 'open_setup' });
    expect(g.state).toBe(before);
    expect(g.log).toHaveLength(logged);
  });

  it('does not wait for players with nothing to choose', () => {
    const g = begin(cast(FIVE));
    g.st({ type: 'close_collecting', force: false });
    expect(g.state.phase).toMatchObject({ stage: 'review' });
  });

  it('requires force to close collecting before the deadline', () => {
    const g = begin(cast({ ...FIVE, Di: 'poisoner' as RoleId }));
    expect(g.rejected(ST, { type: 'close_collecting', force: false })).toMatch(/Waiting for 1/);
    g.now += g.state.settings.countdownSeconds * 1000 + 1;
    g.st({ type: 'close_collecting', force: false });
    expect(g.state.phase).toMatchObject({ stage: 'review' });
  });

  it('force_phase moves between phases with its own command', () => {
    const g = begin(cast(FIVE));
    g.st({ type: 'force_phase', phase: 'day' });
    expect(g.state.phase).toEqual({ kind: 'day', n: 1 });
    g.st({ type: 'force_phase', phase: 'ended' });
    expect(g.state.phase.kind).toBe('ended');
    g.st({ type: 'force_phase', phase: 'setup' });
    expect(g.state.phase.kind).toBe('setup');
  });
});

describe('setup', () => {
  it('suggest_distribution follows the chart', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const g = seated(names);
    g.st({ type: 'suggest_distribution' });
    expect(g.grimoire().setup.counts).toMatchObject({ target: [5, 1, 1, 1], actual: [5, 1, 1, 1] });
  });

  it('starting the first night republishes the seating, changed since it was last published or never published', () => {
    const order = (g: ReturnType<typeof seated>) =>
      g
        .view(pid('Ann'))
        .players.filter((p) => p.seat !== null)
        .sort((a, b) => (a.seat as number) - (b.seat as number))
        .map((p) => p.name);
    const g = seated(['Ann', 'Bo', 'Cy']);
    g.st({ type: 'publish_seating' });
    g.st({ type: 'set_seating', order: ['Cy', 'Ann', 'Bo'].map(pid) });
    expect(order(g)).toEqual(['Ann', 'Bo', 'Cy']);
    g.st({ type: 'begin_first_night', force: true });
    expect(order(g)).toEqual(['Cy', 'Ann', 'Bo']);
    const never = seated(['Ann', 'Bo', 'Cy']);
    expect(order(never)).toEqual([]);
    never.st({ type: 'begin_first_night', force: true });
    expect(order(never)).toEqual(['Ann', 'Bo', 'Cy']);
  });

  it('blocks the first night until the checklist is done', () => {
    const g = seated(['Ann', 'Bo']);
    expect(g.rejected(ST, { type: 'begin_first_night', force: false })).toMatch(/Setup is incomplete/);
  });

  it('lets a character be assigned twice, but will not start until it is undone', () => {
    const g = seated(['Ann', 'Bo']);
    g.st({ type: 'assign_character', playerId: pid('Ann'), roleId: TOWN[0]! });
    g.st({ type: 'assign_character', playerId: pid('Bo'), roleId: TOWN[0]! });
    expect(g.player(pid('Bo')).character).toBe(TOWN[0]);
    const twice = g.grimoire().setup.checklist.filter((c) => c.id.startsWith('duplicate:'));
    expect(twice).toMatchObject([{ done: false, blocking: true }]);
    expect(twice[0]?.label).toContain('Ann, Bo');
    expect(g.rejected(ST, { type: 'begin_first_night' })).toMatch(/Only one player can be/);
    expect(g.rejected(ST, { type: 'set_bluffs', roleIds: [DEMON[0]!] })).toMatch(/Bluffs/);
    expect(g.player(pid('Ann')).alignment).toBe('good');
    g.st({ type: 'assign_character', playerId: pid('Bo'), roleId: OUT[0]! });
    g.st({ type: 'assign_character', playerId: pid('Bo'), roleId: MINION[0]! });
    expect(g.player(pid('Bo')).alignment).toBe('evil');
  });
});
