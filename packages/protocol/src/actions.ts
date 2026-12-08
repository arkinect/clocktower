import { z } from 'zod';
import { AbilityId, Id, RoleId } from './ids';

const text = z.string().max(500);
const optionId = z.string().min(1).max(64);

/** The three field kinds are the only thing the client knows about ability input. */
export const ActionField = z.object({
  kind: z.enum(['player', 'role', 'option']),
  label: text,
  options: z.array(optionId).max(128),
  labels: z.record(optionId, text).optional(),
});
export type ActionField = z.infer<typeof ActionField>;

/** One way to use an ability that has several. They share the spec's fields, and each has its own number of rows. */
export const ActionMode = z.object({
  id: optionId,
  label: text,
  maxRows: z.number().int().min(1).max(8).optional(),
});
export type ActionMode = z.infer<typeof ActionMode>;

export const Choice = z.object({
  decline: z.boolean().optional(),
  /** Which of the spec's modes this is, when it has any. A declined choice has none. */
  mode: optionId.optional(),
  /** Up to 16: rows (the Juggler's five guesses) send every row's values in one list. */
  values: z.array(optionId).max(16),
});
export type Choice = z.infer<typeof Choice>;

export const ActionSpec = z.object({
  /** The key its answer is submitted under: an ability id at night, a question key for a question. */
  key: z.string().min(1).max(200),
  /** The role this player thinks they act as. */
  roleId: RoleId.nullable(),
  title: text,
  prompt: text,
  fields: z.array(ActionField).max(8),
  distinct: z.boolean(),
  allowDecline: z.boolean(),
  declineLabel: text.optional(),
  /**
   * Repeated rows: `fields` is one row, and an answer is 1 to `maxRows` whole rows as one flat list (the Juggler's
   * guesses). `distinct` then applies across every row.
   */
  maxRows: z.number().int().min(1).max(8).optional(),
  /** An either/or ability (the Witch King curses or kills): the answer names one of these, and is asked as it says. */
  modes: z.array(ActionMode).min(2).max(4).optional(),
  /** A question at night: what the Storyteller called out tonight before it was asked, for every player to hear. */
  heard: z.array(text).max(16).optional(),
  /** A question at night: the answer filled in, which the player may send as it is (their choice before). */
  initial: Choice.optional(),
});
export type ActionSpec = z.infer<typeof ActionSpec>;

/** The spec as one of its modes asks it. A spec with no modes is asked as it is. */
export function inMode(spec: ActionSpec, mode: string | undefined): ActionSpec {
  if (!spec.modes) return spec;
  const { modes, maxRows: _, ...rest } = spec;
  const rows = modes.find((m) => m.id === mode)?.maxRows;
  return { ...rest, ...(rows ? { maxRows: rows } : {}) };
}

export const Actions = z.record(Id, Choice);
export type Actions = z.infer<typeof Actions>;

export const DayActionSpec = ActionSpec.extend({
  abilityId: AbilityId,
  action: z.string().min(1).max(64),
  /** Consequential actions are previewed, then accepted. */
  preview: z.boolean(),
  /** Today's recorded answer, one value per field, or null when nothing is recorded. */
  recorded: z.array(optionId).nullable(),
  /** Tonight reads this answer: a hint for the Day tab only. A missing one is asked for in Review. */
  neededTonight: z.boolean(),
  /** Start Night waits for an answer (or force): dusk itself reads it. */
  blocksNight: z.boolean().optional(),
  /** Its place in the Day events list: roughly when in a day it happens. */
  order: z.number().int().min(0).max(10000).optional(),
  /**
   * How the Day tab asks for it. A select (the default). A toggle: an option field's two options are off then on, and
   * a player field gives one toggle per player, with `recorded` listing those on. Rows: each row is one value per
   * field, up to `maxRows`, sent and recorded as one flat list, and none clears them.
   */
  control: z.enum(['select', 'toggle', 'rows']).optional(),
  /** Shown while nothing is recorded. Dusk records it if nothing else was. */
  default: z.array(optionId).nullable().optional(),
  /** Sending no values takes the answer back. */
  clearable: z.boolean().optional(),
  /** The select's "nothing happened" option: "No one" for a player, "No" otherwise. */
  emptyLabel: text.optional(),
});
export type DayActionSpec = z.infer<typeof DayActionSpec>;

/** Identifies what is being decided, never how far the walk got. */
export const DecisionKey = z.object({
  kind: z.string().min(1).max(64),
  ability: AbilityId.nullable().optional(),
  subject: z.string().max(64).nullable().optional(),
  detail: z.string().max(64).nullable().optional(),
});
export type DecisionKey = z.infer<typeof DecisionKey>;

export const Decisions = z.array(z.object({ key: DecisionKey, option: optionId })).max(64);
export type Decisions = z.infer<typeof Decisions>;
