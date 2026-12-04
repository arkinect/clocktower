// One test per row of docs/mechanics.md. Every character here is a throwaway: none of them is in the game.
import { roleId, type PlayerId, type RoleId } from '@ct/protocol';
import { describe, expect, it } from 'vitest';
import { catalog, defineRole, note, num, registerRole, type RoleDef } from '../../src';
import { characters } from '../../src/night/info';
import { handOverDemon } from '../../src/roles/lib';
import { scene } from '../scenario';
import { TRAVELLER } from '../helpers/plain';
import { pid, ST } from '../helpers/game';

function fake<S>(def: Parameters<typeof defineRole<S>>[0]): RoleId {
  registerRole(defineRole<S>(def) as RoleDef);
  return def.id;
}

const self = (ctx: { holder: PlayerId }) => ctx.holder;

const CHANGER = fake({
  id: roleId('x-changer'),
  name: 'Changer',
  type: 'townsfolk',
  abilityText: 'Each night, the player after you becomes a Mutant.',
  night: { first: 1000, other: 1000 },
  ability: {
    resolve(ctx) {
      const next = ctx.aliveNeighbours(ctx.holder)[1] as PlayerId;
      ctx.changeCharacter(next, roleId('x-mutant'), { reason: 'changed', alignment: 'natural', noActTonight: true });
    },
  },
});
fake({ id: roleId('x-mutant'), name: 'Mutant', type: 'minion', abilityText: 'A character others become.' });

const DONOR = fake({
  id: roleId('x-donor'),
  name: 'Donor',
  type: 'townsfolk',
  abilityText: 'The first night, the player two after you gains the Seer ability.',
  night: { first: 999 },
  ability: { resolve: (ctx) => void ctx.grant(ctx.seated[2] as PlayerId, SEER) },
});
// A Demon who hands over to the player two after the first seat, and a Minion whose poison lasts.
const PASSER = fake({
  id: roleId('x-passer'),
  name: 'Passer',
  type: 'demon',
  abilityText: 'Each night*, the third player becomes the Demon in your place.',
  night: { other: 1001 },
  ability: { resolve: (ctx) => handOverDemon(ctx, ctx.seated[2] as PlayerId, ctx.holder) },
});
const SPOILER = fake({
  id: roleId('x-spoiler'),
  name: 'Spoiler',
  type: 'minion',
  abilityText: 'The first night, the player after you is poisoned for good.',
  night: { first: 1001 },
  ability: { resolve: (ctx) => ctx.addCondition(ctx.seated[3] as PlayerId, 'poisoned', { until: 'removed' }) },
});
const ONE_CHANGER = fake({
  id: roleId('x-one-changer'),
  name: 'One Changer',
  type: 'townsfolk',
  abilityText: 'The first night, the player after you becomes a Mutant.',
  night: { first: 1000 },
  ability: {
    resolve(ctx) {
      const next = ctx.aliveNeighbours(ctx.holder)[1] as PlayerId;
      ctx.changeCharacter(next, roleId('x-mutant'), { reason: 'changed', alignment: 'natural' });
    },
  },
});

/** Makes the player after them a Counter, which acts later in the night: at once, or from the next night. */
const counterMaker = (id: string, noActTonight: boolean) =>
  fake({
    id: roleId(id),
    name: id,
    type: 'townsfolk',
    abilityText: 'The first night, the player after you becomes the Counter.',
    night: { first: 1000 },
    ability: {
      resolve: (ctx) =>
        ctx.changeCharacter(ctx.aliveNeighbours(ctx.holder)[1] as PlayerId, COUNTER, {
          reason: 'changed',
          alignment: 'natural',
          noActTonight,
        }),
    },
  });

const TURNCOAT = fake({
  id: roleId('x-turncoat'),
  name: 'Turncoat',
  type: 'townsfolk',
  abilityText: 'The player after you turns evil.',
  night: { first: 1001 },
  ability: {
    resolve: (ctx) => ctx.changeAlignment(ctx.aliveNeighbours(ctx.holder)[1] as PlayerId, 'evil', 'turned'),
  },
});

const SEER = fake({
  id: roleId('x-seer'),
  name: 'Seer',
  type: 'townsfolk',
  abilityText: 'Each night, learn your own ability name.',
  night: { first: 1100, other: 1100 },
  ability: {
    resolve: (ctx) =>
      ctx.inform({ truth: note([ctx.believed ? 'I only think so' : 'I really can']), fake: note(['Something false']) }),
  },
});

const COUNTER = fake({
  id: roleId('x-counter'),
  name: 'Counter',
  type: 'townsfolk',
  abilityText: 'Each night, learn a number.',
  night: { first: 1101, other: 1101 },
  ability: {
    resolve: (ctx) => ctx.informNumber(3, 0, 5, (n) => [`You counted ${n}.`]),
  },
});
const COUNTER_NOW = counterMaker('x-counter-now', false);
const COUNTER_LATER = counterMaker('x-counter-later', true);

const GIVER = fake({
  id: roleId('x-giver'),
  name: 'Giver',
  type: 'townsfolk',
  abilityText: 'Grants the Seer and the Counter, hidden under this name.',
  night: { first: 1002 },
  ability: {
    resolve(ctx) {
      ctx.grant(ctx.holder, SEER, { shownAs: ctx.ability.roleId, startInfo: true });
      ctx.grant(ctx.holder, COUNTER, { shownAs: ctx.ability.roleId, startInfo: true });
    },
  },
});

const HERALD = fake({
  id: roleId('x-herald'),
  name: 'Herald',
  type: 'townsfolk',
  abilityText: 'Each night, learn a number, under its own heading.',
  night: { first: 1102 },
  ability: { resolve: (ctx) => ctx.inform({ title: 'A sign', truth: num(7) }) },
});
const HERALD_GIVER = fake({
  id: roleId('x-herald-giver'),
  name: 'Herald Giver',
  type: 'townsfolk',
  abilityText: 'Grants the Herald, hidden under this name.',
  night: { first: 1004 },
  ability: { resolve: (ctx) => void ctx.grant(ctx.holder, HERALD, { shownAs: ctx.ability.roleId, startInfo: true }) },
});

const IMAGINER = fake({
  id: roleId('x-imaginer'),
  name: 'Imaginer',
  type: 'townsfolk',
  abilityText: 'Believes in the Seer.',
  night: { first: 1003 },
  ability: {
    resolve(ctx) {
      ctx.grant(ctx.holder, SEER, { perceivedOnly: true, startInfo: true });
    },
  },
});

const MOVER = fake({
  id: roleId('x-mover'),
  name: 'Mover',
  type: 'townsfolk',
  abilityText: 'Holds a token that moves on each night.',
  night: { first: 1004, other: 1004 },
  flags: { holderIsDemon: true },
  ability: {
    resolve: (ctx) => ctx.move(ctx.ability.id, ctx.aliveNeighbours(ctx.holder)[1] as PlayerId),
  },
});

const FABLED = fake<{ ran: number }>({
  id: roleId('x-fabled'),
  name: 'Sage',
  type: 'fabled',
  abilityText: 'Held by the Storyteller; acts each night.',
  night: { first: 900, other: 900 },
  initialState: () => ({ ran: 0 }),
  ability: {
    resolve(ctx) {
      // Nobody holds it, so nothing makes it drunk or poisoned, and nobody is told anything.
      if (!ctx.impaired) ctx.setState({ ran: ctx.state.ran + 1 });
      ctx.tell(['Nobody hears this.']);
    },
  },
});

const LORIC = fake({ id: roleId('x-loric'), name: 'Lore', type: 'loric', abilityText: 'Fixed at setup.' });
const LORIC_TOO = fake({ id: roleId('x-loric-too'), name: 'More lore', type: 'loric', abilityText: 'Also fixed.' });

const EVIL_FACE = fake({
  id: roleId('x-evil-face'),
  name: 'Evil Face',
  type: 'outsider',
  abilityText: 'Registers as an evil Imposter.',
  ability: {
    registersAs: (ctx) => ({
      character: roleId('x-mutant'),
      type: 'minion',
      alignment: 'evil',
      alive: !ctx.isAlive(ctx.holder),
    }),
  },
});

const ASKER = fake({
  id: roleId('x-asker'),
  name: 'Asker',
  type: 'townsfolk',
  abilityText: 'Learns what the player after you registers as.',
  night: { first: 1200, other: 1200 },
  ability: {
    resolve(ctx) {
      const t = ctx.aliveNeighbours(ctx.holder)[1] as PlayerId;
      const r = ctx.registers(t, 'character');
      ctx.tell([`${r.character} ${r.type} ${r.alignment} ${r.alive ? 'alive' : 'dead'}`]);
    },
  },
});

const ALWAYS_ADD = fake({
  id: roleId('x-outsiders'),
  name: 'Crowder',
  type: 'minion',
  abilityText: 'Three extra Outsiders, no Demon, sits next to a Minion.',
  setupRules: {
    neighbours: 'minion',
    notBluffable: true,
    counts(c) {
      c[1] += 3;
      c[0] -= 2;
      c[3] -= 1;
    },
  },
});

// Thinks they are a Townsfolk whose ability does nothing at all.
const DREAMER = fake({
  id: roleId('x-dreamer'),
  name: 'Dreamer',
  type: 'outsider',
  abilityText: 'You think you are a Townsfolk, but your ability does nothing.',
  believes: { allowed: (r) => r.type === 'townsfolk', label: 'a Townsfolk', perceivedOnly: true },
});

const BAG = fake({
  id: roleId('x-bag'),
  name: 'Bagged',
  type: 'outsider',
  abilityText: 'Draws another token.',
  believes: { allowed: (r) => r.type === 'demon', label: 'a Demon' },
});

const HIDER = fake({
  id: roleId('x-hider'),
  name: 'Hider',
  type: 'minion',
  abilityText: 'Is left out of the Minion info, and the Demon hears a word.',
  ability: {
    modifyEvilInfo(ctx, info) {
      info.minions = info.minions.filter((x) => x !== ctx.holder);
      info.demonLines.push('A secret word.');
    },
  },
});

const seen: string[] = [];
const WATCHER = fake({
  id: roleId('x-watcher'),
  name: 'Watcher',
  type: 'townsfolk',
  abilityText: 'Sees day events.',
  ability: {
    onDayEvent: (_ctx, e) => void seen.push(e.kind),
    checkGameEnd(ctx) {
      if (ctx.n >= 1 && ctx.seated.filter((id) => !ctx.isAlive(id)).length >= 2) {
        ctx.suggestGameEnd('watcher', 'evil', 'Two have died.');
      }
    },
  },
});

const LIAR = fake({
  id: roleId('x-liar'),
  name: 'Liar',
  type: 'demon',
  abilityText: 'All information is false.',
  // Twists only the Seer's information, building on what it was going to say.
  ability: { transformInfo: (_ctx, info) => (info.roleId === 'x-seer' ? ['Twisted', ...info.suggested] : null) },
});
const LIAR2 = fake({
  id: roleId('x-liar2'),
  name: 'Second Liar',
  type: 'minion',
  abilityText: 'All information is false, again.',
  ability: { transformInfo: (_ctx, info) => (info.roleId === 'x-seer' ? ['Twisted', ...info.suggested] : null) },
});

const SPY = fake({
  id: roleId('x-spy'),
  name: 'Peeker',
  type: 'minion',
  abilityText: 'Sees the Grimoire.',
  ability: {
    visibility: (ctx) => [
      { title: 'Grimoire', lines: ctx.seated.map((id) => `${ctx.name(id)}: ${ctx.roleName(ctx.character(id))}`) },
    ],
  },
});

const order: string[] = [];
const guard = (id: string, priority: number, result: 'pass' | 'prevent' | 'redirect') =>
  fake({
    id: roleId(id),
    name: id,
    type: 'townsfolk',
    abilityText: 'Guards a kill.',
    flags: { interceptPriority: priority },
    ability: {
      interceptKill(ctx, kill) {
        order.push(id);
        if (kill.target !== ctx.holder) return 'pass';
        if (result !== 'redirect') return result;
        return kill.redirected ? 'pass' : { redirect: ctx.aliveNeighbours(ctx.holder)[1] as PlayerId };
      },
    },
  });
const GUARD_PASS = guard('x-guard-pass', 80, 'pass');
const GUARD_STOP = guard('x-guard-stop', 40, 'prevent');
const GUARD_MOVE = guard('x-guard-move', 45, 'redirect');

const KILLER = fake({
  id: roleId('x-killer'),
  name: 'Killer',
  type: 'demon',
  abilityText: 'Each night, choose a player: they die.',
  night: { other: 500 },
  ability: {
    picker: (ctx) => ({
      title: 'Killer',
      prompt: 'Choose.',
      fields: [{ kind: 'player', label: 'Player', options: ctx.seated }],
    }),
    resolve(ctx) {
      const [t] = ctx.choice as PlayerId[];
      if (t) ctx.attemptKill(t, 'demon_attack');
    },
  },
});

const deaths: string[] = [];
const MOURNER = fake({
  id: roleId('x-mourner'),
  name: 'Mourner',
  type: 'townsfolk',
  abilityText: 'Hears about every death.',
  flags: { worksWhileDead: true },
  ability: {
    onDeath: (ctx, d) => void deaths.push(`${ctx.name(d.playerId)}:${d.cause}`),
  },
});

const AURA = fake({
  id: roleId('x-aura'),
  name: 'Aura',
  type: 'demon',
  abilityText: 'The player after you is poisoned.',
  ability: {
    deriveConditions: (ctx) => [{ target: ctx.aliveNeighbours(ctx.holder)[1] as PlayerId, type: 'poisoned' }],
  },
});
// Two characters that each poison the other, while the other works: the mutual dependency.
const LOCK_A = fake({
  id: roleId('x-lock-a'),
  name: 'Lock A',
  type: 'townsfolk',
  abilityText: 'The other Lock is poisoned.',
  ability: {
    deriveConditions: (ctx) => ctx.playersWith(roleId('x-lock-b')).map((target) => ({ target, type: 'poisoned' })),
  },
});
const LOCK_B = fake({
  id: roleId('x-lock-b'),
  name: 'Lock B',
  type: 'townsfolk',
  abilityText: 'The other Lock is poisoned.',
  ability: { deriveConditions: (ctx) => ctx.playersWith(LOCK_A).map((target) => ({ target, type: 'poisoned' })) },
});

const QUIZ = fake({
  id: roleId('x-quiz'),
  name: 'Quizzer',
  type: 'townsfolk',
  abilityText: 'Asks the player after you a question.',
  night: { first: 1300 },
  ability: {
    resolve(ctx) {
      const t = ctx.aliveNeighbours(ctx.holder)[1] as PlayerId;
      const answer = ctx.ask({
        to: t,
        asksOther: true,
        spec: {
          title: 'Quizzer',
          prompt: 'Yes or no?',
          allowDecline: true,
          fields: [{ kind: 'option', label: 'Answer', options: ['y', 'n'] }],
        },
      });
      ctx.tell([answer ? (answer.length ? `They said ${answer[0]}` : 'They declined') : 'No answer yet']);
    },
  },
});

const QUIZ_GIVER = fake({
  id: roleId('x-quiz-giver'),
  name: 'Quiz Giver',
  type: 'townsfolk',
  abilityText: 'Grants the Quizzer, hidden under this name.',
  night: { first: 1005 },
  ability: { resolve: (ctx) => void ctx.grant(ctx.holder, QUIZ, { shownAs: ctx.ability.roleId }) },
});
const MANY_QUIZ = fake({
  id: roleId('x-many-quiz'),
  name: 'Many Quizzer',
  type: 'townsfolk',
  abilityText: 'Asks the player after you two questions, and the player before you one.',
  night: { first: 1302 },
  ability: {
    resolve(ctx) {
      const [before, after] = ctx.aliveNeighbours(ctx.holder) as [PlayerId, PlayerId];
      const spec = (title: string) => ({
        title,
        fields: [{ kind: 'option' as const, label: 'Answer', options: ['y', 'n'] }],
      });
      const said = [
        ctx.ask({ to: after, key: 'first', asksOther: true, spec: spec('First') }),
        ctx.ask({ to: after, key: 'second', asksOther: true, spec: spec('Second') }),
        ctx.ask({ to: before, asksOther: true, spec: spec('Before') }),
      ];
      ctx.tell([said.map((x) => x?.[0] ?? '-').join(' ')]);
    },
  },
});
const PAIRS = fake({
  id: roleId('x-pairs'),
  name: 'Pairs',
  type: 'townsfolk',
  abilityText: 'Each night, choose two players, then up to three rows, then one row.',
  night: { first: 1800 },
  ability: {
    picker: (ctx) => ({
      title: 'Pairs',
      // Only the holder can be chosen: two different players can't be.
      fields: [
        { kind: 'player', label: 'One', options: [ctx.holder] },
        { kind: 'player', label: 'Two', options: [ctx.holder] },
      ],
      distinct: true,
    }),
    resolve: () => undefined,
  },
});
const SAME_PAIRS = fake({
  id: roleId('x-same-pairs'),
  name: 'Same Pairs',
  type: 'townsfolk',
  abilityText: 'Each night, choose a player twice: the same one will do.',
  night: { first: 1801 },
  ability: {
    picker: (ctx) => ({
      title: 'Same Pairs',
      fields: [
        { kind: 'player', label: 'One', options: [ctx.holder] },
        { kind: 'player', label: 'Two', options: [ctx.holder] },
      ],
    }),
    resolve: () => undefined,
  },
});
const ROWS = (id: string, maxRows: number) =>
  fake({
    id: roleId(id),
    name: id,
    type: 'townsfolk',
    abilityText: `Each night, choose up to ${maxRows} players.`,
    night: { first: 1802 },
    ability: {
      picker: (ctx) => ({ title: id, maxRows, fields: [{ kind: 'player', label: 'Player', options: ctx.seated }] }),
      resolve: () => undefined,
    },
  });
const THREE_ROWS = ROWS('x-three-rows', 3);
const ONE_ROW = ROWS('x-one-row', 1);

const MARKER = fake({
  id: roleId('x-marker'),
  name: 'Marker',
  type: 'townsfolk',
  abilityText: 'The first night, mark the player after you with a number. Each other night, learn it.',
  night: { first: 1900, other: 1900 },
  ability: {
    resolve(ctx) {
      const [mark] = ctx.conditionsFrom('marker');
      if (mark) ctx.tell([`Marked ${String(mark.data)}`]);
      else ctx.addCondition(ctx.aliveNeighbours(ctx.holder)[1] as PlayerId, 'marker', { until: 'removed', data: 7 });
    },
  },
});

const SHY_QUIZ = fake({
  id: roleId('x-shy-quiz'),
  name: 'Shy Quizzer',
  type: 'townsfolk',
  abilityText: 'If the Storyteller agrees, asks the player after you a question.',
  night: { first: 1301 },
  ability: {
    resolve(ctx) {
      const t = ctx.aliveNeighbours(ctx.holder)[1] as PlayerId;
      const go = ctx.decide({
        key: { kind: 'x_shy' },
        title: 'Ask?',
        description: 'Should the Quizzer ask?',
        options: [
          { id: 'no', label: 'No' },
          { id: 'yes', label: 'Yes' },
        ],
        default: 'no',
      });
      if (go !== 'yes') return;
      ctx.ask({
        to: t,
        asksOther: true,
        spec: {
          title: 'Shy',
          prompt: 'Yes or no?',
          fields: [{ kind: 'option', label: 'Answer', options: ['y', 'n'] }],
        },
      });
    },
  },
});

const BROKEN = fake({
  id: roleId('x-broken'),
  name: 'Broken',
  type: 'townsfolk',
  abilityText: 'Malfunctions every night.',
  night: { first: 150 },
  ability: { resolve: (ctx) => ctx.malfunction(ctx.holder, 'test', 'Broke') },
});

const CHOOSER = fake({
  id: roleId('x-chooser'),
  name: 'Chooser',
  type: 'townsfolk',
  abilityText: 'Chooses a player.',
  night: { first: 1500 },
  ability: {
    picker: (ctx) => ({
      title: 'Chooser',
      prompt: 'Choose.',
      fields: [{ kind: 'player', label: 'Player', options: ctx.seated }],
    }),
    resolve: () => undefined,
  },
});
const CHOSEN = fake({
  id: roleId('x-chosen'),
  name: 'Chosen',
  type: 'outsider',
  abilityText: 'Hears who chose them.',
  ability: {
    onChosen: (ctx, by) => ctx.notify(self(ctx), 'Chosen', [`${ctx.name(by.player)} chose you`]),
  },
});

const EARLY = fake({
  id: roleId('x-early'),
  name: 'Early',
  type: 'townsfolk',
  abilityText: 'Asks a coin, then a die.',
  night: { first: 1600 },
  ability: {
    resolve(ctx) {
      const options = [
        { id: 'x', label: 'x' },
        { id: 'y', label: 'y' },
      ];
      const first = ctx.decide<string>({
        key: { kind: 'first' },
        title: 'First',
        description: '',
        options,
        default: 'x',
      });
      if (first === 'x')
        ctx.decide<string>({ key: { kind: 'only_x' }, title: 'A', description: '', options, default: 'x' });
      const later = ctx.decide<string>({
        key: { kind: 'later' },
        title: 'Later',
        description: '',
        options,
        default: 'x',
      });
      ctx.tell([`${first} ${later}`]);
    },
  },
});

/** Two abilities that ask the Storyteller the same kind of decision: one keyed only by kind, by subject, by detail. */
const XY = [
  { id: 'x', label: 'x' },
  { id: 'y', label: 'y' },
];
const SPLIT_A = fake({
  id: roleId('x-split-a'),
  name: 'Split A',
  type: 'townsfolk',
  abilityText: 'Asks three things of one kind.',
  night: { first: 1700 },
  ability: {
    resolve(ctx) {
      const ask = (key: { kind: string; subject?: string; detail?: string }) =>
        ctx.decide<string>({ key, title: 'Split', description: '', options: XY, default: 'x' });
      const plain = ask({ kind: 'split' });
      const bySubject = ask({ kind: 'split', subject: 'p' });
      const byDetail = ask({ kind: 'split', detail: 'r' });
      ctx.tell([`${plain} ${bySubject} ${byDetail}`]);
    },
  },
});
const SPLIT_B = fake({
  id: roleId('x-split-b'),
  name: 'Split B',
  type: 'townsfolk',
  abilityText: 'Asks one thing of the same kind.',
  night: { first: 1701 },
  ability: {
    resolve: (ctx) =>
      ctx.tell([
        ctx.decide<string>({ key: { kind: 'split' }, title: 'Split', description: '', options: XY, default: 'x' }),
      ]),
  },
});

const PROMPTER = fake({
  id: roleId('x-prompter'),
  name: 'Prompter',
  type: 'townsfolk',
  abilityText: 'When a player is nominated, the Storyteller may have them die.',
  ability: {
    onDayEvent(ctx, e) {
      if (e.kind !== 'nomination') return;
      ctx.prompt({
        kind: 'smite',
        subject: e.nominee,
        title: `Smite ${ctx.name(e.nominee)}?`,
        description: 'The Prompter asks.',
        options: [
          { id: 'yes', label: 'Yes' },
          { id: 'no', label: 'No' },
        ],
      });
    },
    onPrompt(ctx, kind, subject, option) {
      if (kind === 'smite' && option === 'yes' && subject) ctx.forceKill(subject as PlayerId, 'smite');
    },
  },
});

const SELF_AWARE = fake({
  id: roleId('x-self-aware'),
  name: 'Self-aware',
  type: 'townsfolk',
  abilityText: 'Each night, you may choose a player. Learn whether you chose, and what is wrong with you.',
  night: { first: 1700, other: 1700 },
  ability: {
    picker: (ctx) => ({
      title: 'Self-aware',
      prompt: 'Choose, or decline.',
      allowDecline: true,
      fields: [{ kind: 'player', label: 'Player', options: ctx.seated }],
    }),
    resolve(ctx) {
      ctx.tell([`${ctx.chose ? 'chose' : 'did not choose'} ${ctx.choice.length}`, ...ctx.causes]);
    },
  },
});

const CASTER = fake({
  id: roleId('x-caster'),
  name: 'Caster',
  type: 'townsfolk',
  abilityText: 'You start knowing which characters the evil players are, or that there are none.',
  night: { first: 1800 },
  ability: {
    resolve(ctx) {
      const evil = ctx.seated.filter((id) => ctx.alignmentOf(id) === 'evil' && ctx.character(id) !== null);
      ctx.inform({ truth: characters(evil.map((id) => ctx.character(id) as RoleId)) });
    },
  },
});

const scriptOf = (...ids: RoleId[]) => ({ extra: ids as string[] });
// Two answers dusk reads, so the night waits for both: one with a heading of its own, one under the role's name.
const WAITER = fake<{ answered: boolean }>({
  id: roleId('x-waiter'),
  name: 'Waiter',
  type: 'townsfolk',
  abilityText: 'Each day, the Storyteller says who you served.',
  initialState: () => ({ answered: false }),
  ability: {
    dayActions: (ctx) =>
      ctx.state.answered
        ? []
        : [
            { action: 'served', title: 'Who was served?', prompt: 'Who?', blocksNight: true, fields: [] },
            { action: 'tipped', prompt: 'Who tipped?', blocksNight: true, fields: [] },
          ],
    applyDayAction(ctx) {
      ctx.setState({ answered: true });
      return { summary: 'Served.', effective: true };
    },
  },
});

const five = { b: 't1', c: 'd1', d: 't2', e: 't3' };

describe('mechanics', () => {
  it('character change on any player', () => {
    const s = scene({ a: CHANGER, ...five }).start();
    s.dawn();
    expect(s.character('b')).toBe('x-mutant');
    expect(s.alignment('b')).toBe('evil');
    expect(s.g.player(pid('b')).history.some((h) => h.kind === 'character')).toBe(true);
    expect([...s.state.abilities.values()].some((x) => x.roleId === 'x-mutant' && x.activeUntil !== 'removed')).toBe(
      true,
    );
    // Their new character acts later the same night, unless the change says it starts the next night.
    expect(
      scene({ a: COUNTER_NOW, ...five })
        .start()
        .truth('b'),
    ).toEqual(['You counted 3.']);
    expect(
      scene({ a: COUNTER_LATER, ...five })
        .start()
        .truth('b'),
    ).toEqual([]);
    // An ability someone else gave them is theirs whatever character they become.
    const given = scene({ a: DONOR, b: ONE_CHANGER, c: 't1', d: 'd1', e: 't2' }).start().nextNight();
    expect(given.character('c')).toBe('x-mutant');
    expect(given.truth('c')).toEqual(['I really can']);
  });

  it('a Minion who becomes the Demon keeps what they gained, and what their old ability did stays done', () => {
    const s = scene({ a: DONOR, b: PASSER, c: SPOILER, d: 't1', e: 't2' }).start().nextNight().dawn();
    expect(s.character('c')).toBe('x-passer');
    const held = [...s.state.abilities.values()].filter(
      (x) => x.holder.kind === 'player' && x.holder.id === pid('c') && x.activeUntil !== 'removed',
    );
    expect(held.map((x) => x.roleId).sort()).toEqual([SEER, PASSER].sort());
    expect(s.impaired('d')).toBe(true);
  });

  it('alignment change', () => {
    const s = scene({ a: TURNCOAT, ...five })
      .start()
      .dawn();
    expect(s.alignment('b')).toBe('evil');
    expect(s.character('b')).toBe('t-town-1');
  });

  it('gained, hidden and moving abilities', () => {
    const s = scene({ a: GIVER, ...five }).start();
    // Hidden: a number comes bare, under the name it is shown as, and words with no value behind them not at all.
    const row = s.res.results.find((r) => r.playerId === pid('a') && r.roleId === COUNTER);
    expect(row).toMatchObject({ truth: ['3'], title: 'Giver' });
    expect(row?.alternatives).toEqual([['0'], ['1'], ['2'], ['3'], ['4'], ['5']]);
    expect(s.res.results.find((r) => r.playerId === pid('a') && r.roleId === SEER)).toBeUndefined();
    const m = scene({ a: MOVER, ...five, c: 't4' })
      .start()
      .dawn();
    expect(m.state.abilities.get(m.ability(MOVER))?.holder).toEqual({ kind: 'player', id: pid('b') });
    expect(m.g.grimoire().players.find((p) => p.id === pid('b'))?.isDemon).toBe(true);
  });

  it('a condition keeps what its ability stored on it', () => {
    expect(
      scene({ a: MARKER, ...five })
        .start()
        .nextNight()
        .truth('a'),
    ).toEqual(['Marked 7']);
  });

  it('a result under its own heading, unless the ability is hidden under another name', () => {
    expect(
      scene({ a: HERALD, ...five })
        .start()
        .row('a').title,
    ).toBe('A sign');
    expect(
      scene({ a: HERALD_GIVER, ...five }, { extra: [HERALD] })
        .start()
        .row('a').title,
    ).toBe('Herald Giver');
  });

  it('believed-only ability', () => {
    const s = scene({ a: IMAGINER, ...five }).start();
    expect(s.truth('a')).toEqual(['I only think so']);
    // The Review tab says why their answer need not be the truth.
    expect(s.row('a')).toMatchObject({ impaired: true, causes: ['perceived only'] });
    // A character that thinks it is another whose ability does nothing.
    const dream = scene({ a: DREAMER, ...five }, { believed: { a: 'empath' } });
    const believed = [...dream.state.abilities.values()].find((x) => x.roleId === 'empath');
    expect(believed?.perceivedOnly).toBe(true);
  });

  it('abilities with no player holder', () => {
    const s = scene({ a: 't4', ...five }, scriptOf(FABLED, LORIC));
    s.g.st({ type: 'set_storyteller_characters', roleIds: [FABLED, LORIC] });
    // Their cards go to the phones with the script's, even when the script does not name them.
    s.g.st({ type: 'set_script', roleIds: s.state.script.filter((r) => r !== FABLED && r !== LORIC) });
    expect(catalog(s.state).filter((c) => c.roleId === FABLED || c.roleId === LORIC)).toHaveLength(2);
    s.start().nextNight();
    expect(s.res.results.filter((r) => r.roleId === FABLED)).toEqual([]);
    s.dawn();
    expect((s.state.abilities.get(s.ability(FABLED))?.state as { ran: number }).ran).toBe(2);
    const error = s.g.rejected(pid('st'), { type: 'set_storyteller_characters', roleIds: [FABLED] });
    expect(error).toBe('Loric are fixed at setup.');
    s.g.st({ type: 'set_storyteller_characters', roleIds: [LORIC] });
    expect(s.state.storytellerCharacters).toEqual([LORIC]);
  });

  it('the Storyteller holds only Fabled and Loric, each once; Loric change only before the game', () => {
    const s = scene({ a: 't4', ...five }, scriptOf(FABLED, LORIC));
    const held = () =>
      [...s.state.abilities.values()]
        .filter((x) => x.origin.kind === 'storyteller' && x.activeUntil !== 'removed')
        .map((x) => x.roleId)
        .sort();
    expect(s.g.rejected(pid('st'), { type: 'set_storyteller_characters', roleIds: [FABLED, 't4' as never] })).toBe(
      'Only Fabled and Loric are held by the Storyteller.',
    );
    s.g.st({ type: 'set_storyteller_characters', roleIds: [LORIC] });
    s.g.st({ type: 'set_storyteller_characters', roleIds: [FABLED, LORIC] });
    expect(held()).toEqual([FABLED, LORIC].sort());
    s.g.st({ type: 'set_storyteller_characters', roleIds: [FABLED] });
    expect(held()).toEqual([FABLED]);
    s.g.st({ type: 'set_storyteller_characters', roleIds: [LORIC_TOO, LORIC, FABLED] });
    s.start().nextNight().dawn();
    const fabled = () =>
      [...s.state.abilities.values()].find((x) => x.roleId === FABLED && x.activeUntil !== 'removed')?.state;
    const ran = fabled();
    expect(ran).toEqual({ ran: 2 });
    // The same Loric, named in another order, is no change; and what is kept keeps its state.
    s.g.st({ type: 'set_storyteller_characters', roleIds: [FABLED, LORIC, LORIC_TOO] });
    expect(held()).toEqual([FABLED, LORIC, LORIC_TOO].sort());
    expect(fabled()).toEqual(ran);
  });

  it('Travellers', () => {
    const s = scene({ a: 't4', ...five }, { extra: [TRAVELLER[0] as string] })
      .start()
      .dawn();
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'Vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: TRAVELLER[0] as RoleId, alignment: 'evil' });
    expect(s.alignment('vi')).toBe('evil');
    expect(s.inbox('vi').join(' ')).toContain('The Demon is: c.');
    expect(s.g.view(pid('a')).players.find((p) => p.id === pid('vi'))?.publicRole).toBe(TRAVELLER[0]);
    s.execute('a').g.st({ type: 'mark_alive', playerId: pid('b'), alive: false });
    s.g.st({ type: 'mark_alive', playerId: pid('d'), alive: false });
    s.g.st({ type: 'mark_alive', playerId: pid('e'), alive: false });
    // The Demon and a Traveller left: two residents would be three; the Traveller doesn't count. Two left is checked
    // from dusk on: by day, the last good player can still execute the Demon.
    expect(s.state.gameEnd.map((q) => q.key)).not.toContain('two_left');
    s.dusk();
    expect(s.state.gameEnd.map((q) => q.key)).toContain('two_left');
    s.dawn();
    s.g.st({ type: 'exile_traveller', playerId: pid('vi') });
    expect(s.g.view(pid('a')).players.find((p) => p.id === pid('vi'))?.exiled).toBe(true);
    expect(s.alive('vi')).toBe(false);
  });

  it('full registration', () => {
    const s = scene({ a: ASKER, b: EVIL_FACE, c: 'd1', d: 't2', e: 't3' }).start();
    expect(s.truth('a')).toEqual(['x-mutant minion evil dead']);
  });

  it('setup rules as data: counts, Demon count, seating, bluffs, bag token', () => {
    const s = scene({ a: ALWAYS_ADD, b: 't1', c: 'm1', d: 't3', e: 't4' });
    expect(s.g.grimoire().setup.counts.target).toEqual([1, 3, 1, 0]);
    expect(
      s.g
        .grimoire()
        .setup.warnings.concat(
          s.g
            .grimoire()
            .setup.checklist.filter((c) => !c.done)
            .map((c) => c.label),
        )
        .join(' '),
    ).toMatch(/neighbour|next to/i);
    expect(s.g.grimoire().setup.bluffCandidates).not.toContain(ALWAYS_ADD);
    const b = scene({ a: BAG, ...five }, { believed: { a: 'imp' } }).start();
    expect(b.character('a')).toBe(BAG);
    expect(b.g.view(pid('a')).me.role?.name).toBe('Imp');
  });

  it('evil information: the policy and modifyEvilInfo', () => {
    const cast = { a: 'd1', b: 'm1', c: 'm2', d: HIDER, e: 't1', f: 't2', g: 't3' };
    const house = scene(cast).start();
    expect(house.inbox('b').join(' ')).toContain('c');
    expect(house.inbox('b').join(' ')).not.toContain('The Demon is');
    expect(house.inbox('d')).toEqual([]);
    expect(house.inbox('a')).toContain('A secret word.');
    const official = scene(cast, { evilInfoPolicy: 'official' }).start();
    expect(official.inbox('b').join(' ')).toContain('a');
    expect(official.g.view(pid('b')).me.messages.length).toBeGreaterThanOrEqual(
      house.g.view(pid('b')).me.messages.length,
    );
  });

  it('evil information: Travellers do not count towards the official 7', () => {
    const six = { a: 'd1', b: 'm1', c: 'm2', d: 't1', e: 't2', f: 't3' };
    const withTraveller = scene({ ...six, g: TRAVELLER[0] as string }, { evilInfoPolicy: 'official' }).start();
    expect(withTraveller.state.seats).toHaveLength(7);
    expect(withTraveller.inbox('b').join(' ')).not.toContain('The Demon is');
    const seven = scene({ ...six, g: 't4' }, { evilInfoPolicy: 'official' }).start();
    expect(seven.inbox('b').join(' ')).toContain('The Demon is');
  });

  it('evil information: an evil Traveller learns the Demon under either policy, a good one does not', () => {
    for (const policy of ['house', 'official'] as const) {
      const s = scene(
        { a: 'd1', b: 'm1', c: 't1', d: 't2', e: 't3', g: TRAVELLER[0] as string },
        { evilInfoPolicy: policy },
      );
      s.g.st({ type: 'set_alignment', playerId: pid('g'), alignment: 'evil' });
      s.start();
      expect(s.inbox('g'), policy).toContain('The Demon is: a.');
      const good = scene(
        { a: 'd1', b: 'm1', c: 't1', d: 't2', e: 't3', g: TRAVELLER[0] as string },
        { evilInfoPolicy: policy },
      );
      expect(good.start().inbox('g').join(' '), policy).not.toContain('The Demon is');
    }
    // A game started with no Demon: the Minion and the Traveller are told there is none.
    const none = scene(
      { b: 'm1', c: 't1', d: 't2', e: 't3', f: 't4', h: 't5', i: 'o1', g: TRAVELLER[0] as string },
      { evilInfoPolicy: 'official' },
    );
    none.g.st({ type: 'set_alignment', playerId: pid('g'), alignment: 'evil' });
    none.start();
    expect(none.inbox('b')).toContain('There is no Demon in play.');
    expect(none.inbox('g')).toContain('There is no Demon in play.');
  });

  it('evil information: Teensyville hides the evil team from each other at 6 or fewer', () => {
    const six = { a: 'd1', b: 'm1', c: 'm2', d: 't1', e: 't2', f: 't3' };
    const small = scene(six, { evilInfoPolicy: 'teensyville' }).start();
    expect(small.inbox('a').join(' ')).not.toContain('Your Minions');
    expect(small.inbox('a').join(' ')).toContain('you do not learn who your Minions are');
    expect(small.inbox('b').join(' ')).not.toContain('The other Minions are');
    expect(small.inbox('b').join(' ')).not.toContain('The Demon is');
    expect(small.inbox('b').join(' ')).toContain('you do not learn');

    // A Traveller does not make it a 7-player game, and an evil one still learns the Demon.
    const withTraveller = scene({ ...six, g: TRAVELLER[0] as string }, { evilInfoPolicy: 'teensyville' }).start();
    expect(withTraveller.inbox('a').join(' ')).not.toContain('Your Minions');

    const seven = scene({ ...six, g: 't4' }, { evilInfoPolicy: 'teensyville' }).start();
    expect(seven.inbox('a').join(' ')).toContain('Your Minions: b, c');
    expect(seven.inbox('b').join(' ')).toContain('The other Minions are: c.');
    expect(seven.inbox('b').join(' ')).toContain('The Demon is: a.');
  });

  it('evil information: Teensyville drops what abilities add for the Demon', () => {
    const cast = { ann: 'imp', bo: 'marionette', cy: 't1', di: 'm1', ed: 't2', fi: 't3' };
    const s = scene(cast, { believed: { bo: 'empath' }, evilInfoPolicy: 'teensyville' }).start();
    expect(s.inbox('ann').join(' ')).not.toContain('The Marionette is');
    expect(s.inbox('ann').join(' ')).not.toContain('di');
  });

  it('follow-up questions extend the deadline when they first appear, once a night', () => {
    const ask = () => {
      const s = scene({ a: QUIZ, b: 't1', c: 'd1', d: 't2', e: 't3' }).start();
      s.g.st({ type: 'set_settings', followUpExtensionSeconds: 60 });
      return s;
    };
    const s = ask();
    const opened = s.night.deadline as number;
    s.g.now = opened + 5_000;
    s.review();
    expect(s.res.questions).toHaveLength(1);
    expect(s.night.deadline).toBe(s.g.now + 60_000);

    const extended = s.night.deadline as number;
    s.g.st({ type: 'reopen_collecting' });
    s.review();
    expect(s.night.deadline).toBe(extended);

    const before = ask();
    const left = before.night.deadline as number;
    before.review();
    expect(before.night.deadline).toBe(left + 60_000);

    // Not while choices are still being collected.
    const early = ask();
    const left0 = early.night.deadline;
    early.g.st({ type: 'submit_for', playerId: pid('b'), actions: {} });
    expect(early.res.questions).toHaveLength(1);
    expect(early.night.deadline).toBe(left0);

    const none = scene({ a: 't1', b: 't2', c: 'd1', d: 't3', e: 't4' }).start();
    const same = none.night.deadline;
    none.review();
    expect(none.night.deadline).toBe(same);
  });

  it('follow-up questions that only a decision brings still extend the deadline', () => {
    const s = scene({ a: SHY_QUIZ, b: 't1', c: 'd1', d: 't2', e: 't3' }).start();
    s.g.st({ type: 'set_settings', followUpExtensionSeconds: 60 });
    const opened = s.night.deadline as number;
    s.review();
    expect(s.res.questions).toHaveLength(0);
    expect(s.night.deadline).toBe(opened);
    s.decide('x_shy', 'yes');
    expect(s.res.questions).toHaveLength(1);
    expect(s.night.deadline).toBe(opened + 60_000);
  });

  it('day events with hooks', () => {
    seen.length = 0;
    const s = scene({ a: WATCHER, ...five }, { extra: [TRAVELLER[0] as string] })
      .start()
      .dawn();
    s.nominate('b', 'c');
    s.g.st({ type: 'record_vote', nominee: pid('c'), count: 2, voters: null });
    s.g.st({ type: 'record_statement', playerId: pid('b'), text: 'Hello' });
    s.execute('d');
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'Vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'add_traveller', playerId: pid('vi'), roleId: TRAVELLER[0] as RoleId, alignment: 'good' });
    s.g.st({ type: 'exile_traveller', playerId: pid('vi') });
    // The execution's triggers wait for dusk.
    expect(seen).toEqual(['nomination', 'vote', 'statement', 'exile']);
    s.dusk();
    expect(seen).toEqual(['nomination', 'vote', 'statement', 'exile', 'execution']);
  });

  it('game end: suggested, and the Storyteller confirms', () => {
    const s = scene({ a: WATCHER, ...five })
      .start()
      .dawn();
    s.kill('b');
    expect(s.state.gameEnd).toEqual([]);
    s.kill('d');
    const q = s.state.gameEnd.find((x) => x.key === 'watcher');
    expect(q?.winner).toBe('evil');
    expect(s.state.phase.kind).toBe('day');
    s.g.st({ type: 'confirm_game_end', key: q?.key as string });
    expect(s.state.phase.kind).toBe('ended');
  });

  it('information transform', () => {
    const s = scene({ a: SEER, b: 'empath', c: LIAR, d: 't2', e: 't3' }).start().review();
    const row = s.row('a');
    expect(row.truth).toEqual(['I really can']);
    expect(row.transformed).toEqual(['Twisted', 'I really can']);
    expect(row.final).toEqual(['Twisted', 'I really can']);
    // Information it leaves alone is as it was.
    expect(s.row('b').transformed).toBeNull();
    expect(s.row('b').final).toEqual(s.row('b').truth);
    // The Storyteller's own answer stands.
    s.g.st({ type: 'override_result', resultKey: row.key, lines: ['Mine'] });
    expect(s.row('a').final).toEqual(['Mine']);
  });

  it('two transforms build on each other', () => {
    const s = scene({ a: SEER, b: 't1', c: LIAR, d: LIAR2, e: 't3' }).start();
    expect(s.row('a').final).toEqual(['Twisted', 'Twisted', 'I really can']);
  });

  it('visibility grants', () => {
    const s = scene({ a: SPY, ...five }).start();
    expect(s.g.view(pid('a')).me.grants[0]?.lines[1]).toBe('b: Town 1');
    expect(s.g.view(pid('b')).me.grants).toEqual([]);
  });

  it('madness', () => {
    const s = scene({ a: 't4', ...five })
      .start()
      .dawn();
    s.g.st({ type: 'add_condition', target: pid('a'), condition: 'mad' });
    expect(s.impaired('a')).toBe(false);
    // A status is held once: adding it again is refused.
    expect(s.g.rejected(ST, { type: 'add_condition', target: pid('a'), condition: 'mad' })).toMatch(/already mad/);
    expect(s.state.conditions.filter((c) => c.target === pid('a') && c.type === 'mad')).toHaveLength(1);
    s.g.st({ type: 'record_broke_madness', playerId: pid('a'), ruling: 'Executed for it' });
    expect(s.state.events.at(-1)).toMatchObject({ kind: 'broke_madness', ruling: 'Executed for it' });
    expect(s.g.grimoire().story.some((e) => JSON.stringify(e).includes('broke madness'))).toBe(true);
  });

  it('prompts: a day hook asks the Storyteller, and the answer comes back to the ability', () => {
    const s = scene({ a: PROMPTER, ...five })
      .start()
      .dawn();
    s.nominate('b', 'c');
    s.nominate('d', 'e');
    expect(s.g.grimoire().prompts.map((q) => q.title)).toEqual(['Smite c?', 'Smite e?']);
    expect(s.g.grimoire().prompts[0]).toMatchObject({
      description: 'The Prompter asks.',
      options: [{ id: 'yes' }, { id: 'no' }],
    });
    // Nobody but the Storyteller sees a prompt.
    expect(JSON.stringify(s.g.view(pid('a')))).not.toContain('Smite');
    const [first, second] = s.state.prompts;
    expect(s.g.rejected(ST, { type: 'resolve_prompt', id: first!.id, option: 'maybe' })).toBe(
      'That option is not available.',
    );
    s.g.st({ type: 'resolve_prompt', id: second!.id, option: 'yes' });
    expect([s.alive('c'), s.alive('e')]).toEqual([true, false]);
    s.g.st({ type: 'resolve_prompt', id: first!.id, option: 'no' });
    expect(s.alive('c')).toBe(true);
    expect(s.state.prompts).toEqual([]);
    expect(s.g.rejected(ST, { type: 'resolve_prompt', id: first!.id, option: 'no' })).toBe('Already handled.');
    // What the answer does by day counts at once: the Demon smitten, the game is over.
    s.nominate('b', 'c');
    s.g.st({ type: 'resolve_prompt', id: s.state.prompts[0]!.id, option: 'yes' });
    expect(s.state.gameEnd.map((g) => g.key)).toContain('no_demon');
  });

  it('the night waits for every answer dusk reads, naming each, unless forced', () => {
    const s = scene({ a: WAITER, ...five })
      .start()
      .dawn();
    expect(s.g.rejected(ST, { type: 'start_night', force: false })).toBe(
      'Answer this on the Day tab first, or force: Who was served?; Waiter.',
    );
    s.g.st({ type: 'start_night', force: true });
    expect(s.state.phase.kind).toBe('night');
  });

  it('an ability knows whether its holder chose, declined or did nothing, and why it is not working', () => {
    const s = scene({ a: SELF_AWARE, b: 'poisoner', c: 'd1', d: 't2', e: 't3' }).start();
    const input = () => s.res.actors.find((x) => x.roleId === SELF_AWARE)?.input;
    expect(s.truth('a')).toEqual(['did not choose 0']);
    expect(input()).toBe('(no input)');
    s.submit({ a: ['d'] });
    expect(s.truth('a')).toEqual(['chose 1']);
    expect(input()).toBe('d');
    s.submit({ a: [] });
    expect(s.truth('a')).toEqual(['chose 0']);
    expect(input()).toBe('declined / no one');
    s.dawn()
      .dusk()
      .submit({ b: ['a'], a: ['d'] });
    expect(s.truth('a')[0]).toBe('chose 1');
    expect(s.truth('a').slice(1).join(' ')).toMatch(/Poisoner/);
  });

  it('information that names characters, or none', () => {
    const s = scene({ a: CASTER, b: 't1', c: 'd1', d: 'm1', e: 't3' }).start();
    expect(s.truth('a')).toEqual(['Demon 1, Minion 1']);
    s.g.st({ type: 'set_alignment', playerId: pid('c'), alignment: 'good' });
    s.g.st({ type: 'set_alignment', playerId: pid('d'), alignment: 'good' });
    expect(s.truth('a')).toEqual(['None']);
  });

  it('kill interception by priority, and redirect', () => {
    order.length = 0;
    const s = scene({ a: KILLER, b: GUARD_PASS, c: GUARD_STOP, d: 't1', e: 't2' }).start().nextNight();
    s.submit({ a: ['c'] }).dawn();
    expect(s.alive('c')).toBe(true);
    expect(order[0]).toBe('x-guard-stop');
    expect(order).not.toContain('x-guard-pass');
  });

  it('a redirect re-enters the pipeline at the new target', () => {
    const s = scene({ a: KILLER, b: GUARD_MOVE, c: 't1', d: 't2', e: 't3' }).start().nextNight();
    s.submit({ a: ['b'] }).dawn();
    expect(s.alive('b')).toBe(true);
    expect(s.alive('c')).toBe(false);
  });

  it('death and execution triggers', () => {
    deaths.length = 0;
    const s = scene({ a: KILLER, b: MOURNER, c: 't1', d: 't2', e: 't3' }).start().nextNight();
    s.submit({ a: ['c'] })
      .dawn()
      .execute('d')
      .dusk();
    expect(deaths).toContain('c:demon_attack');
    expect(deaths).toContain('d:execution');
    expect(new Set(deaths).size).toBe(2);
  });

  it('derived conditions', () => {
    const s = scene({ a: AURA, b: 't1', c: 't2', d: 't3', e: 't4' }).start().dawn();
    expect(s.impaired('b')).toBe(true);
    s.kill('b');
    expect(s.impaired('c')).toBe(true);
    s.kill('a');
    expect(s.impaired('c')).toBe(false);
  });

  it('staged impairment gives one answer for a mutual dependency', () => {
    const s = scene({ a: LOCK_A, b: LOCK_B, c: 'd1', d: 't2', e: 't3' }).start();
    // Stage 3 is judged against stage 1, so neither silences the other and both are poisoned, whatever the seats.
    expect([s.impaired('a'), s.impaired('b')]).toEqual([true, true]);
    const swapped = scene({ a: LOCK_B, b: LOCK_A, c: 'd1', d: 't2', e: 't3' }).start();
    expect([swapped.impaired('a'), swapped.impaired('b')]).toEqual([true, true]);
  });

  it('questions to other players', () => {
    const s = scene({ a: QUIZ, ...five })
      .start()
      .review();
    expect(s.res.questions.map((q) => q.playerId)).toEqual([pid('b')]);
    expect(s.truth('a')).toEqual(['No answer yet']);
    expect(s.g.rejected(pid('st'), { type: 'publish_dawn', force: false })).toMatch(/question|answer|waiting/i);
    // The player asked sees the question in its own words.
    expect(s.g.view(pid('b')).me.questions).toMatchObject([{ title: 'Quizzer', prompt: 'Yes or no?' }]);
    s.answer('b', ['y']);
    expect(s.truth('a')).toEqual(['They said y']);
    expect(s.res.questions[0]).toMatchObject({ answered: true, answer: { values: ['y'] } });
    // Another player's answer is not the holder's choice.
    expect(s.res.actors.find((x) => x.roleId === QUIZ)?.input).toBe('(no input)');
    s.g.st({ type: 'publish_dawn', force: false });
    expect(s.state.phase.kind).toBe('day');
    const declined = scene({ a: QUIZ, ...five })
      .start()
      .answer('b', []);
    expect(declined.truth('a')).toEqual(['They declined']);
  });

  it('several questions from one ability, to one player or more, each answered on its own', () => {
    const s = scene({ a: MANY_QUIZ, ...five })
      .start()
      .review();
    expect(s.res.questions.map((q) => [q.playerId, q.spec.title])).toEqual([
      [pid('b'), 'First'],
      [pid('b'), 'Second'],
      [pid('e'), 'Before'],
    ]);
    const key = (title: string) => s.res.questions.find((q) => q.spec.title === title)?.key as string;
    s.g.as(pid('b'), { type: 'answer_question', key: key('Second'), choice: { values: ['n'] } });
    s.g.as(pid('e'), { type: 'answer_question', key: key('Before'), choice: { values: ['y'] } });
    expect(s.truth('a')).toEqual(['- n y']);
  });

  it('a question from a hidden ability names the ability to the player asked, not the name it hides under', () => {
    const s = scene({ a: QUIZ_GIVER, ...five }, { extra: [QUIZ] })
      .start()
      .review();
    const [q] = s.res.questions;
    expect(q).toMatchObject({ playerId: pid('b'), roleId: QUIZ });
    expect(q?.spec.roleId).toBe(QUIZ);
    expect(s.g.view(pid('b')).me.questions[0]?.roleId).toBe(QUIZ);
  });

  it('a picker with no legal choice can be declined, and one of rows is offered only when it has more than one', () => {
    const s = scene({ a: PAIRS, b: SAME_PAIRS, c: THREE_ROWS, d: ONE_ROW, e: 'd1' }).start();
    const [pairs] = s.specs('a');
    expect(pairs).toMatchObject({ allowDecline: true, declineLabel: 'No legal choice' });
    const [same] = s.specs('b');
    expect(same?.allowDecline).toBe(false);
    expect(same).not.toHaveProperty('declineLabel');
    expect(s.specs('c')[0]?.maxRows).toBe(3);
    expect(s.specs('d')[0]).not.toHaveProperty('maxRows');
  });

  it('malfunction log', () => {
    const s = scene({ a: BROKEN, b: 'mathematician', c: 'd1', d: 't2', e: 't3' }).start().review();
    expect(s.res.malfunctions.map((m) => `${m.playerId}:${m.detail}`)).toEqual([`${pid('a')}:Broke`]);
    expect(s.truth('b')).toEqual(["1 player's ability worked abnormally."]);
    s.g.st({ type: 'adjust_malfunctions', add: [pid('d'), pid('e')], remove: [] });
    expect(s.truth('b')).toEqual(["3 players' abilities worked abnormally."]);
  });

  it('night order is by position, whatever the seats', () => {
    const names: string[] = [];
    const log = (id: string, position: number) =>
      fake({
        id: roleId(id),
        name: id,
        type: 'townsfolk',
        abilityText: 'Logs its turn.',
        night: { first: position },
        ability: { resolve: () => void names.push(id) },
      });
    const late = log('x-late', 5000);
    const early = log('x-early-slot', 4000);
    const between = log('x-between', 4500);
    resolveFor(scene({ a: late, b: between, c: 'd1', d: early, e: 't1' }).start());
    expect(names.slice(0, 3)).toEqual(['x-early-slot', 'x-between', 'x-late']);
  });

  it('being chosen by an ability', () => {
    const s = scene({ a: CHOOSER, b: CHOSEN, c: 'd1', d: 't1', e: 't2' })
      .start()
      .submit({ a: ['b'] })
      .dawn();
    expect(s.inbox('b')).toContain('a chose you');
  });
});

describe('decisions', () => {
  it('a changed earlier decision leaves later ones attached, and drops the one no longer asked', () => {
    const s = scene({ a: EARLY, ...five })
      .start()
      .review();
    s.decide('later', 'y').decide('only_x', 'y').decide('first', 'y');
    const by = (k: string) => s.g.grimoire().review?.decisions.find((d) => d.key.kind === k);
    expect(by('later')?.chosen).toBe('y');
    expect(by('only_x')).toBeUndefined();
    expect(s.truth('a')).toEqual(['y y']);
    // Asked again, it comes back with the answer saved for it.
    s.decide('first', 'x');
    expect(by('only_x')?.chosen).toBe('y');
  });

  it("a decision is the asking ability's own, and one asked about another subject or detail is another", () => {
    const s = scene({ a: SPLIT_A, b: SPLIT_B, c: 'd1', d: 't2', e: 't3' }).start().review();
    const key = (ability: string, subject: string | null, detail: string | null) => {
      const d = s.res.decisions.find(
        (x) => x.key.ability === s.ability(ability) && x.key.subject === subject && x.key.detail === detail,
      );
      if (!d) throw new Error(`No decision for ${ability} ${subject} ${detail}`);
      return d.key;
    };
    s.g.st({ type: 'decide', key: key(SPLIT_A, null, null), option: 'y' });
    expect(s.truth('a')).toEqual(['y x x']);
    expect(s.truth('b')).toEqual(['x']);
    s.g.st({ type: 'decide', key: key(SPLIT_A, null, 'r'), option: 'y' });
    s.g.st({ type: 'decide', key: key(SPLIT_B, null, null), option: 'y' });
    expect(s.truth('a')).toEqual(['y x y']);
    expect(s.truth('b')).toEqual(['y']);
    s.g.st({ type: 'decide', key: key(SPLIT_A, 'p', null), option: 'y' });
    expect(s.truth('a')).toEqual(['y y y']);
  });

  it('night resolution is deterministic', () => {
    const run = () => {
      const s = scene({ a: 'empath', b: 'mayor', c: 'imp', d: 'poisoner', e: 'sailor' }).start().nextNight();
      s.submit({ c: ['b'], d: ['a'], e: ['a'] }).review();
      const { after: _after, ...res } = s.res;
      return JSON.stringify(res);
    };
    expect(run()).toBe(run());
  });

  it('the night does not touch the stored game until dawn', () => {
    const s = scene({ a: 'empath', b: 't1', c: 'imp', d: 't2', e: 't3' })
      .start()
      .nextNight()
      .submit({ c: ['a'] })
      .review();
    expect(s.res.deaths).toEqual([pid('a')]);
    expect(s.alive('a')).toBe(true);
  });
});

function resolveFor(s: ReturnType<typeof scene>) {
  return s.res;
}
