import type { PlayerId, RoleId } from '@ct/protocol';
import { findRole, roleDef } from '../abilities/registry';
import { deliverEvilInfo } from '../night/evil-info';
import type { Phase, Settings } from '../model/state';
import { newNightPhase } from '../night/phase';
import { HookCtx } from '../night/context';
import { believedOptions, bluffCandidates, setupChecklist, suggestBluffs, suggestDistribution } from '../setup/rules';
import { defineCommand, LIVE_PHASES, type CmdCtx, need } from './define';
import { seatPlayers } from './lobby';

/** Anything with the game draft and what reads it: a command's context, whatever its phases. */
type Ctx = Pick<CmdCtx<Phase['kind']>, 's' | 'r' | 'run' | 'rng' | 'seed'>;

const setupish = ['lobby', 'setup'] as const;

function assign(ctx: Pick<CmdCtx<'setup'>, 's' | 'run'>, player: PlayerId, role: RoleId | null) {
  const live = ctx.s.phase.kind === 'night' || ctx.s.phase.kind === 'day';
  ctx.run().changeCharacter(player, role, {
    reason: live ? 'Storyteller reassignment' : 'setup',
    alignment: 'natural',
    keepGranted: false,
  });
  if (!live) {
    // Nothing has happened yet, so an unassigned character leaves no trace.
    for (const a of [...ctx.s.abilities.values()]) if (a.activeUntil === 'removed') ctx.s.abilities.delete(a.id);
  }
  if (live && ctx.s.settings.notifyOnRoleChange && role) {
    const def = roleDef(role);
    ctx.run().deliver(player, 'notice', 'Your role has changed', [`You are now the ${def.name}.`, def.abilityText]);
  }
}

export function setScript(ctx: Ctx, roles: readonly RoleId[]) {
  need(
    roles.every((r) => findRole(r)),
    'Unknown role.',
  );
  const list = [...new Set(roles)];
  // A character and the one it replaces (the White Hart and the Damsel) never share a script: the one listed last stays,
  // so checking one unchecks the other.
  const replaces = (a: RoleId, b: RoleId) => roleDef(a).setupRules?.standsIn === b;
  ctx.s.script = list.filter((r, i) => !list.slice(i + 1).some((x) => replaces(x, r) || replaces(r, x)));
}

export function setSeating(ctx: Ctx, order: readonly PlayerId[]) {
  const ids = order.filter((id) => ctx.s.players.has(id) && id !== ctx.s.storytellerId);
  need(new Set(ids).size === ids.length, 'Duplicate players in seating.');
  seatPlayers(ctx.s, ids);
}

export function shuffleSeating(ctx: Ctx) {
  const ids = [...ctx.s.players.keys()].filter((id) => id !== ctx.s.storytellerId);
  seatPlayers(ctx.s, ctx.rng.shuffle(ids));
}

export function publishSeating(ctx: Ctx) {
  ctx.s.seatingPublished = true;
  ctx.s.publishedSeating = ctx.r.seated;
}

export function setCounts(ctx: Ctx, counts: number[] | null) {
  if (counts) {
    const n = ctx.r.seated.length;
    need(counts.reduce((a, b) => a + b, 0) === n, `Counts must add up to the player count (${n}).`);
  }
  ctx.s.setup.rules.countsOverride = counts;
}

export function applySettings(ctx: Ctx, changes: { [K in keyof Settings]?: Settings[K] | undefined }) {
  for (const [k, v] of Object.entries(changes)) {
    if (v !== undefined) (ctx.s.settings as Record<string, unknown>)[k] = v;
  }
}

/** Night 0: everyone sees their role, and what they start knowing. */
export function beginFirstNight(ctx: Ctx) {
  ctx.s.phase = newNightPhase(0, ctx.seed, 'briefing', null);
  // A game forced back to setup starts over: its old Day 1 must not be taken for the new one.
  ctx.s.events = [];
  // Published as it now stands, whatever the phones were shown during setup.
  publishSeating(ctx);
  for (const p of [...ctx.s.players.values()]) p.hasSeenRole = false;
  const run = ctx.run({ moment: { kind: 'night', n: 0 } });
  deliverEvilInfo(run);
  for (const a of run.reader.instances) {
    const hook = roleDef(a.roleId).ability.briefing;
    if (hook) hook(run.ctx(a));
  }
}

export const setupCommands = [
  defineCommand({
    type: 'set_script',
    by: 'storyteller',
    phases: setupish,
    handle: (ctx, cmd) => setScript(ctx, cmd.roleIds),
  }),
  defineCommand({
    type: 'set_storyteller_characters',
    by: 'storyteller',
    phases: ['setup', 'night', 'day'],
    handle(ctx, cmd) {
      const isSt = (r: RoleId) => ['fabled', 'loric'].includes(findRole(r)?.type ?? '');
      need(cmd.roleIds.every(isSt), 'Only Fabled and Loric are held by the Storyteller.');
      const started = ctx.s.phase.kind !== 'setup';
      const loric = (list: RoleId[]) => list.filter((r) => roleDef(r).type === 'loric').sort();
      need(
        !started || loric(ctx.s.storytellerCharacters).join() === loric(cmd.roleIds).join(),
        'Loric are fixed at setup.',
      );
      const run = ctx.run();
      for (const a of ctx.r.instances) {
        if (a.origin.kind === 'storyteller' && !cmd.roleIds.includes(a.roleId)) run.revoke(a.id);
      }
      for (const r of cmd.roleIds) {
        if (ctx.r.instances.some((a) => a.origin.kind === 'storyteller' && a.roleId === r)) continue;
        run.grant({ kind: 'storyteller' }, r, { kind: 'storyteller' });
      }
      ctx.s.storytellerCharacters = [...cmd.roleIds];
    },
  }),
  defineCommand({
    type: 'set_seating',
    by: 'storyteller',
    phases: setupish,
    handle: (ctx, cmd) => setSeating(ctx, cmd.order),
  }),
  defineCommand({
    type: 'randomise_seating',
    by: 'storyteller',
    phases: setupish,
    handle: shuffleSeating,
  }),
  defineCommand({
    type: 'publish_seating',
    by: 'storyteller',
    phases: setupish,
    handle: publishSeating,
  }),
  defineCommand({
    type: 'assign_character',
    by: 'storyteller',
    phases: LIVE_PHASES,
    handle(ctx, cmd) {
      need(ctx.r.isSeated(cmd.playerId), 'Seat the player first.');
      if (cmd.roleId !== null) {
        need(ctx.r.onScript(cmd.roleId), 'That character is not on the script.');
        // During setup a character may sit with several players for a while: the checklist blocks the start instead.
        // During the game a dead holder doesn't count, so a starpass can be put right (the dead Imp is still an Imp).
        need(
          ctx.s.phase.kind === 'setup' ||
            ctx.r.mayDuplicate(cmd.roleId) ||
            !ctx.r.seated.some((id) => id !== cmd.playerId && ctx.r.isAlive(id) && ctx.r.character(id) === cmd.roleId),
          'That character is already assigned.',
        );
      }
      if (ctx.r.character(cmd.playerId) !== cmd.roleId) assign(ctx, cmd.playerId, cmd.roleId);
    },
  }),
  defineCommand({
    type: 'assign_many',
    by: 'storyteller',
    phases: ['setup'],
    handle(ctx, cmd) {
      const entries = Object.entries(cmd.assignments) as [PlayerId, RoleId][];
      const roles = entries.map(([, r]) => r);
      // Checked first: whether a character may be held twice is asked only of one on the script.
      need(
        entries.every(([p, r]) => ctx.r.isSeated(p) && ctx.r.onScript(r)),
        'Invalid assignment.',
      );
      const single = roles.filter((r) => !ctx.r.mayDuplicate(r));
      need(new Set(single).size === single.length, 'Duplicate characters.');
      const touched = new Set(entries.map(([p]) => p));
      for (const id of ctx.r.seated) {
        const c = ctx.r.character(id);
        if (!touched.has(id) && c && roles.includes(c)) assign(ctx, id, null);
      }
      for (const [p, r] of entries) if (ctx.r.character(p) !== r) assign(ctx, p, r);
    },
  }),
  defineCommand({
    type: 'suggest_distribution',
    by: 'storyteller',
    phases: ['setup'],
    handle(ctx) {
      const sug = suggestDistribution(ctx.base, ctx.rng);
      need(!('error' in sug), 'error' in sug ? (sug.error as string) : '');
      for (const [p, r] of Object.entries(sug) as [PlayerId, RoleId][]) {
        if (ctx.r.character(p) !== r) assign(ctx, p, null);
      }
      for (const [p, r] of Object.entries(sug) as [PlayerId, RoleId][]) {
        if (ctx.r.character(p) !== r) assign(ctx, p, r);
      }
    },
  }),
  defineCommand({
    type: 'set_alignment',
    by: 'storyteller',
    phases: LIVE_PHASES,
    handle(ctx, cmd) {
      const p = ctx.s.players.get(cmd.playerId);
      need(p?.character, 'Assign a character first.');
      // A Storyteller override during the game goes in the history. No guard may stop it, so not changeAlignment.
      if ((ctx.s.phase.kind === 'night' || ctx.s.phase.kind === 'day') && p.alignment !== cmd.alignment) {
        p.history.push({
          kind: 'alignment',
          at: ctx.moment,
          from: p.alignment,
          to: cmd.alignment,
          reason: 'Storyteller',
        });
      }
      p.alignment = cmd.alignment;
      p.self.alignment = cmd.alignment;
    },
  }),
  defineCommand({
    type: 'set_believed',
    by: 'storyteller',
    phases: LIVE_PHASES,
    handle(ctx, cmd) {
      const c = ctx.r.character(cmd.playerId);
      const rule = c ? roleDef(c).believes : undefined;
      need(rule, 'That character has no believed character.');
      if (cmd.roleId !== null) {
        need(believedOptions(ctx.base, cmd.playerId).includes(cmd.roleId), 'That character cannot be believed.');
      }
      ctx.run().setBelieved(cmd.playerId, cmd.roleId);
      if (ctx.s.phase.kind === 'setup') {
        for (const a of [...ctx.s.abilities.values()]) if (a.activeUntil === 'removed') ctx.s.abilities.delete(a.id);
      }
    },
  }),
  defineCommand({
    type: 'set_type_counts',
    by: 'storyteller',
    phases: ['setup'],
    handle: (ctx, cmd) => setCounts(ctx, cmd.counts),
  }),
  defineCommand({
    type: 'set_bluffs',
    by: 'storyteller',
    phases: LIVE_PHASES,
    handle(ctx, cmd) {
      need(new Set(cmd.roleIds).size === cmd.roleIds.length, 'Choose up to 3 different roles.');
      const cands = bluffCandidates(ctx.base);
      need(
        cmd.roleIds.every((r) => cands.includes(r)),
        'Bluffs must be enabled good roles that are not in play.',
      );
      ctx.s.setup.bluffs = [...cmd.roleIds];
    },
  }),
  defineCommand({
    type: 'suggest_bluffs',
    by: 'storyteller',
    phases: LIVE_PHASES,
    handle(ctx) {
      const b = suggestBluffs(ctx.base, ctx.rng);
      need(b.length >= 3, 'Not enough good roles out of play for 3 bluffs.');
      ctx.s.setup.bluffs = b;
    },
  }),
  defineCommand({
    type: 'set_setup_field',
    by: 'storyteller',
    phases: LIVE_PHASES,
    handle(ctx, cmd) {
      const a = ctx.s.abilities.get(cmd.abilityId);
      need(a, 'No such ability.');
      const field = roleDef(a.roleId).setupFields?.find((f) => f.field === cmd.field);
      need(field, 'That role has no such setup choice.');
      // What is stored is what was checked: a text value goes in trimmed.
      const value = cmd.value !== null && field.kind === 'text' ? cmd.value.trim() : cmd.value;
      if (value !== null) {
        need(value, 'Enter a value.');
        if (field.kind !== 'text') {
          need(
            field.options(ctx.r).some((o) => o.id === value),
            'That choice is not legal.',
          );
        }
        const error = field.validate?.(ctx.r, value);
        need(!error, error ?? '');
      }
      const state = a.state as { setup?: Record<string, string | null> };
      a.state = { ...state, setup: { ...state.setup, [cmd.field]: value } };
    },
  }),
  defineCommand({
    type: 'suggest_setup_field',
    by: 'storyteller',
    phases: LIVE_PHASES,
    handle(ctx, cmd) {
      const a = ctx.s.abilities.get(cmd.abilityId);
      need(a, 'No such ability.');
      const field = roleDef(a.roleId).setupFields?.find((f) => f.field === cmd.field);
      need(field?.suggest, 'That choice has no suggestion.');
      const value = field.suggest(ctx.r, ctx.rng.pick);
      need(value, 'Nothing to suggest.');
      const state = a.state as { setup?: Record<string, string | null> };
      a.state = { ...state, setup: { ...state.setup, [cmd.field]: value } };
    },
  }),
  defineCommand({
    type: 'set_settings',
    by: 'storyteller',
    phases: ['lobby', 'setup', 'night', 'day'],
    handle(ctx, cmd) {
      const { type: _type, ...changes } = cmd;
      applySettings(ctx, changes);
      const p = ctx.s.phase;
      if (cmd.countdownSeconds !== undefined && p.kind === 'night' && p.stage === 'collecting') {
        p.deadline = ctx.now + cmd.countdownSeconds * 1000;
      }
    },
  }),
  defineCommand({
    type: 'begin_first_night',
    by: 'storyteller',
    phases: ['setup'],
    handle(ctx, cmd) {
      need(ctx.r.seated.length, 'Nobody is seated.');
      // Not even a forced start leaves a player out, as the steward's deal doesn't.
      const seated = new Set(ctx.r.seated);
      need(
        [...ctx.s.players.keys()].every((id) => id === ctx.s.storytellerId || seated.has(id)),
        'Seat everyone first.',
      );
      if (!cmd.force) {
        const missing = setupChecklist(ctx.base).filter((c) => c.blocking && !c.done);
        need(!missing.length, `Setup is incomplete: ${missing.map((m) => m.label).join('; ')}`);
        need(ctx.r.scriptOfType('demon').length, 'No Demon is enabled.');
      }
      beginFirstNight(ctx);
    },
  }),
];

/** The field specs the console shows. */
export function setupFields(r: import('../derive/reader').Reader) {
  return r.instances.flatMap((a) => {
    const def = roleDef(a.roleId);
    return (def.setupFields ?? [])
      .filter((f) => f.when?.(r) ?? true)
      .map((f) => {
        const value = new HookCtx(r, a).field(f.field);
        return {
          abilityId: a.id,
          field: f.field,
          title: f.title,
          kind: f.kind,
          options: f.options(r),
          value: f.shown ? f.shown(r, value) : value,
          suggestible: !!f.suggest,
          ...(f.rowLabel && a.holder.kind === 'player' ? { row: { playerId: a.holder.id, label: f.rowLabel } } : {}),
        };
      });
  });
}
