// The steward's console, field by field: the night's clock, the day, what the table was told, the story, the roster.
import { describe, expect, it } from 'vitest';
import type { RoleId } from '@ct/protocol';
import { nextChangeAt, stewardView } from '../../src';
import { Reader } from '../../src/derive/reader';
import { phaseMoment } from '../../src/model/state';
import { publicStory } from '../../src/views/steward';
import { scriptFit } from '../../src/setup/deal';
import { autoScript, table, type AutoGame } from '../helpers/autoplay';
import { pid, type TestGame } from '../helpers/game';
import { TOWN } from '../helpers/plain';
import { scene } from '../scenario';
import { auto } from '../autoplay/lib';

const base = { ann: 'imp', bo: 'm1', cy: 't1', di: 't2', ed: 't3', flo: 't4', gus: 'o1' };
const slayer = { ...base, cy: 'slayer' };
const deadlineOf = (g: AutoGame) => {
  const p = g.state.phase;
  return p.kind === 'night' ? (p.deadline as number) : NaN;
};
const closedAt = (g: AutoGame) => g.state.autoplay?.closedAt as number;
const story = (g: AutoGame) => publicStory(g.state, new Reader(g.state, phaseMoment(g.state)));

describe('the night', () => {
  it('is shown once choices open, and not while players learn their characters, nor by day', () => {
    const g = table(7).sw({ type: 'deal' });
    expect(g.console().night).toBeNull();
    g.as(g.ids[1]!, { type: 'seen_role' });
    expect(g.console().seenRole).toEqual({ seen: 1, of: 7 });
    g.sw({ type: 'open_night' });
    expect(g.console()).toMatchObject({ seenRole: null, night: { closed: false } });
    const s = auto(base).night();
    expect(s.g.console()).toMatchObject({ seenRole: null, night: null });
  });

  it('names the late from the dot of the countdown, and nobody once choices close', () => {
    const { g } = auto(base);
    const deadline = deadlineOf(g);
    g.now = deadline - 1;
    expect(g.console().night?.names).toBeNull();
    g.now = deadline;
    expect(g.console().night?.names).toHaveLength(7);
    for (const id of g.ids) g.as(id, { type: 'submit_night', actions: {} }).autopilot();
    expect(g.console().night).toMatchObject({ closed: true, notDone: 0, names: null });
  });

  it('offers dawn from the dot, says when, and lets questions be skipped from the dot they are due', () => {
    const s = auto({ ...base, cy: 'ravenkeeper' })
      .night()
      .dusk()
      .done({ ann: ['cy'] });
    const closed = closedAt(s.g);
    expect(s.g.console().night).toMatchObject({ dawnAt: closed + 30_000, dawn: 'soon' });
    s.g.now = closed + 30_000;
    expect(s.g.console().night).toMatchObject({ dawn: 'waiting', canSkip: false });
    s.g.now = closed + 119_999;
    expect(s.g.console().night?.canSkip).toBe(false);
    s.g.now = closed + 120_000;
    expect(s.g.console().night?.canSkip).toBe(true);
  });

  it('dawn is ready on the dot when nobody is asked anything', () => {
    const s = auto(base).night().dusk().done();
    const closed = closedAt(s.g);
    s.g.now = closed + 29_999;
    expect(s.g.console().night?.dawn).toBe('soon');
    s.g.now = closed + 30_000;
    expect(s.g.console().night?.dawn).toBe('ready');
  });

  it('says whether the server is stuck, as a yes or a no', () => {
    const { g } = auto(base);
    const view = (stuck?: boolean) =>
      stewardView(g.state, g.steward, { now: g.now, ...(stuck === undefined ? {} : { stuck }) }).night?.stuck;
    expect([view(), view(false), view(true)]).toEqual([false, false, true]);
  });

  it("the clock: nothing in a Storyteller's game, nor in a steward's by day", () => {
    const told = scene({ ann: 'imp', bo: 't1', cy: 't2', di: 't3', ed: 't4' }).start();
    expect(nextChangeAt(told.state, 0)).toBeNull();
    const s = auto(base).night();
    expect(nextChangeAt(s.g.state, 0)).toBeNull();
  });
});

describe('the day', () => {
  it('each nomination with its vote, if any', () => {
    const s = auto(base).night();
    s.nominate('cy', 'ann').vote('bo', 'di');
    s.nominate('di', 'bo');
    expect(s.g.console().day?.nominations.map((x) => x.vote)).toEqual([
      { voters: [pid('bo'), pid('di')], needed: 4 },
      null,
    ]);
  });

  it("what can be claimed, with its fields, and today's claims, not another day's nor a nomination", () => {
    const s = auto(slayer).night();
    s.nominate('di', 'bo');
    expect(s.g.console().day?.claims).toEqual([
      {
        roleId: 'slayer',
        claim: 'shot',
        title: 'Slayer shot',
        fields: ['Shooter', 'Target'],
        confirm: '{0} shoots {1}',
      },
    ]);
    s.claim('slayer', 'shot', 'cy', 'bo');
    expect(s.g.console().day?.claimed).toEqual([{ text: 'cy shoots bo.', lines: ['Nothing happens.'] }]);
    s.dusk().night();
    expect(s.g.console().day?.claimed).toEqual([]);
  });

  it('is not shown at night', () => {
    const s = auto(base).night().dusk();
    expect(s.g.console().day).toBeNull();
  });
});

describe('what the table is told', () => {
  it('the latest thing today that had something to say, and nothing at night or from another day', () => {
    const s = auto(slayer).night();
    expect(s.tell).toEqual(['Nobody died in the night.']);
    // A nomination says nothing of its own here.
    s.nominate('di', 'bo');
    expect(s.tell).toEqual(['Nobody died in the night.']);
    s.claim('slayer', 'shot', 'cy', 'bo');
    expect(s.tell).toEqual(['cy shoots bo.', 'Nothing happens.']);
    s.dusk();
    expect(s.tell).toEqual([]);
  });
});

describe('the public story', () => {
  it('day by day: what was said, each nomination with its vote, and nothing for one not voted on', () => {
    const s = auto(slayer).night();
    s.nominate('cy', 'ann').vote('bo', 'di');
    s.nominate('di', 'bo').vote();
    s.nominate('ed', 'flo');
    s.claim('slayer', 'shot', 'cy', 'bo');
    s.dusk().night();
    expect(story(s.g)).toEqual([
      {
        n: 1,
        lines: [
          'Nobody died in the night.',
          'cy nominates ann.',
          '2 voted for ann (bo, di). 4 needed.',
          'di nominates bo.',
          '0 voted for bo. 4 needed.',
          'ed nominates flo.',
          'cy shoots bo.',
          'Nothing happens.',
          'Nobody is executed.',
        ],
      },
      { n: 2, lines: expect.arrayContaining([expect.stringContaining('died')]) as unknown as string[] },
    ]);
    expect(s.g.console().publicStory).toEqual(story(s.g));
  });
});

describe('the end', () => {
  it("shows each player's character, what a Drunk believed, and the bluffs", () => {
    const s = auto(
      { ...base, gus: 'drunk' },
      {
        setup: (g: TestGame) => {
          g.st({ type: 'set_believed', playerId: pid('gus'), roleId: TOWN[4] as RoleId });
          g.st({ type: 'set_bluffs', roleIds: TOWN.slice(5, 8) });
        },
      },
    ).night();
    s.g.sw({ type: 'abandon' });
    const revealed = s.g.console().revealed;
    const who = (n: string) => revealed?.players.find((p) => p.name === n);
    expect(who('gus')).toMatchObject({ character: 'drunk', believed: TOWN[4] });
    expect(who('cy')?.believed).toBeNull();
    expect(revealed?.bluffs).toEqual(s.g.state.setup.bluffs);
    expect(revealed?.bluffs.length).toBeGreaterThan(0);
  });
});

describe('the roster', () => {
  it('the seated in seat order, then anyone else with no seat; who is connected, and who is away', () => {
    const s = auto(base).night();
    s.g.as(null, { type: 'join', id: pid('hal'), name: 'hal', rolePreference: 'none', wantsStoryteller: false });
    s.g.sw({ type: 'set_away', playerId: pid('cy'), away: true });
    const view = stewardView(s.g.state, s.g.steward, { now: s.g.now, presence: { [pid('bo')]: true } });
    expect(view.players.map((p) => [p.name, p.seat, p.connected, p.away])).toEqual([
      ['ann', 0, false, false],
      ['bo', 1, true, false],
      ['cy', 2, false, true],
      ['di', 3, false, false],
      ['ed', 4, false, false],
      ['flo', 5, false, false],
      ['gus', 6, false, false],
      ['hal', null, false, false],
    ]);
  });

  it('how well the script fits the table, in the lobby and in setup only', () => {
    const lobby = new (table(7).constructor as new (code: string) => AutoGame)('L');
    lobby.as(null, { type: 'join', id: pid('N0'), name: 'N0', rolePreference: 'none', wantsStoryteller: true });
    lobby.sw({ type: 'choose_autoplay' });
    expect(lobby.state.phase.kind).toBe('lobby');
    expect(lobby.console().setup.fit).toEqual(scriptFit(lobby.state));
    expect(lobby.console().setup.fit.length).toBeGreaterThan(0);
    const g = table(7, autoScript().slice(0, 3));
    expect(g.console().setup.fit).toEqual(scriptFit(g.state));
    expect(g.console().setup.fit.length).toBeGreaterThan(0);
    // A game under way whose script would not do for a new deal says nothing of it.
    const s = auto(base).night();
    const short = { ...s.g.state, script: s.g.state.script.slice(0, 3) };
    expect(scriptFit(short).length).toBeGreaterThan(0);
    expect(stewardView(short, s.g.steward, { now: s.g.now }).setup.fit).toEqual([]);
  });

  it('only characters the app knows are on the script', () => {
    const { g } = auto(base);
    const odd = { ...g.state, script: [...g.state.script, 'no-such-role' as RoleId] };
    expect(stewardView(odd, g.steward, { now: g.now }).script).toEqual(g.state.script);
  });

  it('an offer of the Storyteller, and the game over', () => {
    const s = auto(base).night();
    expect(s.g.console()).toMatchObject({ offered: null, over: null });
    s.g.sw({ type: 'offer_storyteller', playerId: pid('cy') });
    expect(s.g.console().offered).toEqual(s.g.state.autoplay?.offered);
    expect(s.g.console().offered).not.toBeNull();
  });
});
