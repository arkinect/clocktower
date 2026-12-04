// The card tables: who sits where, when they open and close, and what each phone is sent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardsAction, type Card, type CardsView } from '@ct/protocol';
import { SEATS, Tables, type CardsTiming } from '../src/cards/tables';
import { firstChoices, start, table, type Client, type Harness } from './helpers/client';
import { seeded } from './helpers/seeded';

const QUICK: CardsTiming = { turnMs: 150, botMinMs: 1, botMaxMs: 3, botThinkMs: 4, roundGapMs: 5 };
const SLOW_BOTS: CardsTiming = {
  turnMs: 60_000,
  botMinMs: 60_000,
  botMaxMs: 60_000,
  botThinkMs: 0,
  roundGapMs: 60_000,
};

function room(timing: CardsTiming, seed = 7) {
  const busy = new Set<string>();
  const seen = new Map<string, CardsView | null>();
  const tables = new Tables(
    {
      eligible: (id) => !busy.has(id),
      send: (id, table) => seen.set(id, table),
      failed: (e) => {
        throw e;
      },
    },
    timing,
    seeded(seed),
  );
  const view = (id: string) => seen.get(id) as CardsView;
  return { busy, seen, tables, view };
}

/** Runs the tables' timers, one at a time, until the check holds. Fake timers make every run the same. */
function until(check: () => boolean, steps = 5000) {
  for (let i = 0; !check(); i++) {
    if (i >= steps) throw new Error('never happened');
    vi.advanceTimersToNextTimer();
  }
}

const ids = (cards: readonly Card[] | null | undefined) => (cards ?? []).map((c) => c.id).sort((a, b) => a - b);

/** Plays the first card allowed, or draws, or passes. */
function move(tables: Tables, id: string, v: CardsView) {
  const first = v.hand.find((c) => c.playable);
  if (first) tables.handle(id, { type: 'play', card: first.id, ...(first.colour ? {} : { colour: 'red' }) });
  else if (v.canDraw) tables.handle(id, { type: 'draw' });
  else tables.handle(id, { type: 'pass' });
}

describe('the card tables', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('an error in a table timer is reported, not thrown', () => {
    const failed: unknown[] = [];
    let broken = false;
    const tables = new Tables(
      {
        eligible: () => true,
        send: () => {
          if (broken) throw new Error('broken send');
        },
        failed: (e) => failed.push(e),
      },
      { turnMs: 20, botMinMs: 1, botMaxMs: 2, botThinkMs: 1, roundGapMs: 5 },
    );
    tables.handle('ann', { type: 'sit' });
    broken = true;
    until(() => failed.length > 0);
    expect(failed).toContainEqual(new Error('broken send'));
    broken = false;
    tables.reset();
  });

  it('seats a lone player with three bots, showing only their own hand', () => {
    const { tables, view } = room(SLOW_BOTS);
    tables.handle('ann', { type: 'sit' });
    const v = view('ann');
    expect(v.seats).toHaveLength(SEATS);
    expect(v.seats.map((s) => s.count)).toEqual([7, 7, 7, 7]);
    expect(ids(v.hand)).toEqual(ids(tables.peek('ann').hand));
    tables.reset();
  });

  it('fills a table before opening another', () => {
    const { tables } = room(SLOW_BOTS);
    const names = ['ann', 'bo', 'cy', 'di', 'ed'];
    for (const n of names) tables.handle(n, { type: 'sit' });
    const at = names.map((n) => tables.peek(n));
    expect(at.slice(0, 4).map((p) => p.table)).toEqual([0, 0, 0, 0]);
    expect(new Set(at.slice(0, 4).map((p) => p.seat)).size).toBe(4);
    expect(at[4]?.table).toBe(1);
    expect(tables.tableCount()).toBe(2);
    tables.reset();
  });

  it('refuses a seat to a player who still has something to do', () => {
    const { busy, seen, tables } = room(SLOW_BOTS);
    busy.add('ann');
    tables.handle('ann', { type: 'sit' });
    expect(seen.get('ann')).toBeNull();
    expect(tables.tableCount()).toBe(0);
  });

  it('lets a player take their hand away and bring it back, a bot sitting in with a hand of its own', () => {
    const { seen, tables, view } = room(SLOW_BOTS);
    tables.handle('ann', { type: 'sit' });
    tables.handle('bo', { type: 'sit' });
    const hers = ids(tables.peek('ann').hand);
    tables.handle('ann', { type: 'leave' });
    expect(seen.get('ann')).toBeNull();
    expect(ids(tables.peek('ann').hand)).toEqual(hers);
    // Bo still sees four seats of seven cards, and none of the cards at the table is one of Ann's.
    expect(view('bo').seats.map((s) => s.count)).toEqual([7, 7, 7, 7]);
    tables.handle('ann', { type: 'sit' });
    expect(ids(view('ann').hand)).toEqual(hers);
    expect(tables.peek('ann').table).toBe(0);
    tables.reset();
  });

  it('brings a returning player to the fullest table, and closes a table nobody is at', () => {
    const { tables, view } = room(SLOW_BOTS);
    const names = ['ann', 'bo', 'cy', 'di', 'ed'];
    for (const n of names) tables.handle(n, { type: 'sit' });
    const eds = ids(tables.peek('ed').hand);
    // Ed has a table to himself. He and Ann both step away; his table closes.
    tables.handle('ed', { type: 'leave' });
    tables.handle('ann', { type: 'leave' });
    expect(tables.tableCount()).toBe(1);
    // Ed comes back first and takes the seat at the busy table, with the hand he was dealt at the other one.
    tables.handle('ed', { type: 'sit' });
    expect(tables.tableCount()).toBe(1);
    expect(tables.peek('ed').table).toBe(0);
    expect(ids(view('ed').hand)).toEqual(eds);
    // No two cards anywhere share an id, though they come from two decks.
    const held = ['bo', 'cy', 'di', 'ed', 'ann'].flatMap((n) => ids(tables.peek(n).hand));
    expect(new Set(held).size).toBe(held.length);
    // And each is one a phone may send back to play.
    for (const card of held) expect(CardsAction.safeParse({ type: 'play', card }).success, `${card}`).toBe(true);
    tables.reset();
  });

  it('seats a newcomer at the fullest table with room, wherever it is in the list', () => {
    const { tables } = room(SLOW_BOTS);
    for (const n of ['ann', 'bo', 'cy', 'di', 'ed', 'fi', 'gu']) tables.handle(n, { type: 'sit' });
    // The first table keeps only Di; the second has Ed, Fi and Gu.
    for (const n of ['ann', 'bo', 'cy']) tables.handle(n, { type: 'leave' });
    tables.handle('hy', { type: 'sit' });
    expect(tables.peek('hy').table).toBe(tables.peek('ed').table);
    tables.reset();
  });

  it('takes a player who idles through their turn to be away', () => {
    const { seen, tables } = room(QUICK);
    tables.handle('ann', { type: 'sit' });
    const dealt = ids(tables.peek('ann').hand).length;
    until(() => seen.get('ann') === null);
    // Her hand is kept, with whatever the bots made her draw, and the table she was alone at has closed.
    expect(ids(tables.peek('ann').hand).length >= dealt).toBe(true);
    expect(tables.tableCount()).toBe(0);
  });

  it('never has a bot play from a hand that belongs to a player', () => {
    const { tables, view } = room({ ...QUICK, turnMs: 60_000 });
    tables.handle('ann', { type: 'sit' });
    tables.handle('bo', { type: 'sit' });
    tables.handle('ann', { type: 'leave' });
    const hers = ids(tables.peek('ann').hand);
    for (let turns = 0; turns < 8; turns++) {
      until(() => view('bo').myTurn || view('bo').result !== null);
      if (view('bo').result) break;
      const v = view('bo');
      move(tables, 'bo', v);
      until(() => view('bo') !== v);
    }
    expect(ids(tables.peek('ann').hand)).toEqual(hers);
    tables.reset();
  });

  it('deals a new round after one is won', () => {
    const { tables, view } = room({ ...QUICK, turnMs: 60_000 }, 11);
    tables.handle('ann', { type: 'sit' });
    let rounds = 0;
    let last: CardsView['result'] = null;
    for (let turns = 0; rounds < 1 && turns < 2000; turns++) {
      until(() => view('ann').myTurn || view('ann').result !== last);
      const v = view('ann');
      if (v.result !== last) {
        if (last !== null && v.result === null) rounds += 1;
        last = v.result;
        continue;
      }
      move(tables, 'ann', v);
    }
    expect(rounds).toBe(1);
    expect(
      view('ann')
        .seats.map((s) => s.count)
        .every((n) => n > 0),
    ).toBe(true);
    tables.reset();
  });

  it('answers a refused move with the table as it is, to that player only, and moves nothing', () => {
    const { seen, tables, view } = room(SLOW_BOTS);
    tables.handle('ann', { type: 'sit' });
    tables.handle('cy', { type: 'sit' });
    const before = view('ann');
    const hand = ids(tables.peek('ann').hand);
    seen.delete('ann');
    seen.delete('cy');
    // Not a card she holds: refused whoever's turn it is.
    tables.handle('ann', { type: 'play', card: -1 });
    expect(view('ann')).toEqual(before);
    // Nor can she pass before drawing, whoever's turn it is.
    seen.delete('ann');
    tables.handle('ann', { type: 'pass' });
    expect(view('ann')).toEqual(before);
    expect(seen.has('cy')).toBe(false);
    expect(ids(tables.peek('ann').hand)).toEqual(hand);
    // A player who is not sitting is sent nothing.
    tables.handle('bo', { type: 'draw' });
    expect(seen.has('bo')).toBe(false);
    tables.reset();
  });

  it('shows the end of a round to every seat, won or lost, with no turn and no note, then deals again', () => {
    // Some of these rounds end just after a seat was skipped or made to draw: the note of it goes with the round.
    for (let seed = 1; seed <= 20; seed++) {
      const { tables, view } = room({ ...QUICK, turnMs: 60_000 }, seed);
      tables.handle('ann', { type: 'sit' });
      until(() => {
        while (view('ann').myTurn) move(tables, 'ann', view('ann'));
        return view('ann').result !== null;
      });
      const end = view('ann');
      expect(end, `seed ${seed}`).toMatchObject({
        myTurn: false,
        canDraw: false,
        canPass: false,
        owed: 0,
        deadline: null,
        note: null,
      });
      expect(end.seats.every((x) => !x.turn)).toBe(true);
      expect(end.seats.filter((x) => x.count === 0)).toHaveLength(1);
      expect(end.result).toBe(end.seats[0]?.count === 0 ? 'won' : 'lost');
      until(() => view('ann').result === null);
      expect(view('ann').seats.map((x) => x.count)).toEqual([7, 7, 7, 7]);
      tables.reset();
    }
  });

  it('opens a new deck when players have carried the old one away', () => {
    const { tables } = room(SLOW_BOTS);
    tables.handle('ann', { type: 'sit' });
    // Each visitor is dealt seven cards and walks off with them.
    for (let i = 0; i < 40; i++) {
      tables.handle(`p${i}`, { type: 'sit' });
      tables.handle(`p${i}`, { type: 'leave' });
    }
    tables.handle('bo', { type: 'sit' });
    expect(tables.peek('bo').hand).toHaveLength(7);
    tables.reset();
  });

  it('clears every table and hand when the game starts again', () => {
    const { seen, tables } = room(SLOW_BOTS);
    tables.handle('ann', { type: 'sit' });
    tables.handle('bo', { type: 'sit' });
    tables.handle('bo', { type: 'leave' });
    tables.reset();
    expect(seen.get('ann')).toBeNull();
    expect(tables.peek('bo').hand).toBeNull();
    expect(tables.tableCount()).toBe(0);
  });
});

describe('the card tables, seen from the phones', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Index of a card in hand order: by colour as the deck has them, wilds last, then as the deck numbers them. */
  const rank = (c: Card) => [c.colour === null ? 4 : ['red', 'yellow', 'green', 'blue'].indexOf(c.colour), c.id % 108];
  const turnOf = (v: CardsView) => v.seats.findIndex((s) => s.turn);

  it('shows a hand sorted by colour, then as the deck numbers its cards, wilds last, at any table', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { tables, view } = room(SLOW_BOTS, seed);
      // The fifth player opens a second table, whose cards are numbered from a new block.
      for (const n of ['ann', 'bo', 'cy', 'di', 'ed']) tables.handle(n, { type: 'sit' });
      expect(tables.tableCount()).toBe(2);
      for (const n of ['ann', 'ed']) {
        const ranks = view(n).hand.map(rank);
        const sorted = [...ranks].sort(
          (a, b) => (a[0] as number) - (b[0] as number) || (a[1] as number) - (b[1] as number),
        );
        expect(ranks, `${n}, seed ${seed}`).toEqual(sorted);
      }
      tables.reset();
    }
  });

  it('sitting again keeps the seat; leaving when not seated, or dropping, is nothing more than leaving', () => {
    const { seen, tables } = room(SLOW_BOTS);
    tables.handle('ann', { type: 'sit' });
    const at = tables.peek('ann');
    seen.delete('ann');
    tables.handle('ann', { type: 'sit' });
    expect(seen.get('ann')).not.toBeNull();
    for (const n of ['bo', 'cy', 'di']) tables.handle(n, { type: 'sit' });
    expect(tables.peek('ann')).toMatchObject({ table: at.table, seat: at.seat });
    expect(tables.tableCount()).toBe(1);
    tables.handle('ed', { type: 'leave' });
    expect(seen.has('ed')).toBe(false);
    tables.drop('bo');
    expect(seen.get('bo')).toBeNull();
    expect(tables.peek('bo').table).toBeNull();
    // Nothing is ever sent for a bot's seat.
    expect([...seen.keys()].sort()).toEqual(['ann', 'bo', 'cy', 'di']);
    tables.reset();
  });

  it("a player's clock starts with their turn, and others coming and going do not move it", () => {
    const { tables, view } = room(SLOW_BOTS);
    tables.handle('ann', { type: 'sit' });
    tables.handle('bo', { type: 'sit' });
    // Ann takes her turns as they come, so she is still at the table.
    until(() => {
      while (view('ann').myTurn) move(tables, 'ann', view('ann'));
      return view('bo').myTurn;
    });
    const deadline = view('bo').deadline;
    expect(deadline).toBe(Date.now() + SLOW_BOTS.turnMs);
    vi.advanceTimersByTime(1000);
    tables.handle('cy', { type: 'sit' });
    tables.handle('ann', { type: 'leave' });
    expect(tables.peek('ann').table).toBeNull();
    expect(view('bo').deadline).toBe(deadline);
    expect(view('bo').myTurn).toBe(true);
    tables.reset();
  });

  it('a player who sits in the seat whose turn it is gets their clock at once', () => {
    let found = false;
    for (let seed = 1; seed <= 60 && !found; seed++) {
      const { tables, view } = room(SLOW_BOTS, seed);
      tables.handle('ann', { type: 'sit' });
      tables.handle('bo', { type: 'sit' });
      if (view('bo').myTurn) {
        found = true;
        expect(view('bo').deadline).toBe(Date.now() + SLOW_BOTS.turnMs);
      }
      tables.reset();
    }
    expect(found).toBe(true);
  });

  /** Steps through the timers, Ann moving at once on her turn; `each` sees every step. */
  function run(tables: Tables, view: (id: string) => CardsView, steps: number, each: (before: CardsView) => void) {
    for (let i = 0; i < steps; i++) {
      while (view('ann').myTurn) move(tables, 'ann', view('ann'));
      const before = view('ann');
      vi.advanceTimersToNextTimer();
      each(before);
    }
  }

  it('a bot pauses for the least time and a share of the span, half of it with one card to play, and sometimes thinks', () => {
    const timing = { turnMs: 1e9, botMinMs: 1000, botMaxMs: 3000, botThinkMs: 10_000, roundGapMs: 77_777 };
    /** How often each pause comes, with the random source always giving r. */
    const pauses = (r: number) => {
      const counts = new Map<number, number>();
      let mine: CardsView | null = null;
      const send = (id: string, v: CardsView | null) => {
        if (id === 'ann') mine = v;
      };
      const fail = (e: unknown) => {
        throw e;
      };
      const tables = new Tables({ eligible: () => true, send, failed: fail }, timing, () => r);
      tables.handle('ann', { type: 'sit' });
      for (let i = 0; i < 300; i++) {
        // Ann takes her turn at once: she draws, and passes if she may.
        while ((mine as CardsView | null)?.myTurn) {
          tables.handle('ann', { type: 'draw' });
          tables.handle('ann', { type: 'pass' });
        }
        const last = Date.now();
        vi.advanceTimersToNextTimer();
        const gap = Date.now() - last;
        if (gap !== timing.roundGapMs) counts.set(gap, (counts.get(gap) ?? 0) + 1);
      }
      tables.reset();
      return counts;
    };
    // Never thinking: the least time, and half the span, or a quarter of it with one card to play. One card is the
    // rarer hand, as a bot mostly has several cards that follow, or none.
    const plain = pauses(0.5);
    expect([...plain.keys()].sort()).toEqual([1500, 2000]);
    expect(plain.get(1500)).toBeLessThan(plain.get(2000) as number);
    // Always thinking: a tenth of the thinking time on top.
    const thinking = pauses(0.1);
    expect([...thinking.keys()].sort()).toEqual([2100, 2200]);
    expect(thinking.get(2100)).toBeLessThan(thinking.get(2200) as number);
  });

  it('a bot plays its cards, and its turn always ends with its one move', () => {
    let passedOn = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { tables, view } = room({ ...QUICK, turnMs: 1e9, roundGapMs: 1e8 }, seed);
      tables.handle('ann', { type: 'sit' });
      let fewest = 7;
      run(tables, view, 150, (before) => {
        const after = view('ann');
        if (before.result !== null || after.result !== null) return;
        const bot = turnOf(before);
        // While the round runs one seat has the turn, and from Ann's own seat it is hers when she may move.
        expect(before.seats.filter((s) => s.turn)).toHaveLength(1);
        expect(bot === 0).toBe(before.myTurn);
        if (bot > 0) expect(turnOf(after), `seed ${seed}`).not.toBe(bot);
        // Owing nothing, a bot with no card to play draws one, and only one.
        if (bot > 0 && !before.note?.includes('must draw')) {
          const gained = (after.seats[bot]?.count ?? 0) - (before.seats[bot]?.count ?? 0);
          expect(gained, `seed ${seed}`).toBeLessThanOrEqual(1);
        }
        // Owing cards with a +2 in hand, it passes them on rather than drawing.
        if (
          bot > 0 &&
          before.note?.includes('must draw') &&
          (after.seats[bot]?.count ?? 0) < (before.seats[bot]?.count ?? 0)
        ) {
          passedOn++;
        }
        fewest = Math.min(fewest, ...after.seats.slice(1).map((s) => s.count));
      });
      expect(fewest).toBeLessThan(7);
      tables.reset();
    }
    expect(passedOn).toBeGreaterThan(0);
  });

  it("says where a skip or a draw card landed from each player's own seat", () => {
    const notes = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) {
      const { tables, view } = room({ ...QUICK, turnMs: 1e9, roundGapMs: 1e8 }, seed);
      tables.handle('ann', { type: 'sit' });
      tables.handle('bo', { type: 'sit' });
      const look = () => {
        const [a, b] = [view('ann').note, view('bo').note];
        for (const n of [a, b]) if (n) notes.add(n.replace(/\d+/, 'N'));
        // A skip is a skip, not drawing nothing.
        expect(`${a} ${b}`).not.toMatch(/drew 0/);
        // Never both "you", and someone owing is told to draw while the other is told another seat must.
        expect(a?.startsWith('You') && b?.startsWith('You')).toBeFalsy();
        expect(a?.startsWith('Draw') && b?.startsWith('Draw')).toBeFalsy();
      };
      for (let i = 0; i < 200; i++) {
        look();
        while (view('ann').myTurn || view('bo').myTurn) {
          for (const id of ['ann', 'bo']) if (view(id).myTurn) move(tables, id, view(id));
          look();
        }
        vi.advanceTimersToNextTimer();
      }
      tables.reset();
    }
    expect([...notes].sort()).toEqual(
      expect.arrayContaining([
        'Another seat drew N and missed a turn.',
        'Another seat must draw N, or pass them on with a +2.',
        'Another seat was skipped.',
        'Draw N, or play a +2 to pass them on.',
        'You drew N and missed a turn.',
        'You were skipped.',
      ]),
    );
  });

  it('offers cards, drawing and passing only on your turn, and passing only once you have drawn', () => {
    const { tables, view } = room(SLOW_BOTS, 3);
    tables.handle('ann', { type: 'sit' });
    let waited = 0;
    let drewPlayable = false;
    for (let i = 0; i < 400 && (!drewPlayable || waited < 10); i++) {
      const v = view('ann');
      if (!v.myTurn) {
        waited++;
        expect(v.hand.some((c) => c.playable)).toBe(false);
        expect([v.canDraw, v.canPass]).toEqual([false, false]);
        vi.advanceTimersToNextTimer();
        continue;
      }
      expect([v.canDraw, v.canPass]).toEqual([true, false]);
      tables.handle('ann', { type: 'draw' });
      // Owing cards, she draws them all and her turn goes on as usual.
      if (v.owed) continue;
      const after = view('ann');
      if (after.myTurn) {
        drewPlayable = true;
        expect([after.canDraw, after.canPass]).toEqual([false, true]);
        // The card she drew is the one she may play.
        expect(after.hand.filter((c) => c.playable)).toHaveLength(1);
        tables.handle('ann', { type: 'pass' });
      }
    }
    expect([drewPlayable, waited >= 10]).toEqual([true, true]);
    tables.reset();
  });
});

// ---- Over sockets ----

const opened: Harness[] = [];
afterEach(async () => {
  for (const h of opened.splice(0)) await h.app.close();
});

describe('the card table over sockets', () => {
  it('opens once a player has finished their night, keeps their hand while away, and closes at dawn', async () => {
    const h = await start();
    opened.push(h);
    const { st, players } = await table(h);
    const [ann, bo] = players as [Client, Client];
    const game = h.app.games.get('default')!;

    await st.do({ type: 'begin_first_night', force: true });
    await ann.until((v) => v.phase.kind === 'night');
    // Still being briefed: no seat.
    ann.play({ type: 'sit' });
    expect(await ann.untilCards(() => true)).toBeNull();

    await st.do({ type: 'open_collecting' });
    for (const p of [ann, bo]) {
      const view = await p.until((v) => v.phase.stage === 'collecting');
      // Not submitted yet: still no seat.
      p.play({ type: 'sit' });
      expect(await p.untilCards(() => true)).toBeNull();
      if (view.kind === 'player') await p.do({ type: 'submit_night', actions: firstChoices(view) });
      p.play({ type: 'sit' });
      await p.untilCards((t) => t !== null);
    }
    expect(ann.cards?.seats).toHaveLength(4);
    // The Storyteller is never idle at night, and is never given a seat.
    st.play({ type: 'sit' });
    expect(await st.untilCards(() => true)).toBeNull();
    expect(game.cards.peek(ann.id).table).toBe(game.cards.peek(bo.id).table);
    expect(game.cards.peek(ann.id).seat).not.toBe(game.cards.peek(bo.id).seat);
    // Another seat is a count of cards and whose turn it is, nothing more.
    expect(Object.keys(ann.cards?.seats[1] ?? {}).sort()).toEqual(['count', 'turn']);

    // Leaving and coming back: the same cards.
    ann.play({ type: 'leave' });
    await ann.untilCards((t) => t === null);
    const kept = ids(game.cards.peek(ann.id).hand);
    ann.play({ type: 'sit' });
    const back = await ann.untilCards((t) => t !== null);
    expect(ids(back?.hand)).toEqual(kept);

    // No card move reaches the command log.
    const before = game.logLength;
    ann.play({ type: 'draw' });
    ann.play({ type: 'leave' });
    await ann.untilCards((t) => t === null);
    expect(game.logLength).toBe(before);
    ann.play({ type: 'sit' });
    await ann.untilCards((t) => t !== null);

    await st.do({ type: 'close_collecting', force: true });
    await st.until((v) => v.phase.stage === 'review');
    await st.do({ type: 'accept_all_defaults' });
    const atDawn = ids(game.cards.peek(ann.id).hand);
    expect(atDawn.length).toBeGreaterThan(0);
    await st.do({ type: 'publish_dawn', force: true });
    // Dawn: the table is gone, and asking for a seat gets none.
    await ann.untilCards((t) => t === null);
    ann.cards = undefined;
    ann.play({ type: 'sit' });
    expect(await ann.untilCards(() => true)).toBeNull();
    // The day keeps her hand for the next night; the game's end throws it away.
    expect(ids(game.cards.peek(ann.id).hand)).toEqual(atDawn);
    await st.do({ type: 'end_game' });
    expect(game.cards.peek(ann.id).hand).toBeNull();
  });
});
