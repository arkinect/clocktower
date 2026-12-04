// Commands the larger tests pass by: each is driven here through dispatch, as the server would.
import { describe, expect, it } from 'vitest';
import type { RoleId } from '@ct/protocol';
import { begin, cast, pid, seated, ST, TestGame } from '../helpers/game';
import { DEMON, MINION, TOWN, TRAVELLER } from '../helpers/plain';
import { scene } from '../scenario';

const FIVE = { Ann: TOWN[0]!, Bo: TOWN[1]!, Cy: TOWN[2]!, Di: MINION[0]!, Ed: DEMON[0]! };

const join = (g: TestGame, name: string, wantsStoryteller = false) =>
  g.as(null, {
    type: 'join',
    id: name === 'Storyteller' ? ST : pid(name),
    name,
    rolePreference: 'none',
    wantsStoryteller,
  });
const seats = (g: TestGame) => g.state.seats.filter((x) => x.left === null).map((x) => x.playerId);

describe('joining and seats', () => {
  it('a player who joins during setup takes the next seat', () => {
    const g = seated(Object.keys(FIVE));
    join(g, 'Flo');
    expect(seats(g)).toEqual([pid('ann'), pid('bo'), pid('cy'), pid('di'), pid('ed'), pid('flo')]);
    expect(g.grimoire().players.find((p) => p.id === pid('flo'))?.seat).toBe(5);
    expect(g.grimoire().setup.checklist.filter((c) => /unseated/.test(c.label))).toEqual([]);
  });

  it('in the lobby a joiner waits for setup to open', () => {
    const g = new TestGame();
    join(g, 'Storyteller', true);
    join(g, 'Ann');
    expect(seats(g)).toEqual([]);
    g.as(ST, { type: 'open_setup' });
    expect(seats(g)).toEqual([pid('ann')]);
  });

  it('once the game is running a joiner only watches', () => {
    const g = begin(cast(FIVE));
    join(g, 'Flo');
    expect(seats(g)).not.toContain('flo');
  });
});

describe('claim_storyteller', () => {
  it('gives the empty chair to the first player who asks, and to nobody after', () => {
    const g = new TestGame();
    join(g, 'Ann');
    join(g, 'Bo');
    expect(g.state.storytellerId).toBeNull();
    g.as(pid('Ann'), { type: 'claim_storyteller' });
    expect(g.state.storytellerId).toBe(pid('ann'));
    expect(g.rejected(pid('Bo'), { type: 'claim_storyteller' })).toMatch(/already a Storyteller/);
  });
});

describe('set_type_counts', () => {
  it('takes four counts that add up to the seated players, and null goes back to the default', () => {
    const g = seated(['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus']);
    const counts = () => g.grimoire().setup.counts;
    expect(counts()).toMatchObject({ target: [5, 0, 1, 1], source: 'default' });
    expect(g.rejected(ST, { type: 'set_type_counts', counts: [4, 0, 1, 1] })).toBe(
      'Counts must add up to the player count (7).',
    );
    g.st({ type: 'set_type_counts', counts: [4, 1, 1, 1] });
    expect(counts()).toMatchObject({ target: [4, 1, 1, 1], source: 'override' });
    g.st({ type: 'set_type_counts', counts: null });
    expect(counts()).toMatchObject({ target: [5, 0, 1, 1], source: 'default' });
  });
});

describe('a type-count override', () => {
  const names = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus'];
  const overridden = () => {
    const g = seated(names);
    g.st({ type: 'set_type_counts', counts: [4, 1, 1, 1] });
    return g;
  };
  const counts = (g: TestGame) => g.grimoire().setup.counts;
  const total = (g: TestGame) => counts(g).target.reduce((a, b) => a + b, 0);

  it('goes back to the default when a player is seated, removed or left out', () => {
    const joined = overridden();
    join(joined, 'Hal');
    expect(counts(joined).source).toBe('default');
    expect(total(joined)).toBe(8);
    const removed = overridden();
    removed.st({ type: 'remove_player', playerId: pid('Gus') });
    expect(counts(removed).source).toBe('default');
    expect(total(removed)).toBe(6);
    const left = overridden();
    left.st({ type: 'set_seating', order: names.slice(0, 6).map(pid) });
    expect(counts(left).source).toBe('default');
  });

  it('stays once the game is under way, though a Traveller then takes a seat', () => {
    const traveller = TRAVELLER[0] as RoleId;
    const g = cast(FIVE, [traveller]);
    g.st({ type: 'set_type_counts', counts: [2, 1, 1, 1] });
    begin(g);
    g.as(null, { type: 'join', id: pid('Vi'), name: 'Vi', rolePreference: 'none', wantsStoryteller: false });
    g.st({ type: 'add_traveller', playerId: pid('Vi'), roleId: traveller, alignment: 'good' });
    expect(g.state.setup.rules.countsOverride).toEqual([2, 1, 1, 1]);
  });

  it('stays when the same players only change seats', () => {
    const g = overridden();
    g.st({ type: 'set_seating', order: [...names].reverse().map(pid) });
    g.st({ type: 'randomise_seating' });
    expect(counts(g)).toMatchObject({ target: [4, 1, 1, 1], source: 'override' });
  });
});

describe('set_setup_field', () => {
  const word = (s: ReturnType<typeof scene>) =>
    (s.state.abilities.get(s.ability('mezepheles'))?.state as { setup?: Record<string, string | null> }).setup?.[
      'word'
    ];

  it('stores a typed value as it was checked: trimmed', () => {
    const s = scene({ a: 'mezepheles', b: 't1', c: 'd1', d: 't2', e: 't3' });
    const field = { type: 'set_setup_field' as const, abilityId: s.ability('mezepheles'), field: 'word' };
    s.g.st({ ...field, value: '  banana  ' });
    expect(word(s)).toBe('banana');
    expect(s.g.rejected(ST, { ...field, value: '   ' })).toBe('Enter a value.');
    s.g.st({ ...field, value: null });
    expect(word(s)).toBeNull();
  });
});

describe('the night countdown', () => {
  it('extend_countdown adds to the time left, or to now once the time is up', () => {
    const g = begin(cast(FIVE));
    const deadline = () => (g.state.phase.kind === 'night' ? g.state.phase.deadline : null);
    const before = deadline() as number;
    expect(before).toBeGreaterThan(g.now);
    g.st({ type: 'extend_countdown', seconds: 60 });
    expect(deadline()).toBe(before + 60_000);
    g.now = before + 10 * 60_000;
    g.st({ type: 'extend_countdown', seconds: 30 });
    expect(deadline()).toBe(g.now + 30_000);
  });

  it('clear_submission takes back a choice, while choices are collected and in review', () => {
    const g = begin(cast(FIVE));
    const submitted = () => g.view(pid('Ann')).me.submitted;
    g.as(pid('Ann'), { type: 'submit_night', actions: {} });
    expect(submitted()).toBe(true);
    g.st({ type: 'clear_submission', playerId: pid('Ann') });
    expect(submitted()).toBe(false);
    g.st({ type: 'close_collecting', force: true });
    g.st({ type: 'submit_for', playerId: pid('Ann'), actions: {} });
    expect(submitted()).toBe(true);
    g.st({ type: 'clear_submission', playerId: pid('Ann') });
    expect(submitted()).toBe(false);
  });
});

describe('remove_traveller', () => {
  it('a Traveller who leaves gives up their seat and their ability, and nobody else can leave', () => {
    const traveller = TRAVELLER[0] as RoleId;
    const s = scene({ a: 't1', b: 't2', c: 'd1', d: 'm1', e: 't3' }, { extra: [traveller] })
      .start()
      .dawn();
    const vi = pid('vi');
    s.g.as(null, { type: 'join', id: vi, name: 'Vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'add_traveller', playerId: vi, roleId: traveller, alignment: 'good' });
    expect(seats(s.g)).toContain(vi);
    const held = () =>
      [...s.state.abilities.values()].filter(
        (x) => x.holder.kind === 'player' && x.holder.id === vi && x.activeUntil !== 'removed',
      );
    expect(held()).toHaveLength(1);
    s.g.st({ type: 'remove_traveller', playerId: vi });
    expect(seats(s.g)).not.toContain(vi);
    expect(s.state.players.get(vi)?.removal).toMatchObject({ kind: 'left' });
    expect(held()).toEqual([]);
    expect(s.g.rejected(ST, { type: 'remove_traveller', playerId: pid('a') })).toBe('Only a Traveller can leave.');
  });
});

describe('a night choice', () => {
  // Each refusal is checked as the phone would send it, with the reason the player is shown.
  const cast = { ann: 'witch_king', bo: 'fortune_teller', cy: 'poisoner', di: 'juggler', ed: 't3', fi: 'philosopher' };
  const night1 = () => {
    const s = scene(cast, { fields: { fortune_teller: { herring: 'ed' } } })
      .start()
      .dawn();
    s.act('juggler', 'juggled', ['yes']);
    return s.dusk();
  };
  const refusal = (s: ReturnType<typeof night1>, who: string, choice: Record<string, unknown> | undefined) => {
    const spec = s.specs(who)[0];
    if (!spec) throw new Error(`${who} has no picker`);
    return s.g.rejected(pid(who), { type: 'submit_night', actions: choice ? { [spec.key]: choice as never } : {} });
  };

  it.each([
    ['nothing at all', 'cy', undefined, 'Poisoner: make a choice before submitting.'],
    ['a decline that is not allowed', 'cy', { decline: true, values: [] }, 'Poisoner: you must choose.'],
    ['too many players', 'cy', { values: ['bo', 'ed'] }, 'Poisoner: choose 1 option(s).'],
    ['someone not offered', 'cy', { values: ['nobody'] }, 'Poisoner: "Player" is not a legal choice.'],
    ['the same player twice', 'bo', { values: ['ed', 'ed'] }, 'Fortune Teller: choose different players.'],
    ['no mode where one is needed', 'ann', { values: ['bo'] }, 'Witch King: choose Curse or Kill.'],
    ['too many rows', 'ann', { mode: 'curse', values: ['bo', 'cy', 'ed'] }, 'Witch King: at most 2 rows.'],
    ['no rows', 'ann', { mode: 'curse', values: [] }, 'Witch King: fill in at least one row.'],
    ['half a row', 'di', { values: ['bo'] }, 'Juggler: fill in every part of each row.'],
  ])('is refused with %s', (_case, who, choice, error) => {
    const s = night1();
    const sent =
      choice && 'values' in choice ? { ...choice, values: (choice.values as string[]).map(s.value) } : choice;
    expect(refusal(s, who, sent)).toBe(error);
  });

  it('is kept as sent when it is legal, a decline as a bare decline, and a mode only where there are modes', () => {
    const s = night1();
    const key = (who: string) => s.specs(who)[0]?.key as string;
    s.g.as(pid('ann'), { type: 'submit_night', actions: { [key('ann')]: { mode: 'kill', values: [pid('ed')] } } });
    s.g.as(pid('cy'), { type: 'submit_night', actions: { [key('cy')]: { mode: 'x', values: [pid('ed')] } } });
    s.g.as(pid('fi'), { type: 'submit_night', actions: { [key('fi')]: { decline: true, values: ['empath'] } } });
    const sub = (who: string) => s.night.submissions.get(pid(who))?.actions[key(who)];
    expect(sub('ann')).toEqual({ mode: 'kill', values: [pid('ed')] });
    expect(sub('cy')).toEqual({ values: [pid('ed')] });
    expect(sub('fi')).toEqual({ decline: true, values: [] });
  });
});
