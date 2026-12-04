import { roleId, type PlayerId, type RoleId } from '@ct/protocol';
import { defineRole, type Instance, type SetupField } from '../abilities/define';
import { allRoles, roleDef } from '../abilities/registry';
import type { Reader } from '../derive/reader';
import type { AbilityCtx, HookCtx } from '../night/context';

const LIL_MONSTA = roleId('lil_monsta');

interface State {
  /**
   * The two abilities the character leaves behind at the first dawn. The token makes whoever babysits it the Demon.
   * The keeper stays with the player who was Lil' Monsta, a Minion now, who chooses each night who babysits.
   */
  part: 'token' | 'keeper';
  /** A Scarlet Woman who took the token over keeps it for the rest of the game (the jinx). */
  heir?: PlayerId | null;
}

/**
 * The Minions the player may become: not in play, and not one who thinks they are someone else (the Marionette), as
 * this player is told what they are.
 */
const minions = (r: Reader): RoleId[] =>
  r.scriptOfType('minion').filter((x) => !r.inPlay.includes(x) && !r.role(x).believes);

/** The Minion this Lil' Monsta's player becomes, as chosen at setup. */
function chosenMinion(r: Reader): RoleId | null {
  const a = r.instances.find((x) => x.roleId === LIL_MONSTA && x.origin.kind === 'character');
  return ((a?.state as { setup?: Record<string, string | null> } | undefined)?.setup?.minion as RoleId) ?? null;
}

/**
 * The chosen Minion's own setup choices (the Godfather's Outsiders, the Mezepheles' word), held here until the player
 * becomes it, as "<role>:<field>". Each shows only while its Minion is the one chosen.
 */
function minionFields(): SetupField[] {
  return allRoles()
    .filter((d) => d.type === 'minion' && !d.believes)
    .flatMap((d) =>
      (d.setupFields ?? []).map(({ rowLabel: _r, drawnWhenGained: _d, ...f }) => ({
        ...f,
        field: `${d.id}:${f.field}`,
        when: (r: Reader) => chosenMinion(r) === d.id && (f.when?.(r) ?? true),
      })),
    );
}

/** The chosen Minion's setup choices that apply, as the Minion's own field names. */
function heldFor(ctx: HookCtx<unknown>, minion: RoleId): Record<string, string | null> {
  const fields = roleDef(minion).setupFields ?? [];
  return Object.fromEntries(
    fields.filter((f) => f.when?.(ctx) ?? true).map((f) => [f.field, ctx.field(`${minion}:${f.field}`)]),
  );
}

const partOf = (a: Instance): State['part'] | 'character' =>
  a.origin.kind === 'character' ? 'character' : ((a.state as State | undefined)?.part ?? 'token');

const isToken = (a: Instance) => partOf(a) === 'token';

function findPart(ctx: AbilityCtx<State>, part: State['part']): Instance | undefined {
  return ctx.instances.find((a) => a.roleId === LIL_MONSTA && partOf(a) === part);
}

const holderOf = (a: Instance | undefined): PlayerId | null => (a?.holder.kind === 'player' ? a.holder.id : null);

/** A Scarlet Woman took the token over (the only way it is inherited): by the jinx, nobody can move it again. */
function lockedToHeir(token: Instance | undefined): boolean {
  const heir = (token?.state as State | undefined)?.heir;
  return !!heir && heir === holderOf(token);
}

/**
 * Lil' Monsta died with its babysitter, and nothing took the token over: the game went on anyway (the Mastermind's extra
 * day). Nobody babysits a dead Demon and it kills nobody, so neither part wakes again.
 */
function dead(ctx: AbilityCtx<State>): boolean {
  const sitter = holderOf(findPart(ctx, 'token'));
  return !sitter || !ctx.isAlive(sitter);
}

/** The keeper chooses the babysitter every night, dead or alive, unless the token is locked to a Scarlet Woman. */
function keeperWakes(ctx: AbilityCtx<State>): boolean {
  return ctx.n >= 1 && !!holderOf(findPart(ctx, 'keeper')) && !lockedToHeir(findPart(ctx, 'token')) && !dead(ctx);
}

/**
 * The babysitter is told, as they are handed the token: in the same words whether good or evil, so it says nothing of
 * which they are. The other Minions learn who it is, as they choose together, except the keeper, who chose, and one
 * who thinks they are good (the Marionette), as hearing it would tell them they are not. Players turned evil who are
 * not Minions (the Goon, the Mezepheles' word) choose nothing, so are told nothing.
 */
function tellWhoBabysits(ctx: AbilityCtx<State>, sitter: PlayerId) {
  for (const p of ctx.seated) {
    if (p === ctx.holder) continue;
    if (p === sitter) {
      ctx.notify(p, "Lil' Monsta", [
        "You are babysitting Lil' Monsta. Whoever babysits it is the Demon.",
        'Babysitting does not change your alignment.',
      ]);
      continue;
    }
    if (ctx.typeOf(p) !== 'minion' || ctx.alignmentOf(p) !== 'evil' || ctx.player(p).self.alignment !== 'evil')
      continue;
    ctx.notify(p, "Lil' Monsta", [`${ctx.name(sitter)} is babysitting Lil' Monsta.`]);
  }
}

/** The night's death, which the Storyteller chooses. The babysitter is the Demon, so it is their kill. */
function strike(ctx: AbilityCtx<State>) {
  const sitter = ctx.holder;
  if (!ctx.isAlive(sitter)) {
    ctx.outcome(`${ctx.name(sitter)} is dead: nobody dies`);
    return;
  }
  const pool = ctx.alive.filter((x) => x !== sitter);
  const victim = ctx.decide<string>({
    key: { kind: 'lil_monsta' },
    title: "Lil' Monsta: who dies?",
    description: `${ctx.name(sitter)} is babysitting and can't be chosen. The suggestion is random, nobody included.`,
    options: [{ id: 'none', label: 'Nobody' }, ...pool.map((x) => ({ id: x, label: ctx.name(x) }))],
    default: ctx.rng('victim').pick(['none', ...pool]),
  });
  const target = pool.find((x) => x === victim);
  if (!target) {
    ctx.outcome('nobody dies');
    return;
  }
  ctx.attemptKill(target, 'demon_attack');
}

export const lilMonsta = defineRole<State>({
  id: LIL_MONSTA,
  name: "Lil' Monsta",
  type: 'demon',
  autoplay: true,
  abilityText:
    'Each night, Minions choose who babysits Lil\' Monsta\'s token & "is the Demon". A player dies each night*. [+1 Minion]',
  night: { other: 180, note: 'The keeper chooses the babysitter; you choose who dies' },
  // Not a player, so it can't be drunk or poisoned, whoever babysits.
  flags: { holderIsDemon: isToken, neverImpaired: true, noBluffs: true },
  initialState: () => ({ part: 'token', heir: null }),
  setupRules: {
    // Autoplay draws the Minion with the characters, so its count rules (the Godfather's, the Baron's) fit the deal.
    choice: {
      field: 'minion',
      get options() {
        return allRoles()
          .filter((d) => d.type === 'minion' && !d.believes)
          .map((d) => d.id);
      },
    },
    // The player is that Minion from the first dawn, so its count rules apply at setup.
    brings: (q) => q.field(LIL_MONSTA, 'minion') as RoleId | null,
  },
  setupFields: () => [
    {
      field: 'minion',
      title: "The Minion the Lil' Monsta player becomes",
      kind: 'role',
      rowLabel: 'plays as',
      options: (r) => minions(r).map((id) => ({ id, label: r.roleName(id) })),
    },
    ...minionFields(),
  ],
  ability: {
    checklist(ctx) {
      const m = ctx.field('minion') as RoleId | null;
      const ok = !!m && minions(ctx).includes(m);
      const held = ok ? Object.entries(heldFor(ctx, m)) : [];
      return [
        {
          id: 'lil_monsta',
          label: "Choose the Minion role the Lil' Monsta player becomes",
          done: ok,
          blocking: true,
        },
        ...held.map(([field, value]) => ({
          id: `lil_monsta:${field}`,
          label: roleDef(m as RoleId).setupFields?.find((f) => f.field === field)?.title ?? field,
          done: value !== null,
          blocking: true,
        })),
      ];
    },
    // At the end of night 0 the player becomes the chosen Minion, babysits the token, and keeps choosing who does.
    onPublish(ctx) {
      if (ctx.n !== 1 || partOf(ctx.ability) !== 'character' || ctx.ability.activeUntil === 'removed') return;
      const me = ctx.holder;
      const minion = ctx.field('minion') as RoleId | null;
      if (minion) {
        ctx.notify(me, `Your role is now ${ctx.roleName(minion)}`, [
          ctx.role(minion).abilityText,
          "You hold Lil' Monsta's token. You are the Demon.",
          "Each night you choose who babysits Lil' Monsta's token, yourself included. Whoever babysits it is the Demon.",
        ]);
        ctx.changeCharacter(me, minion, {
          reason: "Lil' Monsta becomes a Minion",
          // A new character, the same alignment (ruling \"A new character keeps its alignment\").
          keepTies: true,
          // What a Minion starts knowing (the Godfather's Outsiders) comes the next night instead.
          startInfo: true,
        });
        // The Minion's own setup choices, made for it at setup, and what it is told as the game starts (the word).
        const made = ctx.instances.find(
          (a) => a.roleId === minion && a.origin.kind === 'character' && holderOf(a) === me,
        );
        if (made) {
          const setup = heldFor(ctx, minion);
          made.state = { ...(made.state as object), setup: { ...(made.state as { setup?: object }).setup, ...setup } };
          ctx.role(minion).ability.briefing?.(ctx.run.ctx(made));
        }
      }
      ctx.grant(me, LIL_MONSTA, { state: { part: 'token', heir: null } });
      ctx.grant(me, LIL_MONSTA, { state: { part: 'keeper', heir: null } });
    },
    // One of the two acts each night: the keeper, or the token by itself once a Scarlet Woman has it.
    wakes(ctx) {
      const part = partOf(ctx.ability);
      if (part === 'keeper') return keeperWakes(ctx);
      return part === 'token' && ctx.n >= 1 && !keeperWakes(ctx) && !dead(ctx);
    },
    // The keeper keeps choosing after they die.
    wakesDead: (ctx) => partOf(ctx.ability) === 'keeper' && keeperWakes(ctx),
    dayActions(ctx) {
      if (!isToken(ctx.ability)) return [];
      return [
        {
          action: 'move_token',
          title: "Lil' Monsta token holder",
          prompt: 'Who should hold the token?',
          preview: false,
          recorded: [ctx.holder],
          fields: [{ kind: 'player', label: 'Holder', options: ctx.seated }],
        },
      ];
    },
    applyDayAction(ctx, _action, values) {
      const to = values[0] as PlayerId;
      ctx.move(ctx.ability.id, to);
      return { summary: `${ctx.name(to)} holds Lil' Monsta's token.`, effective: true };
    },
    picker(ctx) {
      if (partOf(ctx.ability) !== 'keeper') return null;
      return {
        title: "Lil' Monsta",
        prompt: "Choose who babysits Lil' Monsta tonight.",
        fields: [{ kind: 'player', label: 'Babysitter', options: ctx.alive }],
      };
    },
    resolve(ctx) {
      const token = isToken(ctx.ability) ? ctx.ability : findPart(ctx, 'token');
      if (!token) return;
      if (partOf(ctx.ability) === 'keeper') {
        const [sitter] = (ctx.choice ?? []) as PlayerId[];
        const from = holderOf(token);
        // Choosing who babysits is the Minions' choice, not an ability, so nothing stops it.
        if (sitter && from) {
          if (sitter !== from) ctx.move(token.id, sitter);
          tellWhoBabysits(ctx, sitter);
          ctx.outcome(`${ctx.name(sitter)} babysits the token`);
        }
      }
      strike(ctx.run.ctx(token) as AbilityCtx<State>);
    },
  },
});
