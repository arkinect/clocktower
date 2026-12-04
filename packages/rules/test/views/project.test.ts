// What a player's phone and the Storyteller's console are sent: the phase, a player's own part, the roster, abilities
// and conditions, and the story day by day.
import { describe, expect, it } from 'vitest';
import { roleId, type RoleId } from '@ct/protocol';
import { createGame, defineRole, loadState, project, registerRole, saveState, storytellerView } from '../../src';
import { Reader } from '../../src/derive/reader';
import { phaseMoment, type GameState } from '../../src/model/state';
import { phaseView, playerView, story } from '../../src/views/project';
import { pid, ST } from '../helpers/game';
import { TOWN, TRAVELLER } from '../helpers/plain';
import { table } from '../helpers/autoplay';
import { scene, type Scene } from '../scenario';
import { auto } from '../autoplay/lib';

const FIVE = { ann: 'imp', bo: 't1', cy: 't2', di: 't3', ed: 'm1' };
const base = { ann: 'imp', bo: 'm1', cy: 't1', di: 't2', ed: 't3', flo: 't4', gus: 'o1' };
const me = (s: { state: GameState }, name: string) => playerView(s.state, pid(name), 0).me;
const view = (s: { state: GameState }, name: string) => playerView(s.state, pid(name), 0);
const grimoire = (s: Scene) => storytellerView(s.state, ST, { now: 0 });
const storyOf = (s: Scene) => story(s.state, new Reader(s.state, phaseMoment(s.state)));

describe('the phase', () => {
  it('its number, stage and deadline only at night or by day, and how it ended only once it has', () => {
    const s = scene(FIVE);
    expect(phaseView(s.state)).toEqual({
      kind: 'setup',
      n: -1,
      stage: null,
      deadline: null,
      winner: null,
      endedReason: null,
    });
    s.start();
    const night = phaseView(s.state);
    expect(night).toMatchObject({ kind: 'night', n: 0, stage: 'collecting', winner: null, endedReason: null });
    expect(night.deadline).toEqual(s.night.deadline);
    s.dawn();
    expect(phaseView(s.state)).toEqual({
      kind: 'day',
      n: 1,
      stage: null,
      deadline: null,
      winner: null,
      endedReason: null,
    });
    s.g.st({ type: 'end_game', winner: 'good' });
    expect(phaseView(s.state)).toMatchObject({ kind: 'ended', n: -1, winner: 'good', endedReason: 'storyteller' });
  });

  it("in autoplay, one screen from a player's submission to dawn; while picking, and in a Storyteller's game, the stage shows", () => {
    const { g } = auto(base);
    const stage = (name: string) => g.view(pid(name)).phase.stage;
    expect(stage('cy')).toBe('collecting');
    expect(g.view(pid('cy')).phase.deadline).not.toBeNull();
    g.as(pid('cy'), { type: 'submit_night', actions: {} });
    expect([stage('cy'), stage('di')]).toEqual([null, 'collecting']);
    expect(g.view(pid('cy')).phase.deadline).toBeNull();
    const told = scene(FIVE).start();
    told.g.as(pid('bo'), { type: 'submit_night', actions: {} });
    expect(view(told, 'bo').phase.stage).toBe('collecting');
  });
});

describe("a player's own part", () => {
  it('is for players in the game only', () => {
    expect(() => playerView(scene(FIVE).state, pid('zz'), 0)).toThrow(`No player ${pid('zz')}`);
  });

  it('before the game starts: no character, no messages, no deaths, nothing granted', () => {
    const s = scene({ ...FIVE, bo: 'mayor' }, { extra: ['mayor'] });
    expect(me(s, 'bo')).toMatchObject({ role: null, messages: [], grants: [] });
    expect(view(s, 'bo').deadAtDawn).toEqual([]);
    s.start();
    expect(me(s, 'bo').role?.name).toBe('Mayor');
  });

  it("asks a player only while choosing, and questions only once choices close and only that player's", () => {
    const s = scene({ ann: 'imp', bo: 'ravenkeeper', cy: 't2', di: 't3', ed: 'm1' });
    s.start();
    expect(me(s, 'bo')).toMatchObject({ questions: [] });
    s.dawn().dusk();
    expect(me(s, 'ann').actions.length).toBeGreaterThan(0);
    s.submit({ ann: ['bo'] });
    // The Ravenkeeper is dying, but nothing is asked until the Storyteller closes the choices.
    expect(me(s, 'bo').questions).toEqual([]);
    s.review();
    expect(me(s, 'ann').actions).toEqual([]);
    expect(me(s, 'bo').questions).toHaveLength(1);
    expect(me(s, 'cy').questions).toEqual([]);
    const asked = grimoire(s).review?.questions ?? [];
    expect(asked.map((q) => [q.playerId, 'phone' in q])).toEqual([[pid('bo'), false]]);
  });

  it('autoplay: whoever has no night action picks any seated player, to no end', () => {
    const { g } = auto(base);
    expect(g.view(pid('cy')).me.actions).toEqual([
      {
        key: 'decoy',
        roleId: null,
        title: 'No night action tonight',
        prompt: 'Choose any player, so that everyone takes as long. It does nothing.',
        fields: [{ kind: 'player', label: 'Player', options: g.state.seats.map((x) => x.playerId) }],
        distinct: false,
        allowDecline: false,
      },
    ]);
  });

  it('autoplay: while players learn their characters, the stage says so', () => {
    const g = table(7).sw({ type: 'deal' });
    expect(g.view(g.ids[1]!).phase.stage).toBe('briefing');
  });

  it('someone not seated is asked nothing at night', () => {
    const s = scene(FIVE);
    s.start();
    s.g.as(null, { type: 'join', id: pid('hal'), name: 'hal', rolePreference: 'none', wantsStoryteller: false });
    expect(me(s, 'hal')).toMatchObject({ seated: false, actions: [] });
  });

  it('autoplay: a day prompt only by day, while the day is open', () => {
    const s = auto({ ...base, bo: 'mezepheles' }).night();
    const prompts = () => s.g.view(pid('bo')).me.dayPrompts;
    expect(prompts()).toHaveLength(1);
    s.execute(null);
    expect(prompts()).toBeUndefined();
    s.g.sw({ type: 'begin_night' });
    expect(prompts()).toBeUndefined();
  });

  it('autoplay: told they are offered the Storyteller, and nobody else', () => {
    const s = auto(base).night();
    s.g.sw({ type: 'offer_storyteller', playerId: pid('cy') });
    expect(s.g.view(pid('cy')).me.offeredStoryteller).toBe(true);
    expect(s.g.view(pid('di')).me.offeredStoryteller).toBeUndefined();
  });
});

describe('the table', () => {
  it('who is the Storyteller, and whether the game has one', () => {
    const s = scene(FIVE);
    expect(
      view(s, 'bo')
        .players.filter((p) => p.isStoryteller)
        .map((p) => p.id),
    ).toEqual([ST]);
    expect(view(s, 'bo').hasStoryteller).toBe(true);
    const g = createGame('L', 0);
    const lobby = { ...g, players: new Map(g.players) } as GameState;
    lobby.players.set(pid('ann'), scene(FIVE).state.players.get(pid('ann')) as never);
    expect(playerView(lobby, pid('ann'), 0).hasStoryteller).toBe(false);
    expect(auto(base).g.view(pid('cy')).hasStoryteller).toBe(true);
  });

  it("the deaths at dawn, and the night's deaths announced only when the setting says so", () => {
    const s = scene(FIVE);
    s.start().dawn().dusk();
    s.submit({ ann: ['bo'] });
    s.dawn();
    expect(view(s, 'cy').deadAtDawn).toEqual([pid('bo')]);
    expect(view(s, 'cy').announcedDeaths).toBeNull();
    s.g.st({ type: 'set_settings', announceDeaths: true });
    expect(view(s, 'cy').announcedDeaths).toEqual([pid('bo')]);
  });

  it('who was exiled', () => {
    const s = scene(FIVE).start().dawn();
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: TRAVELLER[0] as RoleId, alignment: 'good' });
    const exiled = () =>
      view(s, 'bo')
        .players.filter((p) => p.exiled)
        .map((p) => p.name);
    expect(exiled()).toEqual([]);
    s.g.st({ type: 'exile_traveller', playerId: pid('vi') });
    expect(exiled()).toEqual(['vi']);
    expect(grimoire(s).dayEvents.find((e) => e.kind === 'exile')).toMatchObject({
      text: 'vi was exiled.',
      playerId: pid('vi'),
    });
  });

  it('autoplay: the deaths of the night just gone, when the setting says so', () => {
    const s = auto(base);
    s.g.sw({ type: 'steward_settings', announceDeaths: true });
    s.night()
      .dusk()
      .night({ ann: ['cy'] });
    expect(s.g.view(pid('bo')).announcedDeaths).toEqual([pid('cy')]);
  });

  it('only characters the app knows are on the script', () => {
    const s = scene(FIVE);
    const odd = { ...s.state, script: [...s.state.script, 'no-such-role'] } as GameState;
    expect(playerView(odd, pid('bo'), 0).script).toEqual(s.state.script);
    expect(project(odd, ST, { now: 0 }).script).toEqual(s.state.script);
  });
});

describe("the Storyteller's abilities and conditions", () => {
  it('an ability: from which night or day, a day reminder, and what it says of itself', () => {
    const s = scene({ ...FIVE, bo: 'mayor' }, { extra: ['mayor'] });
    s.start();
    const ability = (name: string) => grimoire(s).players.find((p) => p.name === name)?.abilities[0];
    expect(ability('bo')).toMatchObject({ dayReminder: true, summary: [] });
    expect(ability('di')).toMatchObject({ dayReminder: false });
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: TOWN[4] as RoleId });
    expect(ability('cy')?.from).toBe('Night 0');
    s.dawn();
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: TOWN[5] as RoleId });
    expect(ability('cy')?.from).toBe('Day 1');
  });

  it('a condition: named or not, and from which ability', () => {
    const s = scene({ ...FIVE, ed: 'poisoner' });
    s.start();
    s.submit({ ed: ['cy'] });
    s.review();
    s.g.st({ type: 'add_condition', target: pid('di'), condition: 'drunk' });
    const conditions = (name: string) => grimoire(s).players.find((p) => p.name === name)?.conditions ?? [];
    expect(conditions('di')[0]).toMatchObject({
      type: 'drunk',
      name: null,
      label: 'drunk',
      sourceLabel: 'Storyteller',
    });
  });
});

describe('the story', () => {
  it('each day in order before its night, with what happened that day in words', () => {
    const s = scene(FIVE);
    s.start().dawn();
    s.nominate('bo', 'ann');
    s.g.st({ type: 'record_vote', nominee: pid('ann'), voters: [pid('bo'), pid('cy')], count: 2 });
    s.g.st({ type: 'record_vote', nominee: pid('ann'), voters: [], count: null });
    s.g.st({ type: 'record_statement', playerId: pid('cy'), text: 'I am the Chef.' });
    s.kill('di');
    s.g.st({ type: 'mark_alive', playerId: pid('di'), alive: true });
    s.execute(null);
    expect(grimoire(s).dayEvents.map((e) => e.text)).toEqual([
      'bo nominated ann.',
      'Vote on ann: 2.',
      'Vote on ann.',
      'cy stated: I am the Chef.',
      'di died (storyteller).',
      'di came back to life.',
      'No execution today.',
    ]);
    s.execute('bo');
    expect(grimoire(s).dayEvents.at(-1)?.text).toBe('bo is to be executed as the night starts.');
    s.dusk().dawn();
    const entries = storyOf(s);
    expect(entries.map((e) => `${e.kind} ${e.n}`)).toEqual(['night 0', 'day 1', 'night 1', 'day 2']);
    const day = entries[1];
    expect(day?.kind === 'day' && day.other).toEqual([
      'bo nominated ann.',
      'Vote on ann: 2.',
      'Vote on ann.',
      'cy stated: I am the Chef.',
      'di came back to life.',
    ]);
    expect(day?.kind === 'day' && day.execution).toEqual({ playerId: pid('bo'), died: true });
    expect(day?.kind === 'day' && day.deaths).toEqual([
      { playerId: pid('di'), cause: 'storyteller' },
      { playerId: pid('bo'), cause: 'execution' },
    ]);
  });

  it('a day says who was executed, and whether they died', () => {
    const s = scene(FIVE);
    s.start().dawn();
    s.execute('bo', false).dusk();
    const day = storyOf(s).find((e) => e.kind === 'day' && e.n === 1);
    expect(day?.kind === 'day' && day.execution).toEqual({ playerId: pid('bo'), died: false });
  });

  it('autoplay: the nominations, votes and claims of each day, as the steward recorded them', () => {
    const s = auto({ ...base, cy: 'slayer' }).night();
    s.nominate('cy', 'ann').vote('bo', 'di');
    s.nominate('di', 'bo').vote();
    s.nominate('ed', 'flo');
    s.claim('slayer', 'shot', 'cy', 'bo');
    s.dusk();
    s.g.sw({ type: 'abandon' });
    const day = s.g.console().revealed?.story.find((e) => e.kind === 'day' && e.n === 1);
    expect(day?.kind === 'day' && day.other).toEqual([
      'cy nominates ann. 2 voted: bo, di.',
      'di nominates bo. 0 voted.',
      'ed nominates flo.',
      'cy shoots bo. Nothing happens.',
    ]);
  });
});

describe("the Storyteller's console", () => {
  const FABLED = (() => {
    const d = defineRole({ id: roleId('p-fabled'), name: 'Fabled', type: 'fabled', abilityText: 'Nothing.' });
    registerRole(d);
    return d.id;
  })();

  it('the seated in seat order, then anyone else, not the Storyteller; who is connected, impaired, or gone', () => {
    const s = scene(FIVE).start().dawn();
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'add_condition', target: pid('cy'), condition: 'poisoned' });
    const at = storytellerView(s.state, ST, { now: 0, presence: { [pid('bo')]: true } }).players;
    expect(at.map((p) => [p.name, p.seat, p.connected, p.impaired, p.departed])).toEqual([
      ['ann', 0, false, false, false],
      ['bo', 1, true, false, false],
      ['cy', 2, false, true, false],
      ['di', 3, false, false, false],
      ['ed', 4, false, false, false],
      ['vi', null, false, false, false],
    ]);
    expect(at.find((p) => p.name === 'cy')?.causes.length).toBeGreaterThan(0);
    expect(at.find((p) => p.name === 'bo')?.causes).toEqual([]);
    expect(at.find((p) => p.name === 'vi')?.causes).toEqual([]);
    expect(at.map((p) => p.conditions.length)).toEqual([0, 0, 1, 0, 0, 0]);
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: TRAVELLER[0] as RoleId, alignment: 'good' });
    s.g.st({ type: 'remove_traveller', playerId: pid('vi') });
    expect(grimoire(s).players.find((p) => p.name === 'vi')?.departed).toBe(true);
  });

  it('what each believing character may be told, for them only', () => {
    const s = scene({ ...FIVE, di: 'drunk' });
    expect(Object.keys(grimoire(s).setup.believedOptions)).toEqual([pid('di')]);
  });

  it("the night's board: who wakes, and who has chosen and how; nothing by day", () => {
    const s = scene({ ...FIVE, ed: 'poisoner' }).start();
    const poison = { [s.specs('ed')[0]?.key as string]: { values: [pid('cy')] } };
    s.g.as(pid('ed'), { type: 'submit_night', actions: poison });
    s.g.st({ type: 'submit_for', playerId: pid('ann'), actions: {} });
    const board = grimoire(s).board;
    const row = (name: string) => board.find((b) => b.playerId === pid(name));
    expect(row('ed')).toMatchObject({
      wakes: [{ roleId: 'poisoner', title: 'Poisoner' }],
      submitted: true,
      byStoryteller: false,
      submission: poison,
    });
    expect(row('ann')).toMatchObject({ submitted: true, byStoryteller: true });
    expect(row('bo')).toMatchObject({ submitted: false, byStoryteller: false, submission: null });
    s.dawn();
    expect(grimoire(s).board).toEqual([]);
  });

  it('the review only once choices close, with the players the Storyteller marked as malfunctioning or not', () => {
    const s = scene(FIVE).start();
    expect(grimoire(s).review).toBeNull();
    s.review();
    s.g.st({ type: 'adjust_malfunctions', add: [pid('bo')], remove: [pid('cy')] });
    expect(grimoire(s).review?.malfunctionAdjust).toEqual({ add: [pid('bo')], remove: [pid('cy')] });
  });

  it("today's notes, and nobody else's day's; the day's actions, notices and events only by day", () => {
    const s = scene({ ...FIVE, bo: 'slayer' }, { extra: ['slayer'] })
      .start()
      .dawn();
    s.g.st({ type: 'set_notes', text: 'Day one.' });
    s.g.st({ type: 'record_statement', playerId: pid('cy'), text: 'I am the Chef.' });
    expect(grimoire(s).notes).toBe('Day one.');
    expect(grimoire(s).dayActions.find((d) => d.roleId === 'slayer')).toMatchObject({
      title: 'Slayer (bo)',
      clearable: true,
    });
    s.dusk();
    expect(grimoire(s)).toMatchObject({ notes: '', dayActions: [], dayNotices: [], dayEvents: [] });
    s.dawn();
    expect(grimoire(s)).toMatchObject({ notes: '', dayEvents: [] });
  });

  it("the Storyteller's own characters, not the players'", () => {
    const s = scene(FIVE, { extra: [FABLED] });
    s.g.st({ type: 'set_storyteller_characters', roleIds: [FABLED] });
    expect(grimoire(s).storytellerAbilities.map((a) => [a.roleId, a.origin])).toEqual([[FABLED, 'storyteller']]);
    // Held by the Storyteller, which a saved game keeps.
    expect(loadState(saveState(s.state)).state).toEqual(s.state);
  });
});

describe('the story, day by day', () => {
  it('nothing before the first night is over; a day with nothing in it is still a day', () => {
    const s = scene(FIVE);
    expect(storyOf(s)).toEqual([]);
    s.start();
    expect(storyOf(s)).toEqual([]);
    s.dawn().dusk().dawn();
    expect(storyOf(s).map((e) => `${e.kind} ${e.n}`)).toEqual(['night 0', 'day 1', 'night 1', 'day 2']);
  });

  it("each day's execution and deaths are its own, not the night's or another day's", () => {
    const s = scene(FIVE).start().dawn();
    s.execute('bo');
    s.g.st({ type: 'record_statement', playerId: pid('cy'), text: 'Too late.' });
    s.dusk();
    s.submit({ ann: ['cy'] });
    s.dawn();
    s.g.st({ type: 'record_statement', playerId: pid('di'), text: 'Day two.' });
    expect(grimoire(s).dayEvents.map((e) => e.text)).toEqual(['di stated: Day two.']);
    s.execute('di').dusk().dawn();
    const days = storyOf(s).flatMap((e) => (e.kind === 'day' ? [e] : []));
    expect(days.map((d) => [d.execution?.playerId, d.deaths.map((x) => x.playerId)])).toEqual([
      [pid('bo'), [pid('bo')]],
      [pid('di'), [pid('di')]],
      [undefined, []],
    ]);
    expect(days.map((d) => d.other)).toEqual([['cy stated: Too late.'], ['di stated: Day two.'], []]);
  });

  it("autoplay: each day's own record, and a nomination taken back", () => {
    const s = auto(base).night();
    s.nominate('cy', 'ann');
    s.g.sw({ type: 'undo_nomination', id: s.g.console().day?.nominations[0]?.id as number });
    s.dusk().night();
    s.nominate('di', 'bo');
    s.dusk();
    s.g.sw({ type: 'abandon' });
    const days = (s.g.console().revealed?.story ?? []).flatMap((e) => (e.kind === 'day' ? [e] : []));
    expect(days.map((d) => d.other)).toEqual([
      ['cy nominates ann.', "cy's nomination of ann was entered by mistake."],
      ['di nominates bo.'],
    ]);
  });
});
