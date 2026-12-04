// One test per primitive the per-character pass added to docs/mechanics.md. Every character here is a throwaway.
import { roleId, type PlayerId, type RoleId } from '@ct/protocol';
import { describe, expect, it } from 'vitest';
import { defineJinx, defineRole, note, registerJinx, registerRole, type RoleDef, type SetupRules } from '../../src';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

function fake<S>(def: Parameters<typeof defineRole<S>>[0]): RoleId {
  registerRole(defineRole<S>(def) as RoleDef);
  return def.id;
}

const pick = (title: string) => (ctx: { seated: PlayerId[] }) => ({
  title,
  prompt: 'Choose.',
  fields: [{ kind: 'player' as const, label: 'Player', options: ctx.seated }],
});

const KILLER = fake({
  id: roleId('w-killer'),
  name: 'Killer',
  type: 'demon',
  abilityText: 'Each night*, choose a player: they die.',
  night: { other: 600 },
  ability: {
    picker: pick('Killer'),
    resolve(ctx) {
      const t = ctx.choice[0] as PlayerId | undefined;
      if (t && !ctx.impaired) ctx.attemptKill(t, 'demon');
    },
  },
});

const stops = (id: string, slot: number) =>
  fake({
    id: roleId(id),
    name: id,
    type: 'townsfolk',
    abilityText: 'Each night*, choose a player: if they are the Killer, they do not kill tonight.',
    night: { other: slot },
    ability: {
      picker: pick(id),
      resolve: () => undefined,
      stopsWaking: (ctx, target) =>
        target.roleId === KILLER && target.holder.kind === 'player' && ctx.choice[0] === target.holder.id,
    },
  });
const STOPPER = stops('w-stopper', 500);
const TOO_LATE = stops('w-too-late', 700);

const COMPANION = fake({
  id: roleId('w-companion'),
  name: 'Companion',
  type: 'townsfolk',
  abilityText: 'Each night*, choose a player.',
  night: { other: 650 },
  ability: { picker: pick('Companion'), resolve: () => undefined },
});
const TWO_FACED = fake({
  id: roleId('w-two-faced'),
  name: 'Two Faced',
  type: 'demon',
  abilityText: 'Holds the Killer and the Companion.',
  ability: {
    setup(ctx) {
      ctx.grant(ctx.holder, KILLER);
      ctx.grant(ctx.holder, COMPANION);
    },
  },
});

const WATCHER = fake({
  id: roleId('w-watcher'),
  name: 'Watcher',
  type: 'townsfolk',
  abilityText: 'Each night, learn how many others woke.',
  night: { first: 900, other: 900 },
  ability: {
    resolve: (ctx) => ctx.tell([`${ctx.seated.filter((p) => p !== ctx.holder && ctx.wokeTonight(p)).length} woke`]),
  },
});

const REGRETTER = fake({
  id: roleId('w-regretter'),
  name: 'Regretter',
  type: 'townsfolk',
  abilityText: 'If the Seat after you is drunk by the end of the night, you die.',
  night: { other: 100 },
  ability: {
    resolve: () => undefined,
    nightEnd(ctx) {
      const next = ctx.aliveNeighbours(ctx.holder)[1] as PlayerId;
      if (ctx.n > 0 && ctx.isImpaired(next)) ctx.attemptKill(ctx.holder, 'regret');
    },
  },
});
const LATE_DRUNK = fake({
  id: roleId('w-late-drunk'),
  name: 'Late Drunk',
  type: 'townsfolk',
  abilityText: 'Each night*, late in the order, the player before you is drunk until dusk.',
  night: { other: 950 },
  ability: {
    resolve: (ctx) => void ctx.addCondition(ctx.aliveNeighbours(ctx.holder)[0] as PlayerId, 'drunk', { until: 'dusk' }),
  },
});

const COUNTER = fake({
  id: roleId('w-counter'),
  name: 'Counter',
  type: 'townsfolk',
  abilityText: 'Each night, choose a player: learn their name.',
  night: { first: 800, other: 800 },
  ability: {
    picker: pick('Counter'),
    resolve: (ctx) => ctx.tell([`You chose ${ctx.choice[0] ?? 'nobody'}`]),
  },
});
const DOUBLER = fake({
  id: roleId('w-doubler'),
  name: 'Doubler',
  type: 'townsfolk',
  abilityText: 'The Counter acts twice.',
  ability: { wakesTwice: (_ctx, target) => target.roleId === COUNTER },
});

const DECIDER = fake({
  id: roleId('w-decider'),
  name: 'Decider',
  type: 'townsfolk',
  abilityText: 'Each night, choose a player: the Storyteller says yes or no.',
  night: { first: 810, other: 810 },
  ability: {
    picker: pick('Decider'),
    resolve(ctx) {
      const options = [
        { id: 'no', label: 'No' },
        { id: 'yes', label: 'Yes' },
      ];
      const said = ctx.decide<string>({
        key: { kind: 'w_said' },
        title: 'Say',
        description: '',
        options,
        default: 'no',
      });
      ctx.tell([`${ctx.choice[0] ?? 'nobody'}: ${said}`]);
    },
  },
});
const DECIDER_TWICE = fake({
  id: roleId('w-decider-twice'),
  name: 'Decider Twice',
  type: 'townsfolk',
  abilityText: 'The Decider acts twice.',
  ability: { wakesTwice: (_ctx, target) => target.roleId === DECIDER },
});

const TURNER = fake({
  id: roleId('w-turner'),
  name: 'Turner',
  type: 'townsfolk',
  abilityText: 'The first night, the player after you turns evil.',
  night: { first: 700 },
  ability: {
    resolve(ctx) {
      const turned = ctx.changeAlignment(ctx.aliveNeighbours(ctx.holder)[1] as PlayerId, 'evil', 'turned');
      ctx.tell([turned ? 'turned' : 'stopped']);
    },
  },
});
const GUARD = fake({
  id: roleId('w-guard'),
  name: 'Guard',
  type: 'fabled',
  abilityText: 'No player becomes evil.',
  ability: { guardsAlignment: (_ctx, change) => change.to === 'evil' },
});

const HEALTHY = fake({
  id: roleId('w-healthy'),
  name: 'Healthy',
  type: 'outsider',
  abilityText: 'You are sober and healthy.',
  ability: { shieldsFrom: (ctx, c) => c.target === ctx.holder },
});
const DEMON_PROOF = fake({
  id: roleId('w-demon-proof'),
  name: 'Demon Proof',
  type: 'townsfolk',
  abilityText: 'Nothing the Demon does poisons you.',
  ability: {
    shieldsFrom: (ctx, c) => c.target === ctx.holder && c.sourcePlayer !== null && ctx.isDemon(c.sourcePlayer),
  },
});
const POISON_DEMON = fake({
  id: roleId('w-poison-demon'),
  name: 'Poison Demon',
  type: 'demon',
  abilityText: 'Your neighbours are poisoned.',
  ability: {
    deriveConditions: (ctx) => ctx.aliveNeighbours(ctx.holder).map((target) => ({ type: 'poisoned', target })),
  },
});

const LIAR = fake({
  id: roleId('w-liar'),
  name: 'Liar',
  type: 'demon',
  abilityText: 'All information is replaced.',
  ability: { transformInfo: () => ['A lie'] },
});
const TRUTH = fake({
  id: roleId('w-truth'),
  name: 'Truth',
  type: 'fabled',
  abilityText: 'The player in seat a always hears the truth.',
  ability: { guaranteesTruth: (_ctx, player) => player === pid('a') },
});

const REVERSER = fake({
  id: roleId('w-reverser'),
  name: 'Reverser',
  type: 'outsider',
  abilityText: 'Whoever wins, loses, even if you are dead.',
  ability: {
    changesWinner: (ctx, winner) => (ctx.isImpaired(ctx.holder) ? winner : winner === 'good' ? 'evil' : 'good'),
  },
});

const WEIGHT = fake({
  id: roleId('w-weight'),
  name: 'Weight',
  type: 'traveller',
  abilityText: 'The player in seat b votes as three.',
  ability: { adjustVote: (_ctx, v) => (v.voters?.includes(pid('b')) ? (v.count ?? 0) + 2 : null) },
});
const EVIL_VOID = fake({
  id: roleId('w-evil-void'),
  name: 'Evil Void',
  type: 'demon',
  abilityText: 'If only evil players voted, the tally is zero.',
  ability: {
    adjustVote: (ctx, v) => (v.voters?.length && v.voters.every((p) => ctx.alignmentOf(p) === 'evil') ? 0 : null),
  },
});

const SWAPPER = fake({
  id: roleId('w-swapper'),
  name: 'Swapper',
  type: 'traveller',
  abilityText: 'Each day, two players swap seats.',
  ability: {
    dayActions: (ctx) => [
      {
        action: 'swap',
        label: 'Swap',
        prompt: 'Swap two players.',
        fields: [
          { kind: 'player', label: 'One', options: ctx.seated },
          { kind: 'player', label: 'Two', options: ctx.seated },
        ],
      },
    ],
    applyDayAction(ctx, _action, [one, two]) {
      ctx.swapSeats(one as PlayerId, two as PlayerId);
      return { summary: 'Swapped.', effective: true };
    },
  },
});

const duplicates = (id: string, name: string, rule: NonNullable<SetupRules['duplicates']>) =>
  fake({ id: roleId(id), name, type: 'townsfolk', abilityText: 'Duplicates.', setupRules: { duplicates: rule } });
const MANY = duplicates('w-many', 'Many', 'self');
const POPE = duplicates('w-copies', 'Copies', 'good');

const HIDER = fake({
  id: roleId('w-hider'),
  name: 'Hider',
  type: 'loric',
  abilityText: 'Living players do not know their character.',
  ability: { hidesCharacter: (ctx, player) => ctx.isAlive(player) },
});

const UNDEAD = fake({
  id: roleId('w-undead'),
  name: 'Undead',
  type: 'demon',
  abilityText: 'The 1st time you die, you live but register as dead.',
  initialState: () => ({ died: false }),
  ability: {
    interceptKill(ctx, kill) {
      if (kill.target !== ctx.holder || ctx.state.died) return 'pass';
      ctx.setState({ died: true });
      return 'prevent';
    },
    appearsDead: (ctx) => ctx.state.died,
  },
});

const REGAIN = fake({
  id: roleId('w-regain'),
  name: 'Regain',
  type: 'traveller',
  abilityText: 'Each night*, choose a dead player: they regain their ability until dusk.',
  night: { other: 100 },
  ability: {
    picker: pick('Regain'),
    resolve(ctx) {
      const t = ctx.choice[0] as PlayerId | undefined;
      if (!t) return;
      ctx.keepAbilityWhenDead(t);
      ctx.setState({ chosen: t });
    },
    onDusk(ctx) {
      const { chosen } = ctx.state as { chosen?: PlayerId };
      if (chosen) ctx.keepAbilityWhenDead(chosen, false);
    },
  },
});

const LENT = fake({
  id: roleId('w-lent'),
  name: 'Lent',
  type: 'townsfolk',
  abilityText: 'Each night, learn a word.',
  night: { first: 850, other: 850 },
  ability: { resolve: (ctx) => ctx.inform({ truth: note(['The word']), fake: note(['Another word']) }) },
});
const LENDER = fake({
  id: roleId('w-lender'),
  name: 'Lender',
  type: 'minion',
  abilityText: 'The Demon has the Lent ability while you work.',
  ability: {
    setup(ctx) {
      const demon = ctx.seated.find(ctx.isDemon);
      if (demon) ctx.grant(demon, LENT, { whileSourceWorks: true });
    },
  },
});

const FREE_GIVER = fake({
  id: roleId('w-free-giver'),
  name: 'Free Giver',
  type: 'minion',
  abilityText: 'The Demon has the Lent ability, for good.',
  ability: {
    setup(ctx) {
      const demon = ctx.seated.find(ctx.isDemon);
      if (demon) ctx.grant(demon, LENT);
    },
  },
});

const MISLEADER = fake({
  id: roleId('w-misleader'),
  name: 'Misleader',
  type: 'townsfolk',
  abilityText: 'The player in seat b registers as evil.',
  ability: {
    registersOther: (ctx, subject) =>
      subject === pid('b')
        ? { character: ctx.character(subject) as RoleId, type: 'minion', alignment: 'evil', alive: true }
        : null,
  },
});
const CHECKER = fake({
  id: roleId('w-checker'),
  name: 'Checker',
  type: 'townsfolk',
  abilityText: 'Each night, learn the alignment of the player in seat b and of the player in seat c.',
  night: { first: 900 },
  ability: {
    resolve: (ctx) => ctx.tell([ctx.registers(pid('b')).alignment, ctx.registers(pid('c')).alignment]),
  },
});

const GIVER = fake({
  id: roleId('w-giver'),
  name: 'Giver',
  type: 'fabled',
  abilityText: 'At dusk, every dead player regains their vote token.',
  ability: {
    onDusk(ctx) {
      for (const p of ctx.seated) if (!ctx.isAlive(p)) ctx.restoreGhostVote(p);
    },
  },
});

const rest = { c: 't1', d: 't2', e: 't3' };

describe('per-character pass: waking', () => {
  const stopped = (o: { drunk?: boolean; role?: RoleId } = {}) => {
    const s = scene({ a: o.role ?? STOPPER, b: KILLER, ...rest })
      .start()
      .nextNight();
    if (o.drunk) s.g.st({ type: 'add_condition', target: pid('a'), condition: 'drunk' });
    return s;
  };

  it('stopsWaking leaves pickers alone while collecting, and ignores the choice when the night resolves', () => {
    const s = stopped();
    expect(s.specs('b')).toHaveLength(1);
    s.submit({ a: ['b'] });
    expect(s.specs('b')).toHaveLength(1);
    s.submit({ b: ['c'] });
    s.review();
    expect(s.res.deaths).toEqual([]);
    expect(s.res.actors.some((x) => x.playerId === pid('b'))).toBe(false);
  });

  it('stopsWaking: the stopped player is still waited for, like anyone else', () => {
    const s = stopped().submit({ a: ['b'] });
    for (const id of ['c', 'd', 'e'].map(pid)) s.g.st({ type: 'submit_for', playerId: id, actions: {} });
    expect(s.g.rejected(pid('st'), { type: 'close_collecting', force: false })).toMatch(/Waiting for 1/);
  });

  it('stopsWaking leaves the ability alone when it chose someone else', () => {
    const s = stopped()
      .submit({ a: ['c'], b: ['d'] })
      .review();
    expect(s.res.deaths).toEqual([pid('d')]);
  });

  it('stopsWaking needs a working ability that acts earlier in the order', () => {
    const drunk = stopped({ drunk: true })
      .submit({ a: ['b'], b: ['d'] })
      .review();
    expect(drunk.res.deaths).toEqual([pid('d')]);
    const late = stopped({ role: TOO_LATE })
      .submit({ a: ['b'], b: ['d'] })
      .review();
    expect(late.res.deaths).toEqual([pid('d')]);
  });

  it('stopsWaking stops one ability: the holder still wakes for another', () => {
    const s = scene({ a: STOPPER, b: TWO_FACED, ...rest })
      .start()
      .nextNight();
    s.submit({ a: ['b'] });
    expect(s.specs('b').map((x) => x.roleId)).toEqual([KILLER, COMPANION]);
    s.submit({ b: { [KILLER]: ['c'], [COMPANION]: ['d'] } }).review();
    expect(s.res.deaths).toEqual([]);
    expect(s.res.actors.filter((x) => x.playerId === pid('b')).map((x) => x.roleId)).toEqual([COMPANION]);
  });

  it('wokeTonight counts a wake for an ability, and not a stopped one', () => {
    const woke = scene({ a: WATCHER, b: KILLER, c: STOPPER, d: 't1', e: 't2' })
      .start()
      .nextNight()
      .submit({ c: ['d'], b: ['e'] })
      .review();
    expect(woke.truth('a')).toEqual(['2 woke']);
    const stoppedNight = scene({ a: WATCHER, b: KILLER, c: STOPPER, d: 't1', e: 't2' })
      .start()
      .nextNight()
      .submit({ c: ['b'] })
      .review();
    expect(stoppedNight.truth('a')).toEqual(['1 woke']);
  });

  it('a jinx can wake an ability that would otherwise sleep', () => {
    const asleep = scene({ a: SLEEPER, b: 't1', c: 'd1', d: 't2', e: 't3' }, { extra: [WAKER] })
      .start()
      .submit({})
      .review();
    expect(asleep.res.actors.some((x) => x.playerId === pid('a'))).toBe(false);
    const woken = scene({ a: SLEEPER, b: WAKER, c: 'd1', d: 't2', e: 't3' }).start().submit({}).review();
    expect(woken.truth('a')).toEqual(['Awake']);
  });

  it('a jinx asked about another character holds only for its own pair', () => {
    const s = scene({ a: GAINER, b: BYSTANDER, c: 'd1', d: 't2', e: 't3' }, { extra: [GAINED] }).start();
    expect(s.truth('a')).toEqual(['yes no']);
    expect(s.truth('b')).toEqual(['no']);
  });

  it('nightEnd sees what happened after its own slot', () => {
    const s = scene({ a: REGRETTER, b: 't1', c: LATE_DRUNK, d: 'd1', e: 't2' }).start().nextNight().review();
    expect(s.res.deaths).toEqual([pid('a')]);
  });

  it('wakesTwice acts a second time, asks again, and keeps the results apart', () => {
    const s = scene({ a: COUNTER, b: DOUBLER, c: 'd1', d: 't1', e: 't2' })
      .start()
      .nextNight()
      .submit({ a: ['c'] })
      .review();
    expect(s.truth('a')).toEqual([`You chose ${pid('c')}`]);
    expect(s.res.questions).toHaveLength(1);
    s.answer('a', ['d']);
    expect(s.truth('a')).toEqual([`You chose ${pid('c')}`, `You chose ${pid('d')}`]);
    expect(new Set(s.res.results.map((r) => r.key)).size).toBe(2);
  });
  it('wakesTwice: the second act is asked its own decisions', () => {
    const s = scene({ a: DECIDER, b: DECIDER_TWICE, c: 'd1', d: 't1', e: 't2' })
      .start()
      .nextNight()
      .submit({ a: ['c'] })
      .review()
      .answer('a', ['d']);
    const asked = s.res.decisions.filter((d) => d.key.kind === 'w_said');
    expect(asked).toHaveLength(2);
    s.g.st({ type: 'decide', key: asked[1]!.key, option: 'yes' });
    expect(s.truth('a')).toEqual([`${pid('c')}: no`, `${pid('d')}: yes`]);
  });
});

describe('per-character pass: alignment and health', () => {
  it('guardsAlignment stops a change, and the caller is told', () => {
    const open = scene({ a: TURNER, b: 't1', c: 'd1', d: 't2', e: 't3' }).start();
    expect(open.truth('a')).toEqual(['turned']);
    expect(open.dawn().alignment('b')).toBe('evil');
    const held = scene({ a: TURNER, b: 't1', c: 'd1', d: 't2', e: 't3' }, { extra: [GUARD] });
    held.g.st({ type: 'set_storyteller_characters', roleIds: [GUARD] });
    held.start();
    expect(held.truth('a')).toEqual(['stopped']);
    expect(held.res.actors.find((x) => x.roleId === TURNER)?.outcome).toBe('b stays good');
    expect(held.dawn().alignment('b')).toBe('good');
    // Turning an evil player evil is no change, so there is nothing to stop.
    const same = scene({ a: TURNER, b: 'm1', c: 'd1', d: 't2', e: 't3' }, { extra: [GUARD] });
    same.g.st({ type: 'set_storyteller_characters', roleIds: [GUARD] });
    same.start();
    expect(same.truth('a')).toEqual(['turned']);
    expect(same.res.actors.find((x) => x.roleId === TURNER)?.outcome).toBe('');
  });

  it('shieldsFrom keeps a holder healthy, even while poisoned', () => {
    const s = scene({ a: HEALTHY, b: 't1', c: 'd1', d: 't2', e: 't3' }).start();
    for (const target of ['a', 'b'].map(pid)) s.g.st({ type: 'add_condition', target, condition: 'poisoned' });
    expect(s.impaired('a')).toBe(false);
    expect(s.impaired('b')).toBe(true);
  });

  it('shieldsFrom can name its source', () => {
    const s = scene({ a: DEMON_PROOF, b: POISON_DEMON, c: 't1', d: 't2', e: 't3' }).start();
    expect(s.impaired('a')).toBe(false);
    expect(s.impaired('c')).toBe(true);
    s.g.st({ type: 'add_condition', target: pid('a'), condition: 'drunk' });
    expect(s.impaired('a')).toBe(true);
  });

  it('guaranteesTruth keeps transformInfo off one player', () => {
    const cast = { a: COUNTER, b: WATCHER, c: LIAR, d: 't1', e: 't2' };
    const plain = scene(cast)
      .start()
      .submit({ a: ['d'] })
      .review();
    expect(plain.final('a')).toEqual(['A lie']);
    const kept = scene(cast, { extra: [TRUTH] });
    kept.g.st({ type: 'set_storyteller_characters', roleIds: [TRUTH] });
    kept
      .start()
      .submit({ a: ['d'] })
      .review();
    expect(kept.final('a')).toEqual([`You chose ${pid('d')}`]);
    expect(kept.final('b')).toEqual(['A lie']);
  });

  it('whileSourceWorks: a granted ability fails while its giver does, and comes back', () => {
    const s = scene({ a: 'd1', b: LENDER, c: 't1', d: 't2', e: 't3' }, { extra: [LENT] }).start();
    expect(s.final('a')).toEqual(['The word']);
    s.g.st({ type: 'add_condition', target: pid('b'), condition: 'poisoned' });
    expect(s.final('a')).toEqual(['Another word']);
    expect(s.row('a').causes).toEqual(['source not working']);
    s.nextNight();
    expect(s.final('a')).toEqual(['The word']);
    s.g.st({ type: 'mark_alive', playerId: pid('b'), alive: false });
    expect(s.final('a')).toEqual(['Another word']);
  });

  it('a granted ability not tied to its giver works whatever becomes of the giver', () => {
    const s = scene({ a: 'd1', b: FREE_GIVER, c: 't1', d: 't2', e: 't3' }, { extra: [LENT] }).start();
    s.g.st({ type: 'add_condition', target: pid('b'), condition: 'poisoned' });
    expect(s.final('a')).toEqual(['The word']);
    s.g.st({ type: 'mark_alive', playerId: pid('b'), alive: false });
    s.nextNight();
    expect(s.final('a')).toEqual(['The word']);
  });

  it('registersOther: one ability makes another player register falsely', () => {
    const s = scene({ a: CHECKER, b: 't1', c: 't2', d: MISLEADER, e: 'd1' }).start().review();
    expect(s.truth('a')).toEqual(['evil', 'good']);
  });
});

describe('per-character pass: the day', () => {
  it('adjustVote reweighs a recorded vote, and later hooks see the change', () => {
    const s = scene({ a: WEIGHT, b: 't1', c: EVIL_VOID, d: 't2', e: 't3' }).start().dawn();
    const vote = (voters: string[]) => {
      s.g.st({ type: 'record_vote', nominee: pid('d'), count: voters.length, voters: voters.map(pid) });
      const last = s.state.events.at(-1);
      return last?.kind === 'vote' ? last.count : null;
    };
    expect(vote(['a', 'd'])).toBe(2);
    expect(vote(['b', 'd'])).toBe(4);
    s.g.st({ type: 'record_vote', nominee: pid('d'), count: 3, voters: null });
    const noNames = s.state.events.at(-1);
    expect(noNames?.kind === 'vote' && noNames.count).toBe(3);
  });

  it('adjustVote: a tally can fall to zero', () => {
    const s = scene({ a: 't1', b: 't2', c: EVIL_VOID, d: 'm1', e: 't3' }).start().dawn();
    s.g.st({ type: 'record_vote', nominee: pid('a'), count: 2, voters: [pid('c'), pid('d')] as PlayerId[] });
    const last = s.state.events.at(-1);
    expect(last?.kind === 'vote' && last.count).toBe(0);
  });

  it('the Storyteller can be the nominator', () => {
    const s = scene({ a: 'virgin', b: 't1', c: 'd1', d: 't2', e: 't3' }).start().dawn();
    s.g.st({ type: 'record_nomination', nominator: null, nominee: pid('a') });
    expect(s.state.events.some((e) => e.kind === 'nomination' && e.nominator === null)).toBe(true);
    expect(s.state.prompts).toEqual([]);
  });

  it('swapSeats moves players, and neighbours follow', () => {
    const s = scene({ a: SWAPPER, b: 't1', c: 'd1', d: 't2', e: 't3' }).start().dawn();
    s.act(SWAPPER, 'swap', ['b', 'd']);
    expect(s.state.seats.map((x) => x.playerId)).toEqual(['a', 'd', 'c', 'b', 'e'].map(pid));
    expect(s.state.publishedSeating).toEqual(['a', 'd', 'c', 'b', 'e'].map(pid));
    // The first seat moves like any other, whichever of the two is named first.
    s.act(SWAPPER, 'swap', ['a', 'c']);
    s.act(SWAPPER, 'swap', ['e', 'c']);
    expect(s.state.seats.map((x) => x.playerId)).toEqual(['e', 'd', 'a', 'b', 'c'].map(pid));
    expect(s.state.publishedSeating).toEqual(['e', 'd', 'a', 'b', 'c'].map(pid));
  });

  it('onDusk runs before the night, and can end what a night gave', () => {
    const s = scene({ a: REGAIN, b: COUNTER, c: 'd1', d: 't1', e: 't2' }).start().dawn();
    s.g.st({ type: 'mark_alive', playerId: pid('b'), alive: false });
    s.dusk()
      .submit({ a: ['b'] })
      .review();
    const held = () => [...s.state.abilities.values()].find((x) => x.roleId === COUNTER);
    s.dawn();
    expect(held()?.survivesDeath).toBe(true);
    s.dusk();
    expect(held()?.survivesDeath).toBe(false);
  });

  it('restoreGhostVote gives a dead player their token back', () => {
    const s = scene({ a: 't1', b: 't2', c: 'd1', d: 't3', e: 't4' }, { extra: [GIVER] });
    s.g.st({ type: 'set_storyteller_characters', roleIds: [GIVER] });
    s.start().dawn();
    s.g.st({ type: 'mark_alive', playerId: pid('a'), alive: false });
    s.g.as(pid('a'), { type: 'use_ghost_vote' });
    expect(s.state.players.get(pid('a'))?.life.ghostVoteUsed).toBe(true);
    s.dusk();
    expect(s.state.players.get(pid('a'))?.life.ghostVoteUsed).toBe(false);
  });

  it('changesWinner reverses every end, even from a dead holder, unless impaired', () => {
    const s = scene({ a: REVERSER, b: 't1', c: 'd1', d: 't2', e: 't3' }).start().dawn();
    s.g.st({ type: 'mark_alive', playerId: pid('a'), alive: false });
    s.execute('c').dusk();
    expect(s.winners()).toEqual(['evil']);
    expect(s.state.gameEnd[0]?.reason).toMatch(/The winner changes\.$/);
    const drunk = scene({ a: REVERSER, b: 't1', c: 'd1', d: 't2', e: 't3' }).start().dawn();
    drunk.g.st({ type: 'add_condition', target: pid('a'), condition: 'drunk' });
    // Drunk until dusk, and the execution happens at dusk: still drunk when the Demon dies.
    drunk.execute('c').dusk();
    expect(drunk.winners()).toEqual(['good']);
    expect(drunk.state.gameEnd[0]?.reason).not.toMatch(/The winner changes/);
  });
});

describe('per-character pass: setup and views', () => {
  it('duplicates: a role may repeat when a rule on the script allows it', () => {
    const s = scene({ a: 't1', b: 't2', c: 'd1', d: MANY, e: POPE }, { extra: [] });
    const assign = (playerId: string, role: string) => ({
      type: 'assign_character' as const,
      playerId: pid(playerId),
      roleId: role as RoleId,
    });
    s.g.st(assign('a', MANY));
    expect(s.character('a')).toBe(MANY);
    s.g.st(assign('b', 't-town-3'));
    expect(s.character('b')).toBe('t-town-3');
    const blocked = () =>
      s.g
        .grimoire()
        .setup.checklist.filter((c) => c.id.startsWith('duplicate:'))
        .map((c) => c.id);
    expect(blocked()).toEqual([]);
    // Any other role may be doubled up while setting up, but the game cannot start until it is undone.
    s.g.st(assign('d', 't-demon-1'));
    expect(s.character('d')).toBe('t-demon-1');
    expect(blocked()).toEqual(['duplicate:t-demon-1']);
    expect(s.g.rejected(pid('st'), { type: 'begin_first_night' })).toMatch(/Only one player can be/);
    s.g.st(assign('d', MANY));
    expect(blocked()).toEqual([]);
  });

  it('duplicates: once the game is running a role cannot be doubled up', () => {
    const s = scene({ a: 't1', b: 't2', c: 'd1', d: 't3', e: 't4' }).start();
    expect(
      s.g.rejected(pid('st'), {
        type: 'assign_character',
        playerId: pid('d'),
        roleId: 't-demon-1' as RoleId,
      }),
    ).toMatch(/already assigned/);
  });

  it('duplicates: each holder acts for themselves', () => {
    const s = scene({ a: SELF_COPY, b: SELF_COPY, c: 'd1', d: 't1', e: 't2' }).start().submit({}).review();
    expect(s.truth('a')).toEqual(['Mine']);
    expect(s.truth('b')).toEqual(['Mine']);
  });

  it('notBluffable keeps a good character that is out of play off the Demon bluffs', () => {
    const s = scene({ a: 't1', b: 't2', c: 'd1', d: 't3', e: 't4' }, { extra: [NO_BLUFF] });
    const candidates = s.g.grimoire().setup.bluffCandidates;
    expect(candidates).toContain('t-town-5');
    expect(candidates).not.toContain(NO_BLUFF);
    expect(s.g.rejected(pid('st'), { type: 'set_bluffs', roleIds: [NO_BLUFF] })).toMatch(/Bluffs must be/);
  });

  it('hidesCharacter shows a player nothing until the hook lets it go', () => {
    const s = scene({ a: 't1', b: 't2', c: 'd1', d: 't3', e: 't4' }, { extra: [HIDER] });
    s.g.st({ type: 'set_storyteller_characters', roleIds: [HIDER] });
    s.start().dawn();
    expect(s.g.view(pid('a')).me.role).toBeNull();
    s.g.st({ type: 'mark_alive', playerId: pid('a'), alive: false });
    expect(s.g.view(pid('a')).me.role).not.toBeNull();
  });

  it('appearsDead tells the table a living player died', () => {
    const s = scene({ a: UNDEAD, b: KILLER, c: 't1', d: 't2', e: 't3' }).start().nextNight();
    s.submit({ b: ['a'] }).dawn();
    expect(s.alive('a')).toBe(true);
    expect(s.state.publicDead).toEqual([pid('a')]);
  });
});

const SLEEPER = fake({
  id: roleId('w-sleeper'),
  name: 'Sleeper',
  type: 'townsfolk',
  abilityText: 'You do not wake, unless a jinx wakes you.',
  night: { first: 800, other: 800 },
  ability: {
    wakes: (ctx) => ctx.jinx('wakes'),
    resolve: (ctx) => ctx.tell(['Awake']),
  },
});
const WAKER = fake({
  id: roleId('w-waker'),
  name: 'Waker',
  type: 'townsfolk',
  abilityText: 'You have no ability of your own.',
});
registerJinx(
  defineJinx({
    a: SLEEPER,
    b: WAKER,
    text: 'If the Waker is in play, the Sleeper wakes each night.',
    handling: 'engine',
    source: 'test',
    hooks: { wakes: (ctx) => ctx.inPlay.includes(WAKER) },
  }),
);

const GAINED = fake({ id: roleId('w-gained'), name: 'Gained', type: 'townsfolk', abilityText: 'Nothing.' });
const GAINER = fake({
  id: roleId('w-gainer'),
  name: 'Gainer',
  type: 'townsfolk',
  abilityText: 'The first night, learn whether gaining the Gained, or the Waker, is jinxed for you.',
  night: { first: 860 },
  ability: {
    resolve: (ctx) =>
      ctx.tell([`${ctx.jinx('onGain', GAINED) ? 'yes' : 'no'} ${ctx.jinx('onGain', WAKER) ? 'yes' : 'no'}`]),
  },
});
const BYSTANDER = fake({
  id: roleId('w-bystander'),
  name: 'Bystander',
  type: 'townsfolk',
  abilityText: 'The first night, learn whether gaining the Gained is jinxed for you.',
  night: { first: 861 },
  ability: { resolve: (ctx) => ctx.tell([ctx.jinx('onGain', GAINED) ? 'yes' : 'no']) },
});
registerJinx(
  defineJinx({
    a: GAINED,
    b: GAINER,
    text: 'The Gainer who gains the Gained is told so.',
    handling: 'engine',
    source: 'test',
    hooks: { onGain: () => true },
  }),
);

const NO_BLUFF = fake({
  id: roleId('w-no-bluff'),
  name: 'No Bluff',
  type: 'townsfolk',
  abilityText: 'You are never a Demon bluff.',
  setupRules: { notBluffable: true },
});

const SELF_COPY = fake({
  id: roleId('w-self-copy'),
  name: 'Self Copy',
  type: 'townsfolk',
  abilityText: 'Each night, learn a word.',
  setupRules: { duplicates: 'self' },
  night: { first: 870 },
  ability: { resolve: (ctx) => ctx.tell(['Mine']) },
});
