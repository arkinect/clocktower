// The Storyteller's day commands: what each refuses, and what it records.
import { describe, expect, it } from 'vitest';
import { pid, ST } from '../helpers/game';
import { TRAVELLER } from '../helpers/plain';
import { scene } from '../scenario';

const WANDERER = TRAVELLER[0] as string;
const cast = { ann: 'imp', bo: 'poisoner', cy: 'slayer', di: 't1', ed: 't2' };
const day = () => scene(cast).start().dawn();
const zz = pid('zz');

describe('refused for a player who is not seated', () => {
  it('a ghost vote, a nomination, an execution, a condition', () => {
    const s = day();
    expect(s.g.rejected(ST, { type: 'set_ghost_vote', playerId: zz, used: true })).toBe('Not a seated player.');
    // One who is in the game but watching.
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    expect(s.g.rejected(ST, { type: 'set_ghost_vote', playerId: pid('vi'), used: true })).toBe('Not a seated player.');
    expect(s.g.rejected(ST, { type: 'record_nomination', nominator: zz, nominee: pid('di') })).toBe(
      'Not a seated player.',
    );
    expect(s.g.rejected(ST, { type: 'record_execution', playerId: zz, died: true })).toBe('Not a seated player.');
    expect(s.g.rejected(ST, { type: 'add_condition', target: zz, condition: 'drunk' })).toBe('Not a seated player.');
    // Nobody nominating, or nobody executed, is fine.
    s.g.st({ type: 'record_nomination', nominator: null, nominee: pid('di') });
    s.g.st({ type: 'record_execution', playerId: null, died: true });
    const e = s.state.events.findLast((x) => x.kind === 'execution');
    expect(e).toMatchObject({ playerId: null, died: false });
  });

  it('killing or reviving, a nominee, a vote on them, a statement; and an ability that is not in the game', () => {
    const s = day();
    const refused = (c: Parameters<typeof s.g.rejected>[1]) => s.g.rejected(ST, c);
    expect(refused({ type: 'mark_alive', playerId: zz, alive: false })).toBe('Not a seated player.');
    expect(refused({ type: 'record_nomination', nominator: pid('di'), nominee: zz })).toBe('Not a seated player.');
    expect(refused({ type: 'record_vote', nominee: zz, count: 1, voters: null })).toBe('Not a seated player.');
    expect(refused({ type: 'record_statement', playerId: zz, text: 'I am the Mayor.' })).toBe('Not a seated player.');
    expect(refused({ type: 'set_ability_used', abilityId: 'a999' as never, used: true })).toBe('No such ability.');
  });
});

describe('life and death', () => {
  it('the execution chosen happens at dusk, though nominations come after it', () => {
    const s = day().execute('di');
    s.nominate('cy', 'ed');
    s.dusk();
    expect(s.alive('di')).toBe(false);
    expect(s.state.players.get(pid('di'))?.life.cause).toBe('execution');
  });

  it("a day with no execution chosen has none at dusk, whatever an earlier day's was", () => {
    const s = day().execute('di').dusk().dawn().dusk();
    const executions = s.state.events.filter((e) => e.kind === 'execution');
    expect(executions.map((e) => [e.at.n, e.kind === 'execution' && e.playerId])).toEqual([[1, pid('di')]]);
  });

  it('marking a player as they already are changes nothing', () => {
    const s = day();
    const events = s.state.events.length;
    s.g.st({ type: 'mark_alive', playerId: pid('di'), alive: true });
    expect(s.state.events.length).toBe(events);
    expect(s.state.players.get(pid('di'))?.life.cause).toBeNull();
    s.kill('di');
    const dead = s.state.events.length;
    s.g.st({ type: 'mark_alive', playerId: pid('di'), alive: false });
    expect(s.state.events.length).toBe(dead);
  });
});

describe('game end, only when it can be seen', () => {
  it('a Demon killed by the Storyteller at night ends nothing until dawn', () => {
    const s = day().dusk();
    s.g.st({ type: 'mark_alive', playerId: pid('ann'), alive: false });
    expect(s.state.gameEnd).toEqual([]);
    s.dawn();
    expect(s.state.gameEnd.map((g) => g.key)).toEqual(['no_demon']);
  });

  it('a Slayer shot at the Demon only previewed ends nothing', () => {
    const s = day();
    s.act('slayer', 'shoot', ['ann'], { mode: 'preview' });
    expect(s.state.gameEnd).toEqual([]);
    s.act('slayer', 'shoot', ['ann']);
    expect(s.state.gameEnd.map((g) => g.key)).toEqual(['no_demon']);
  });
});

describe('conditions', () => {
  it('no player is made drunk twice; madness lasts until taken off, the rest until dusk; one is taken off alone', () => {
    const s = day();
    s.g.st({ type: 'add_condition', target: pid('di'), condition: 'drunk' });
    expect(s.g.rejected(ST, { type: 'add_condition', target: pid('di'), condition: 'drunk' })).toBe(
      'That player is already drunk.',
    );
    s.g.st({ type: 'add_condition', target: pid('di'), condition: 'mad' });
    s.g.st({ type: 'add_condition', target: pid('ed'), condition: 'drunk' });
    const mine = () => s.state.conditions.filter((c) => c.source.kind === 'storyteller');
    expect(mine().map((c) => [c.target, c.type, c.until])).toEqual([
      [pid('di'), 'drunk', 'dusk'],
      [pid('di'), 'mad', 'removed'],
      [pid('ed'), 'drunk', 'dusk'],
    ]);
    s.g.st({ type: 'remove_condition', conditionId: mine()[0]?.id as never });
    expect(mine().map((c) => [c.target, c.type])).toEqual([
      [pid('di'), 'mad'],
      [pid('ed'), 'drunk'],
    ]);
  });

  it('breaking madness is recorded only for a player who is mad', () => {
    const s = day();
    s.g.st({ type: 'add_condition', target: pid('di'), condition: 'mad' });
    expect(s.g.rejected(ST, { type: 'record_broke_madness', playerId: pid('ed'), ruling: 'x' })).toBe(
      'That player is not mad.',
    );
    s.g.st({ type: 'add_condition', target: pid('ed'), condition: 'drunk' });
    expect(s.g.rejected(ST, { type: 'record_broke_madness', playerId: pid('ed'), ruling: 'x' })).toBe(
      'That player is not mad.',
    );
    s.g.st({ type: 'record_broke_madness', playerId: pid('di'), ruling: 'x' });
  });
});

describe('notes', () => {
  it("today's note replaces today's only", () => {
    const s = day();
    s.g.st({ type: 'set_notes', text: 'one' });
    s.dusk().dawn();
    s.g.st({ type: 'set_notes', text: 'two' });
    s.g.st({ type: 'set_notes', text: 'three' });
    expect(s.state.events.filter((e) => e.kind === 'note').map((e) => (e.kind === 'note' ? e.text : ''))).toEqual([
      'one',
      'three',
    ]);
  });
});

describe('day actions', () => {
  it('refused: an ability not in play, an action it does not have, a value it does not offer', () => {
    const s = day();
    const act = (abilityId: string, action: string, values: string[]) =>
      s.g.rejected(ST, { type: 'day_action', abilityId: abilityId as never, action, values, mode: 'accept' });
    expect(act('a999999', 'shoot', [pid('ann')])).toBe('That ability is not in play.');
    expect(act(s.ability('slayer'), 'nothing', [])).toBe('That action is not available.');
    expect(act(s.ability('imp'), 'shoot', [pid('ann')])).toBe('That action is not available.');
    expect(act(s.ability('slayer'), 'shoot', ['zz'])).toMatch(/\w/);
  });
});

describe('Travellers', () => {
  const joined = () => {
    const s = day();
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    return s;
  };

  it('only a player who is not seated, not the Storyteller, as a Traveller', () => {
    const s = joined();
    const add = (id: string, roleId: string) =>
      s.g.rejected(ST, { type: 'add_traveller', playerId: pid(id), roleId: roleId as never, alignment: 'good' });
    expect(add('zz', WANDERER)).toBe('No such player.');
    expect(
      s.g.rejected(ST, { type: 'add_traveller', playerId: ST, roleId: WANDERER as never, alignment: 'good' }),
    ).toBe('The Storyteller cannot be a Traveller.');
    expect(add('di', WANDERER)).toBe('That player is already seated.');
    expect(add('vi', 'empath')).toBe('That character is not a Traveller.');
  });

  it('an evil one added before the game learns the Demon with the evil team, not at once', () => {
    const s = scene(cast);
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'set_seating', order: s.state.seats.map((x) => x.playerId).filter((x) => x !== pid('vi')) });
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: WANDERER as never, alignment: 'evil' });
    expect(JSON.stringify(s.state.inbox.get(pid('vi')) ?? [])).not.toMatch(/The Demon/);
    s.start();
    expect(s.inbox('vi')).toContain('The Demon is: ann.');
  });

  it('an evil one in a game with no Demon in play is told so', () => {
    const s = scene({ bo: 'poisoner', cy: 'slayer', di: 't1', ed: 't2', fi: 't3' }).start().dawn();
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: WANDERER as never, alignment: 'evil' });
    expect(s.inbox('vi')).toContain('There is no Demon in play.');
  });

  it('a good one is told nothing; an evil one learns the Demon; both are shown in the seating once', () => {
    const s = joined();
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: WANDERER as never, alignment: 'good' });
    expect(s.inbox('vi').join(' ')).not.toMatch(/The Demon is/);
    expect(s.g.player(pid('vi')).history.at(-1)).toMatchObject({ reason: 'joined as a Traveller' });
    expect(s.state.publishedSeating.filter((id) => id === pid('vi'))).toHaveLength(1);
    // Gone and back again: still shown once.
    s.g.st({ type: 'remove_traveller', playerId: pid('vi') });
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: WANDERER as never, alignment: 'good' });
    expect(s.state.publishedSeating.filter((id) => id === pid('vi'))).toHaveLength(1);
    const evil = joined();
    evil.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: WANDERER as never, alignment: 'evil' });
    expect(evil.inbox('vi')).toContain('The Demon is: ann.');
  });

  it('only a Traveller is exiled or leaves; a dead one exiled is not killed again; one who leaves gives up the seat', () => {
    const s = joined();
    expect(s.g.rejected(ST, { type: 'exile_traveller', playerId: pid('di') })).toBe('Only a Traveller can be exiled.');
    expect(s.g.rejected(ST, { type: 'remove_traveller', playerId: pid('di') })).toBe('Only a Traveller can leave.');
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: WANDERER as never, alignment: 'good' });
    s.kill('vi');
    const deaths = s.state.events.filter((e) => e.kind === 'death').length;
    s.g.st({ type: 'exile_traveller', playerId: pid('vi') });
    expect(s.state.events.filter((e) => e.kind === 'death').length).toBe(deaths);
    expect(s.state.players.get(pid('vi'))?.life.cause).not.toBe('exile');
    s.g.st({ type: 'remove_traveller', playerId: pid('vi') });
    expect(s.state.seats.find((x) => x.playerId === pid('vi'))?.left).toEqual({ kind: 'day', n: 1 });
  });
});

describe('game end', () => {
  it('a suggestion is confirmed only if it is there, and dismissing it takes that one only, once', () => {
    const s = day();
    expect(s.g.rejected(ST, { type: 'confirm_game_end', key: 'no_demon' })).toBe('No such suggestion.');
    s.g.st({ type: 'mark_alive', playerId: pid('ann'), alive: false });
    s.g.st({ type: 'dismiss_game_end', key: 'other' });
    expect(s.state.gameEnd.map((g) => g.key)).toEqual(['no_demon']);
    s.g.st({ type: 'dismiss_game_end', key: 'no_demon' });
    s.g.st({ type: 'dismiss_game_end', key: 'no_demon' });
    expect(s.state.gameEnd).toEqual([]);
    expect(s.state.dismissedGameEnd).toEqual(['other', 'no_demon']);
  });

  it('the day can be forced only once the game has begun', () => {
    const s = scene(cast);
    expect(s.g.rejected(ST, { type: 'force_phase', phase: 'day' })).toBe('Begin the first night first.');
    // By day it is the same day still.
    const d = day();
    d.g.st({ type: 'force_phase', phase: 'day' });
    expect(d.state.phase).toEqual({ kind: 'day', n: 1 });
    // Ended by the Storyteller, with no winner.
    d.g.st({ type: 'force_phase', phase: 'ended' });
    expect(d.state.phase).toEqual({ kind: 'ended', reason: 'storyteller', winner: null });
  });
});
