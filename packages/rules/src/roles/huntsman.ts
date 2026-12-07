import { roleId, type PlayerId, type RoleId } from '@ct/protocol';
import { defineRole } from '../abilities/define';
import type { AbilityCtx } from '../night/context';
import { choosePlayers, confirmChoice } from './lib';

const DAMSEL = roleId('damsel');

/**
 * The Huntsman's choice tonight: `quarry`, if chosen, becomes a not-in-play Townsfolk. `gone`: a quarry whose ability
 * is gone, which the Huntsman does not find.
 */
export function hunt(ctx: AbilityCtx<unknown>, quarry: RoleId, gone?: (id: PlayerId) => boolean) {
  const [t] = ctx.choice as PlayerId[];
  if (!t) return;
  const name = ctx.roleName(quarry);
  ctx.markUsed();
  confirmChoice(ctx, t);
  if (ctx.impaired) {
    ctx.outcome('impaired: no effect, use spent');
    return;
  }
  if (ctx.character(t) !== quarry) {
    ctx.outcome(`${ctx.name(t)} is not the ${name}: nothing happens`);
    return;
  }
  if (gone?.(t)) {
    ctx.outcome(`the ${name} (${ctx.name(t)}) has lost its ability: nothing happens`);
    return;
  }
  const taken: (RoleId | undefined | null)[] = [...ctx.inPlay, ...ctx.believedInPlay];
  const cands = ctx.scriptOfType('townsfolk').filter((r) => !taken.includes(r));
  if (!cands.length) {
    ctx.outcome(`WARNING: no Townsfolk left out of play, the ${name} stays the ${name}`);
    return;
  }
  const next = ctx.decide({
    key: { kind: 'huntsman_new_role' },
    title: `Huntsman found the ${name} (${ctx.name(t)}): they become…`,
    description: 'A Townsfolk not in play. Their new ability works from the next night.',
    options: cands.map((r) => ({ id: r, label: ctx.roleName(r) })),
    default: ctx.rng('role').pick(cands),
  });
  ctx.changeCharacter(t, next, {
    reason: `Huntsman found the ${name}`,
    // A new character, the same alignment (ruling "A new character keeps its alignment").
    keepGranted: true,
    keepTies: true,
    startInfo: true,
    noActTonight: true,
  });
  ctx.notify(t, `Your role is now ${ctx.roleName(next)}`, [ctx.role(next).abilityText]);
  ctx.outcome(`the ${name} (${ctx.name(t)}) becomes the ${ctx.roleName(next)}`);
}

export const huntsman = defineRole({
  id: roleId('huntsman'),
  name: 'Huntsman',
  type: 'townsfolk',
  autoplay: true,
  abilityText:
    'Once per game, at night, choose a living player: the Damsel, if chosen, becomes a not-in-play Townsfolk. [+the Damsel]',
  night: { first: 110, other: 230 },
  flags: { oncePerGame: 'auto' },
  setupRules: { requires: [DAMSEL] },
  ability: {
    wakes: (ctx) => !ctx.ability.used,
    picker: (ctx) =>
      ctx.jinx('replacePicker') ??
      choosePlayers(
        'Huntsman',
        'Once per game: choose a player. The Damsel, if chosen, becomes a not-in-play Townsfolk.',
        1,
        ctx.alive,
        {
          decline: 'Not tonight',
        },
      ),
    resolve: (ctx) => hunt(ctx, DAMSEL),
  },
});
