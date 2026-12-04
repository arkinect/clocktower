// The steward's commands in autoplay, each refused at the wrong moment or for the wrong player, and allowed on the dot.
import { describe, expect, it } from 'vitest';
import { autopilotStep, DAWN_MS, questionsDue } from '../../src/phases/autoplay';
import { scene } from '../scenario';
import { table } from '../helpers/autoplay';
import { pid, ST } from '../helpers/game';
import { auto } from './lib';

const base = { ann: 'imp', bo: 'm1', cy: 't1', di: 't2', ed: 't3', flo: 't4', gus: 'o1' };
const TOO_EARLY = 'The night is not over yet.';
const nightPhase = (s: ReturnType<typeof auto>) => {
  const p = s.g.state.phase;
  if (p.kind !== 'night') throw new Error('Not a night');
  return p;
};

describe('the countdown', () => {
  it('opens with the full countdown, once; more time adds to what is left', () => {
    const g = table(7).sw({ type: 'deal' });
    g.sw({ type: 'open_night' });
    const p = () => (g.state.phase.kind === 'night' ? g.state.phase : null);
    expect(p()?.deadline).toBe(g.now + 300_000);
    expect(g.rejected(g.steward, { type: 'open_night' })).toBe('The night is already open.');
    const left = p()?.deadline as number;
    g.sw({ type: 'add_time', seconds: 60 });
    expect(p()?.deadline).toBe(left + 60_000);
  });

  it('skips a player on the dot of the countdown, not before, and not one who is done', () => {
    const s = auto(base);
    s.g.as(pid('cy'), { type: 'submit_night', actions: {} });
    const deadline = nightPhase(s).deadline as number;
    s.g.now = deadline - 2000;
    expect(s.g.rejected(s.g.steward, { type: 'skip_player', playerId: pid('di') })).toBe('Wait for the countdown.');
    s.g.now = deadline - 1000;
    expect(s.g.rejected(s.g.steward, { type: 'skip_player', playerId: pid('cy') })).toBe('They are done.');
    expect(s.g.rejected(s.g.steward, { type: 'skip_player', playerId: pid('zz') })).toBe('They are done.');
    s.g.sw({ type: 'skip_player', playerId: pid('di') });
    expect(nightPhase(s).submissions.get(pid('di'))?.byStoryteller).toBe(false);
  });

  it('a player away who chose nothing is given a choice when choices close', () => {
    const s = auto({ ...base, bo: 'poisoner' });
    s.g.sw({ type: 'set_away', playerId: pid('bo'), away: true });
    for (const id of s.g.ids.filter((x) => x !== pid('bo'))) {
      s.g.as(id, { type: 'submit_night', actions: {} }).autopilot();
    }
    expect(nightPhase(s).stage).toBe('review');
    expect(Object.values(nightPhase(s).submissions.get(pid('bo'))?.actions ?? {})).toHaveLength(1);
  });

  it('a player away is not waited for, and keeps a choice made before', () => {
    const s = auto({ ...base, bo: 'poisoner' });
    expect(s.g.console().night?.notDone).toBe(7);
    s.g.sw({ type: 'set_away', playerId: pid('cy'), away: true });
    expect(s.g.console().night?.notDone).toBe(6);
    const [spec] = s.g.view(pid('bo')).me.actions;
    s.g.as(pid('bo'), { type: 'submit_night', actions: { [spec?.key as string]: { values: [pid('di')] } } });
    s.g.sw({ type: 'set_away', playerId: pid('bo'), away: true });
    s.done();
    expect(Object.values(nightPhase(s).submissions.get(pid('bo'))?.actions ?? {})).toEqual([{ values: [pid('di')] }]);
  });

  it('once choices are closed, neither more time nor a skip', () => {
    const s = auto(base).done();
    expect(nightPhase(s).stage).toBe('review');
    expect(s.g.rejected(s.g.steward, { type: 'add_time', seconds: 60 })).toBe('You cannot do that right now.');
    s.g.wait(400);
    expect(s.g.rejected(s.g.steward, { type: 'skip_player', playerId: pid('cy') })).toBe(
      'You cannot do that right now.',
    );
  });
});

describe('dawn', () => {
  it('is called no sooner than 30 seconds after choices close, to the millisecond', () => {
    const s = auto(base);
    expect(s.g.rejected(s.g.steward, { type: 'call_dawn' })).toBe(TOO_EARLY);
    s.done();
    const closed = s.g.state.autoplay?.closedAt as number;
    s.g.now = closed + DAWN_MS - 2000;
    expect(s.g.rejected(s.g.steward, { type: 'call_dawn' })).toBe(TOO_EARLY);
    s.g.now = closed + DAWN_MS - 1000;
    s.g.sw({ type: 'call_dawn' });
    expect(s.g.state.phase.kind).toBe('day');
  });

  it('questions may be played on without once due, not a moment before, and not before choices close', () => {
    const s = auto({ ...base, cy: 'ravenkeeper' })
      .night()
      .dusk();
    // However long the choosing has taken.
    s.g.now += questionsDue(s.g.state, 0);
    expect(s.g.rejected(s.g.steward, { type: 'skip_questions' })).toBe(TOO_EARLY);
    s.done({ ann: ['cy'] });
    expect(s.g.open()).toHaveLength(1);
    const due = questionsDue(s.g.state, s.g.state.autoplay?.closedAt as number);
    s.g.now = due - 2000;
    expect(s.g.rejected(s.g.steward, { type: 'skip_questions' })).toBe(TOO_EARLY);
    s.g.now = due - 1000;
    s.g.sw({ type: 'skip_questions' });
    expect(s.g.open()).toEqual([]);
    expect([...nightPhase(s).answers.values()].map((x) => x.byStoryteller)).toEqual([false]);
  });

  it('says who died in the night and who is alive again', () => {
    const s = auto({ ...base, di: 'professor' })
      .night()
      .dusk();
    s.night({ ann: ['cy'] }).dusk();
    s.night({ ann: ['gus'], di: ['cy'] });
    expect(s.tell).toEqual(['gus died in the night.', 'cy is alive again.']);
    expect(s.alive('cy')).toBe(true);
  });

  it("the server has no step of its own in a Storyteller's game", () => {
    const s = scene({ ann: 'imp', bo: 'poisoner', cy: 'empath', di: 't1', ed: 't2' }).start();
    for (const id of ['ann', 'bo', 'cy', 'di', 'ed']) s.g.st({ type: 'mark_no_action', playerId: pid(id) });
    expect(autopilotStep(s.state)).toBeNull();
  });

  it('what the server does is refused until its moment', () => {
    const s = auto(base);
    expect(s.g.rejected(null, { type: 'auto_close' })).toBe('Not yet.');
    expect(s.g.rejected(null, { type: 'auto_answer' })).toBe('Not yet.');
  });
});

describe('by day', () => {
  const day = () => auto(base).night();

  it('only seated players nominate, are nominated, vote and are executed', () => {
    const s = day();
    const st = s.g.steward;
    expect(s.g.rejected(st, { type: 'nominate', nominator: pid('zz'), nominee: pid('cy') })).toBe(
      'Not a seated player.',
    );
    expect(s.g.rejected(st, { type: 'nominate', nominator: pid('cy'), nominee: pid('zz') })).toBe(
      'Not a seated player.',
    );
    s.nominate('cy', 'di');
    const id = s.g.console().day?.nominations.at(-1)?.id as number;
    expect(s.g.rejected(st, { type: 'count_vote', id, voters: [pid('ed'), pid('zz')] })).toBe('Not a seated player.');
    expect(s.g.rejected(st, { type: 'count_vote', id: id + 1, voters: [] })).toBe('No such nomination today.');
    expect(s.g.rejected(st, { type: 'execute', playerId: pid('zz'), yes: [] })).toBe('Not a seated player.');
  });
});

describe('the steward and the Storyteller', () => {
  it('the steward is handed to another player: anyone before the deal, a seated player after', () => {
    const g = table(7);
    expect(g.rejected(g.steward, { type: 'hand_steward', playerId: g.steward })).toBe('Choose another player.');
    expect(g.rejected(g.steward, { type: 'hand_steward', playerId: pid('zz') })).toBe('Choose another player.');
    g.sw({ type: 'hand_steward', playerId: pid('N1') });
    expect(g.state.stewardId).toBe(pid('N1'));
    // In the lobby nobody has a seat yet.
    const lobby = new (table(7).constructor as new (code: string) => typeof g)('L');
    for (const id of ['N0', 'N1'])
      lobby.as(null, { type: 'join', id: pid(id), name: id, rolePreference: 'none', wantsStoryteller: id === 'N0' });
    lobby.sw({ type: 'choose_autoplay' });
    expect(lobby.state.phase.kind).toBe('lobby');
    lobby.sw({ type: 'hand_steward', playerId: pid('N1') });
    expect(lobby.state.stewardId).toBe(pid('N1'));
    // In setup, one who has no seat.
    const setup = table(7);
    setup.sw({ type: 'steward_seating', order: setup.ids.filter((id) => id !== pid('N2')) });
    setup.sw({ type: 'hand_steward', playerId: pid('N2') });
    expect(setup.state.stewardId).toBe(pid('N2'));
    const s = auto(base).night();
    s.g.as(null, { type: 'join', id: pid('late'), name: 'late', rolePreference: 'none', wantsStoryteller: false });
    expect(s.g.rejected(s.g.steward, { type: 'hand_steward', playerId: pid('late') })).toBe(
      'The steward plays too, so choose a seated player.',
    );
    s.g.sw({ type: 'hand_steward', playerId: pid('cy') });
    expect(s.g.state.stewardId).toBe(pid('cy'));
  });

  it('refused: announcing a game not yet over, and away for a player not seated', () => {
    const s = auto(base).night();
    expect(s.g.rejected(s.g.steward, { type: 'announce_end' })).toBe('The game is not over.');
    expect(s.g.rejected(s.g.steward, { type: 'set_away', playerId: pid('zz'), away: true })).toBe(
      'Not a seated player.',
    );
  });

  it("refused in a Storyteller's game: taking it over, and the server's own steps", () => {
    const s = scene({ ann: 'imp', bo: 't1', cy: 't2', di: 't3', ed: 'm1' }).start();
    expect(s.g.rejected(pid('cy'), { type: 'accept_storyteller' })).toBe('You cannot do that now.');
    expect(s.g.rejected(null, { type: 'auto_close' })).toBe('This is not an autoplay game.');
    expect(s.g.rejected(null, { type: 'auto_answer' })).toBe('This is not an autoplay game.');
  });

  it('only the player offered the Storyteller may accept, and the offer can be withdrawn', () => {
    const s = auto(base).night();
    expect(s.g.rejected(s.g.steward, { type: 'offer_storyteller', playerId: pid('zz') })).toBe('No such player.');
    s.g.sw({ type: 'offer_storyteller', playerId: pid('cy') });
    expect(s.g.rejected(pid('di'), { type: 'accept_storyteller' })).toBe('You cannot do that now.');
    s.g.sw({ type: 'offer_storyteller', playerId: null });
    expect(s.g.rejected(pid('cy'), { type: 'accept_storyteller' })).toBe('You cannot do that now.');
    s.g.sw({ type: 'offer_storyteller', playerId: pid('cy') });
    s.execute('ann');
    expect(s.g.state.gameEnd.length).toBeGreaterThan(0);
    s.g.as(pid('cy'), { type: 'accept_storyteller' });
    expect(s.g.state.storytellerId).toBe(pid('cy'));
    // They start with nothing suggested: autoplay had already judged what was.
    expect(s.g.state.gameEnd).toEqual([]);
  });
});

describe('again', () => {
  it('playing again keeps the roles autoplay set aside, to give back if the mode is left', () => {
    const g = table(7);
    const dropped = g.state.autoplay?.dropped;
    expect(dropped?.length).toBeGreaterThan(0);
    g.sw({ type: 'deal' }).sw({ type: 'abandon' }).sw({ type: 'steward_play_again' });
    expect(g.state.autoplay?.dropped).toEqual(dropped);
  });
});

describe('making a game an autoplay one', () => {
  it('sets aside what autoplay cannot run, and has players told of a new character', () => {
    const s = scene({ ann: 'imp', bo: 'poisoner', cy: 'empath', di: 't1', ed: 't2' });
    s.g.st({ type: 'set_settings', notifyOnRoleChange: false });
    const script = s.state.script;
    s.g.st({ type: 'choose_autoplay' });
    const dropped = s.state.autoplay?.dropped ?? [];
    expect(dropped.length).toBeGreaterThan(0);
    expect(s.state.script).toEqual(script.filter((r) => !dropped.includes(r)));
    expect(s.state.settings.notifyOnRoleChange).toBe(true);
  });

  it('seats the steward, on the phones too once the seats are shown', () => {
    const s = scene({ ann: 'imp', bo: 'poisoner', cy: 'empath', di: 't1', ed: 't2' });
    s.g.st({ type: 'publish_seating' });
    s.g.st({ type: 'choose_autoplay' });
    expect(s.state.seats.at(-1)?.playerId).toBe(ST);
    expect(s.state.publishedSeating.at(-1)).toBe(ST);
  });
});
