// One live game driven directly, with stand-in sockets: what is sent, when a step is stuck, failures, and eviction.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Command, PlayerId, ServerMessage, View } from '@ct/protocol';
import { createGame, nextChangeAt } from '@ct/rules';
import { Games, IDLE_MS, LiveGame, newPlayerId, type Client } from '../src/games/manager';
import { Store } from '../src/store/store';
import { testConfig } from './helpers/client';

afterEach(() => vi.restoreAllMocks());

const limits = testConfig().limits;
const quiet = { command: () => undefined, failed: () => undefined };

interface Fake extends Client {
  sent: ServerMessage[];
  closed: number;
}
const socket = (playerId: string): Fake => ({
  playerId,
  lastView: null,
  sent: [],
  closed: 0,
  send(m) {
    this.sent.push(m);
  },
  close() {
    this.closed++;
  },
});

function game(audit = quiet, onRemoved: (code: string, id: string) => void = () => undefined) {
  return new LiveGame(createGame('g', 0), new Store(':memory:'), limits, onRemoved, audit, 0, 0);
}

async function ok(g: LiveGame, actor: string | null, command: Command) {
  const res = await g.submit(actor as PlayerId | null, command);
  if (!res.ok) throw new Error(`${command.type}: ${res.error}`);
}

/** Players joined, the first as Storyteller. */
async function joined(g: LiveGame, n: number) {
  const ids: string[] = Array.from({ length: n }, () => newPlayerId());
  for (const [i, id] of ids.entries()) {
    await ok(g, null, {
      type: 'join',
      id: id as PlayerId,
      name: `P${i}`,
      rolePreference: 'none',
      wantsStoryteller: i === 0,
    });
  }
  return ids;
}

/** An autoplay game at night, its choices open. The first player is the steward. */
async function autoplayNight() {
  const g = game();
  const ids = await joined(g, 7);
  const [steward] = ids as [string];
  await ok(g, steward, { type: 'choose_autoplay' });
  await ok(g, steward, { type: 'steward_open_setup' });
  await ok(g, steward, { type: 'deal' });
  await ok(g, steward, { type: 'open_night' });
  return { g, ids, steward };
}

describe("the steward's view", () => {
  it('is not sent again only because the clock moved', async () => {
    const { g, steward } = await autoplayNight();
    const c = socket(steward);
    g.add(c);
    const before = c.sent.length;
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 1000);
    g.broadcast();
    expect(c.sent.length).toBe(before);
  });

  it('says nothing is stuck while the app has nothing to do', async () => {
    const { g, steward } = await autoplayNight();
    const view = g.viewFor(steward) as Extract<View, { kind: 'steward' }>;
    expect(view.night?.stuck).toBe(false);
  });
});

describe('a failure', () => {
  it('in telling the server a player was removed is logged, and the game goes on', async () => {
    const failed = vi.fn();
    const g = game({ command: () => undefined, failed }, () => {
      throw new Error('boom');
    });
    const [st, ann] = (await joined(g, 2)) as [string, string];
    await ok(g, st, { type: 'remove_player', playerId: ann as PlayerId });
    expect(failed).toHaveBeenCalledWith(ann, 'removed', expect.any(Error));
    expect(g.state.players.has(ann as PlayerId)).toBe(false);
  });
});

describe('sockets', () => {
  it('a player not in the game has no view, and their socket is sent nothing and kept open', async () => {
    const g = game();
    expect(g.viewFor('nobody')).toBeNull();
    const c = socket('nobody');
    g.add(c);
    g.broadcast();
    expect([c.sent, c.closed]).toEqual([[], 0]);
  });

  it('a player keeps their card table until their last socket goes, and may sit once choices close', async () => {
    const failed = vi.fn();
    const g = game({ command: () => undefined, failed });
    const ids = await joined(g, 6);
    const [st, ...players] = ids as [string, ...string[]];
    await ok(g, st, { type: 'open_setup' });
    await ok(g, st, { type: 'suggest_distribution' });
    await ok(g, st, { type: 'suggest_bluffs' });
    await ok(g, st, { type: 'begin_first_night', force: true });
    await ok(g, st, { type: 'open_collecting' });
    // The deal is random: Ann is whoever may submit with no choice to make, and Bo is anyone else.
    let ann: string | undefined;
    for (const p of players) {
      if (!ann && (await g.submit(p as PlayerId, { type: 'submit_night', actions: {} })).ok) ann = p;
    }
    const bo = players.find((p) => p !== ann) as string;
    if (!ann) throw new Error('nobody could submit without a choice');
    const one = socket(ann);
    const two = socket(ann);
    g.add(one);
    g.add(two);
    g.cards.handle(ann, { type: 'sit' });
    expect(g.cards.peek(ann).table).not.toBeNull();
    g.remove(one);
    expect(g.cards.peek(ann).table).not.toBeNull();
    // Another player's socket is not hers.
    g.add(socket(bo));
    g.remove(two);
    expect(g.cards.peek(ann).table).toBeNull();
    // Bo chose nothing, but once choices are closed there is nothing left for them to do.
    g.cards.handle(bo, { type: 'sit' });
    expect(g.cards.peek(bo).table).toBeNull();
    await ok(g, st, { type: 'close_collecting', force: true });
    // Someone who joins at night has no seat in the game, so none at the cards.
    const late = newPlayerId();
    await ok(g, null, {
      type: 'join',
      id: late as PlayerId,
      name: 'Late',
      rolePreference: 'none',
      wantsStoryteller: false,
    });
    g.cards.handle(late, { type: 'sit' });
    expect(g.cards.peek(late).table).toBeNull();
    // A card table that fails in its own time, here in sending to Bo, is reported as the cards'.
    let broken = false;
    g.add({
      ...socket(bo),
      send(m) {
        if (broken && m.type === 'cards') throw new Error('no cards');
      },
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      g.cards.handle(bo, { type: 'sit' });
      expect(g.cards.peek(bo).table).not.toBeNull();
      broken = true;
      for (let i = 0; i < 50 && !failed.mock.calls.length; i++) vi.advanceTimersToNextTimer();
      expect(failed).toHaveBeenCalledWith(null, 'cards', new Error('no cards'));
    } finally {
      broken = false;
      g.cards.reset();
      vi.useRealTimers();
    }
  });
});

describe('the clock', () => {
  afterEach(() => vi.useRealTimers());

  it('waits on nothing when nothing will change with time', async () => {
    const g = game();
    await joined(g, 3);
    vi.useFakeTimers();
    g.wake();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('wakes once, just after the next change, however often it is asked', async () => {
    const { g } = await autoplayNight();
    vi.useFakeTimers({ now: Date.now() });
    g.wake();
    g.wake();
    expect(vi.getTimerCount()).toBe(1);
    const at = nextChangeAt(g.state, Date.now()) as number;
    vi.advanceTimersToNextTimer();
    expect(Date.now()).toBeGreaterThan(at);
    g.dispose();
  });
});

describe('names', () => {
  it('every player, the Storyteller marked', async () => {
    const g = game();
    const [st, ann] = (await joined(g, 2)) as [string, string];
    expect(g.names()).toEqual([
      { id: st, name: 'P0', isStoryteller: true },
      { id: ann, name: 'P1', isStoryteller: false },
    ]);
  });
});

describe('an idle game', () => {
  const games = (now: () => number) =>
    new Games(
      new Store(':memory:'),
      { ...limits, liveGames: 2 },
      () => undefined,
      () => undefined,
      quiet,
      'default',
      now,
    );

  it('is one with nobody connected, for longer than the idle time', () => {
    let now = 0;
    const g = games(() => now);
    // The default game is never evicted, however idle.
    (g.ensure('default') as LiveGame).lastActivity = 0;
    const other = g.ensure('other') as LiveGame;
    other.lastActivity = 0;
    now = IDLE_MS;
    expect(g.ensure('third')).toBeNull();
    now = IDLE_MS + 1;
    other.add(socket('someone'));
    expect(g.ensure('third')).toBeNull();
    other.clients.clear();
    expect(g.ensure('third')?.code).toBe('third');
  });
});
