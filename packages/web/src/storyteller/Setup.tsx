import { useEffect, useState } from 'react';
import {
  closestCenter,
  DndContext,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type {
  Alignment,
  GrimoirePlayer,
  PlayerId,
  RoleCard,
  RoleId,
  SetupFieldSpec,
  StorytellerView,
} from '@ct/protocol';
import { useCommand, useGame, useNames } from '../app/store';
import { typeName } from '../player/parts';
import { Button, Card, HoldButton, HoverTip, Info, Segments } from '../ui/ui';
import { GROUPS, Section, useSeats, useTypeOf } from './common';
import { ScriptTransfer } from './ScriptTransfer';
import styles from './console.module.css';
import { EVIL_INFO, SCRIPT_TYPES, SECONDS, SETTING_LABELS, type GameSettings } from './scriptFile';

const TABLE_TYPES = ['fabled', 'loric'] as const;
const COUNT_LABELS = ['Townsfolk', 'Outsiders', 'Minions', 'Demons'];
/**
 * A line under the type counts while an edit is held back. Off: it would be something new on the console. Until it is
 * on, the only sign of a held edit is that the fields keep what was typed.
 */
export const SHOW_COUNTS_HINT = false;

/** What that line says: how far the held counts are from the table. */
export const countsHint = (counts: readonly number[], players: number) =>
  `Adds up to ${counts.reduce((a, b) => a + b, 0)} of ${players}. Not saved yet.`;

/**
 * Reads a seconds field as it is left. A number outside the range is brought inside it and anything else goes back
 * to the saved value, so the field always shows what is in force. Returns null when nothing has changed.
 */
export function secondsOnBlur(input: HTMLInputElement, saved: number): number | null {
  const typed = input.value.trim() === '' ? NaN : Number(input.value);
  const next = Number.isFinite(typed) ? Math.min(SECONDS.max, Math.max(SECONDS.min, Math.round(typed))) : saved;
  input.value = String(next);
  return next === saved ? null : next;
}

export function Setup({ view }: { view: StorytellerView }) {
  const live = view.phase.kind !== 'lobby' && view.phase.kind !== 'setup';
  return (
    <div>
      {live && <Card tone="warn">The game is running. Changes here apply at once.</Card>}
      <div className={styles['columns']}>
        <div>
          <Checklist view={view} />
          <Seating view={view} />
          <Assignment view={view} />
        </div>
        <div>
          <Bluffs view={view} />
          <Fields view={view} />
          <TypeCounts view={view} />
          <Settings view={view} />
          <Script view={view} />
        </div>
      </div>
    </div>
  );
}

function Checklist({ view }: { view: StorytellerView }) {
  const { run, pending } = useCommand();
  const { checklist, warnings } = view.setup;
  const ready = checklist.every((c) => !c.blocking || c.done);
  return (
    <Section title="Before Night 0">
      <ul className={styles['checks']}>
        {checklist.map((c) => (
          <li key={c.id} className={c.done ? styles['done'] : c.blocking ? styles['todo'] : styles['warning']}>
            {c.done ? '✓' : c.blocking ? '✗' : '⚠'} {c.label}
          </li>
        ))}
        {warnings.map((w) => (
          <li key={w} className={styles['warning']}>
            ⚠ {w}
          </li>
        ))}
      </ul>
      {view.phase.kind === 'setup' && (
        <div className="row">
          <HoldButton
            variant="primary"
            disabled={!ready || pending}
            onConfirm={() => void run({ type: 'begin_first_night' })}
          >
            Begin Night 0
          </HoldButton>
          {!ready && (
            <HoldButton onConfirm={() => void run({ type: 'begin_first_night', force: true })}>Force start</HoldButton>
          )}
        </div>
      )}
      {view.phase.kind === 'lobby' && (
        <Button variant="primary" big onClick={() => void run({ type: 'open_setup' })}>
          Continue to setup
        </Button>
      )}
    </Section>
  );
}

type SeatRowPlayer = { id: PlayerId; name: string };

/**
 * The seats in order, dragged into place with a mouse or a finger, and below them whoever has no seat, to be given the
 * last seat with +.
 */
export function SeatOrder({
  seated,
  unseated,
  meId,
  pending,
  onOrder,
}: {
  seated: readonly SeatRowPlayer[];
  unseated: readonly SeatRowPlayer[];
  /** The one looking, when they have a seat. */
  meId?: PlayerId;
  pending: boolean;
  onOrder: (order: PlayerId[]) => void;
}) {
  const ids = seated.map((p) => p.id);
  // The order just dropped, shown until the command settles, so a dropped row does not jump back before the table's
  // own order arrives.
  const [held, setHeld] = useState<PlayerId[] | null>(null);
  const key = ids.join();
  useEffect(() => {
    if (!pending) setHeld(null);
  }, [pending, key]);
  const byId = new Map(seated.map((p) => [p.id, p]));
  const rows = (held ?? ids).flatMap((id) => byId.get(id) ?? []);
  const order = rows.map((p) => p.id);
  const send = (next: PlayerId[]) => {
    setHeld(next);
    onOrder(next);
  };
  // A press has to move a little (mouse) or be held (finger) to start a drag, so the page still scrolls under a swipe.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const from = order.indexOf(active.id as PlayerId);
    const to = over ? order.indexOf(over.id as PlayerId) : -1;
    if (from < 0 || to < 0 || from === to) return;
    send(arrayMove(order, from, to));
  };
  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ol className={styles['rows']}>
            {rows.map((p) => (
              <SeatRow key={p.id} player={p} you={p.id === meId} pending={pending} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {unseated.length > 0 && (
        <ul className={styles['rows']} aria-label="Not seated">
          {unseated.map((p) => (
            <li key={p.id} className={`${styles['seatRow']} ${styles['unseated']}`}>
              <span className={styles['grow']}>{p.name}</span>
              <Button
                tiny
                className={styles['seatButton']}
                aria-label={`Seat ${p.name}`}
                disabled={pending}
                onClick={() => send([...order, p.id])}
              >
                +
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SeatRow({ player, you, pending }: { player: SeatRowPlayer; you: boolean; pending: boolean }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: player.id,
    disabled: pending,
  });
  return (
    <li
      ref={setNodeRef}
      className={[styles['seatRow'], styles['seated'], isDragging && styles['dragging']].filter(Boolean).join(' ')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...listeners}
    >
      <span className={styles['grow']}>
        {player.name}
        {you ? ' (you)' : ''}
      </span>
      <span className={`${styles['seatButton']} ${styles['grip']}`} aria-hidden />
    </li>
  );
}

function Seating({ view }: { view: StorytellerView }) {
  const { run, pending } = useCommand();
  const { seated } = useSeats(view);
  const unseated = view.players.filter((p) => p.seat === null);
  return (
    <Section title="Seating">
      <SeatOrder
        seated={seated}
        unseated={unseated}
        pending={pending}
        onOrder={(order) => void run({ type: 'set_seating', order })}
      />
      <div className="row">
        <Button disabled={pending} onClick={() => void run({ type: 'randomise_seating' })}>
          Randomise
        </Button>
        <Button disabled={pending} onClick={() => void run({ type: 'publish_seating' })}>
          {view.seatingPublished ? 'Republish' : 'Publish to phones'}
        </Button>
      </div>
    </Section>
  );
}

function RoleSelect({
  label,
  value,
  options,
  onChange,
  none,
  hideLabel,
}: {
  label: string;
  /** For a select whose row already names the player: the label is for screen readers only. */
  hideLabel?: boolean;
  value: string | null;
  options: readonly string[];
  onChange: (id: RoleId | null) => void;
  none: string;
}) {
  const names = useNames();
  const typeOf = useTypeOf();
  const option = (r: string) => (
    <option key={r} value={r}>
      {names.roles[r] ?? r}
    </option>
  );
  // Grouped by character type under dividers, as the Grimoire's character picker is.
  const grouped = new Set<string>(GROUPS.map(([type]) => type));
  const rest = options.filter((r) => !grouped.has(typeOf(r) ?? ''));
  return (
    <label className={styles['inline']}>
      {!hideLabel && <span>{label}</span>}
      <select
        aria-label={hideLabel ? label : undefined}
        value={value ?? ''}
        onChange={(e) => onChange((e.target.value as RoleId) || null)}
      >
        <option value="">{none}</option>
        {GROUPS.map(([type, heading]) => {
          const roles = options.filter((r) => typeOf(r) === type);
          return roles.length ? (
            <optgroup key={type} label={heading}>
              {roles.map(option)}
            </optgroup>
          ) : null;
        })}
        {rest.map(option)}
      </select>
    </label>
  );
}

export function AssignRow({ view, player }: { view: StorytellerView; player: GrimoirePlayer }) {
  const { run } = useCommand();
  const { catalog } = useGame();
  const believed = view.setup.believedOptions[player.id];
  // Every other character starts with its natural alignment. A Traveller's is the Storyteller's call.
  const traveller = catalog.find((c) => c.roleId === player.character)?.type === 'traveller';
  return (
    <div className={styles['assign']}>
      <b>{player.name}</b>
      <RoleSelect
        label={`Character for ${player.name}`}
        hideLabel
        value={player.character}
        options={view.script}
        none="No character"
        onChange={(roleId) => void run({ type: 'assign_character', playerId: player.id, roleId })}
      />
      {traveller && (
        <label className={styles['inline']}>
          <span>Alignment of {player.name}</span>
          <select
            value={player.alignment}
            onChange={(e) =>
              void run({ type: 'set_alignment', playerId: player.id, alignment: e.target.value as Alignment })
            }
          >
            <option value="good">Good</option>
            <option value="evil">Evil</option>
          </select>
        </label>
      )}
      {believed && (
        <RoleSelect
          label={`${player.name} believes they are`}
          value={player.self.character}
          options={believed}
          none="Choose…"
          onChange={(roleId) => void run({ type: 'set_believed', playerId: player.id, roleId })}
        />
      )}
      {view.setup.fields
        .filter((f) => f.row?.playerId === player.id)
        .map((f) => (
          <RowField key={`${f.abilityId}:${f.field}`} spec={f} label={`${player.name} ${f.row?.label ?? ''}`} />
        ))}
    </div>
  );
}

/** A setup field shown in its holder's Characters row, styled as the Drunk's "believes they are". */
function RowField({ spec, label }: { spec: SetupFieldSpec; label: string }) {
  const { run } = useCommand();
  if (spec.kind !== 'role') return <Field spec={{ ...spec, title: label }} />;
  return (
    <RoleSelect
      label={label}
      value={spec.value}
      options={spec.options.map((o) => o.id)}
      none="Choose…"
      onChange={(value) => void run({ type: 'set_setup_field', abilityId: spec.abilityId, field: spec.field, value })}
    />
  );
}

function Assignment({ view }: { view: StorytellerView }) {
  const { run, pending } = useCommand();
  const { seated } = useSeats(view);
  return (
    <Section title="Characters">
      <div className="row">
        <Button disabled={pending} onClick={() => void run({ type: 'suggest_distribution' })}>
          Suggest characters
        </Button>
      </div>
      {seated.map((p) => (
        <AssignRow key={p.id} view={view} player={p} />
      ))}
      {!seated.length && <p className="muted">Seat the players first.</p>}
    </Section>
  );
}

function Bluffs({ view }: { view: StorytellerView }) {
  const { run, pending } = useCommand();
  const { bluffs, bluffCandidates } = view.setup;
  const set = (i: number, id: RoleId | null) => {
    const next: (RoleId | undefined)[] = [bluffs[0], bluffs[1], bluffs[2]];
    next[i] = id ?? undefined;
    void run({ type: 'set_bluffs', roleIds: next.filter((x): x is RoleId => !!x) });
  };
  return (
    <Section title="Demon bluffs">
      {[0, 1, 2].map((i) => (
        <RoleSelect
          key={i}
          label={`Bluff ${i + 1}`}
          value={bluffs[i] ?? null}
          options={[...new Set([...(bluffs[i] ? [bluffs[i] as string] : []), ...bluffCandidates])]}
          none="None"
          onChange={(id) => set(i, id)}
        />
      ))}
      <Button disabled={pending} onClick={() => void run({ type: 'suggest_bluffs' })}>
        Suggest bluffs
      </Button>
    </Section>
  );
}

export function Field({ spec }: { spec: SetupFieldSpec }) {
  const { run, pending } = useCommand();
  const set = (value: string | null) =>
    void run({ type: 'set_setup_field', abilityId: spec.abilityId, field: spec.field, value });
  return (
    <div className={styles['field']}>
      <span>{spec.title}</span>
      <div className="row">
        {spec.kind === 'text' ? (
          <input
            key={spec.value}
            aria-label={spec.title}
            defaultValue={spec.value ?? ''}
            maxLength={64}
            onBlur={(e) => set(e.target.value.trim() || null)}
          />
        ) : (
          <select aria-label={spec.title} value={spec.value ?? ''} onChange={(e) => set(e.target.value || null)}>
            <option value="">Not set</option>
            {spec.options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {spec.suggestible && (
          <Button
            tiny
            disabled={pending}
            onClick={() => void run({ type: 'suggest_setup_field', abilityId: spec.abilityId, field: spec.field })}
          >
            Suggest
          </Button>
        )}
      </div>
    </div>
  );
}

function Fields({ view }: { view: StorytellerView }) {
  // Fields tied to a player's row are shown there, under Characters.
  const fields = view.setup.fields.filter((f) => !f.row);
  if (!fields.length) return null;
  return (
    <Section title="Character setup">
      {fields.map((f) => (
        <Field key={`${f.abilityId}:${f.field}`} spec={f} />
      ))}
    </Section>
  );
}

export function TypeCounts({ view }: { view: StorytellerView }) {
  const { run } = useCommand();
  const { seated } = useSeats(view);
  const { target, actual, source } = view.setup.counts;
  return (
    <CountsForm
      target={target}
      actual={actual}
      overridden={source === 'override'}
      players={seated.length}
      onCounts={(counts) => run({ type: 'set_type_counts', counts })}
    />
  );
}

/** `actual` is how many of each are assigned. The steward's console, which must not know, leaves it out. */
export function CountsForm({
  target,
  actual,
  overridden,
  players,
  onCounts,
}: {
  target: readonly number[];
  actual?: readonly number[];
  overridden: boolean;
  players: number;
  onCounts: (counts: number[] | null) => Promise<{ ok: boolean }>;
}) {
  // The four counts must add up to the player count, and changing one of them never does. So edits are held here
  // and sent once the row adds up again.
  const [draft, setDraft] = useState<number[] | null>(null);
  const shown = draft ?? target;
  // The draft goes once the game shows the same counts, so the fields never flick back to the old ones in between.
  const saved = draft !== null && draft.every((x, i) => x === target[i]);
  useEffect(() => {
    if (saved) setDraft(null);
  }, [saved]);
  // A held edit was built towards the old player count. Once that changes it can never add up, so it goes.
  useEffect(() => setDraft(null), [players]);
  const held = draft !== null && !saved && draft.reduce((a, b) => a + b, 0) !== players;
  const set = (i: number, n: number) => {
    const counts = shown.map((x, j) => (j === i ? n : x));
    setDraft(counts);
    // Back to what is already in force: there is nothing to send.
    if (counts.every((x, j) => x === target[j])) return;
    if (counts.reduce((a, b) => a + b, 0) !== players) return;
    void onCounts([...counts]).then((ack) => {
      if (!ack.ok) setDraft(null);
    });
  };
  return (
    <Section title="Character types">
      <div className={styles['counts']}>
        {COUNT_LABELS.map((label, i) => (
          <label key={label}>
            <span>{actual ? `${label} (${actual[i] ?? 0} assigned)` : label}</span>
            <input
              type="number"
              min={0}
              max={40}
              aria-invalid={draft !== null && !saved ? true : undefined}
              value={shown[i] ?? 0}
              onChange={(e) => set(i, Number(e.target.value))}
            />
          </label>
        ))}
      </div>
      {SHOW_COUNTS_HINT && held && <p className="muted small">{countsHint(shown, players)}</p>}
      {overridden && (
        <Button
          tiny
          onClick={() => {
            setDraft(null);
            void onCounts(null);
          }}
        >
          Back to the default
        </Button>
      )}
    </Section>
  );
}

export function EvilInfo({
  value,
  onChange,
}: {
  value: GameSettings['evilInfoPolicy'];
  onChange: (v: GameSettings['evilInfoPolicy']) => void;
}) {
  return (
    <div className={styles['field']}>
      <span>
        {SETTING_LABELS.evilInfoPolicy}
        <Info label="About the evil information rules">
          <b>House:</b> the Minions learn each other, but not the Demon. The Demon learns its Minions and reveals itself
          to them at the table.
          <br />
          <b>Official:</b> with 7 or more living players (Travellers aside), the Minions are also told who the Demon is.
          With fewer, they learn as under House.
          <br />
          <b>Teensyville:</b> as Official, but with 6 or fewer players (Travellers aside), the Demon and Minions do not
          learn each other. The Demon still learns its bluffs.
          <br />
          Under every rule, an evil Traveller is told who the Demon is.
        </Info>
      </span>
      <Segments label={SETTING_LABELS.evilInfoPolicy} options={EVIL_INFO} value={value} onChange={onChange} />
    </div>
  );
}

/** Why the box is locked once the characters are dealt. */
export const STEWARD_LOCKED =
  'Fixed once the characters are dealt, so the deal cannot be redone by switching off and on.';

/**
 * Who runs the game: its Storyteller, or with autoplay a steward who plays it too. It heads the settings, and after the
 * deal it stays there, locked.
 */
export function AutoplayToggle({ on, locked = false }: { on: boolean; locked?: boolean }) {
  const { run, pending } = useCommand();
  const box = (
    <label className={styles['check']}>
      <input
        type="checkbox"
        checked={on}
        disabled={pending || locked}
        onChange={() => void run({ type: on ? 'leave_autoplay' : 'choose_autoplay' })}
      />
      Steward
    </label>
  );
  return locked ? <HoverTip text={STEWARD_LOCKED}>{box}</HoverTip> : box;
}

export function Settings({ view }: { view: StorytellerView }) {
  const { run } = useCommand();
  const s = view.settings;
  const seconds = (field: 'countdownSeconds' | 'followUpExtensionSeconds') => ({
    type: 'number' as const,
    min: SECONDS.min,
    max: SECONDS.max,
    defaultValue: s[field],
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      const next = secondsOnBlur(e.target, s[field]);
      if (next !== null) void run({ type: 'set_settings', [field]: next });
    },
  });
  return (
    <Section title="Settings">
      <AutoplayToggle on={false} locked={view.phase.kind !== 'lobby' && view.phase.kind !== 'setup'} />
      <EvilInfo
        value={s.evilInfoPolicy}
        onChange={(evilInfoPolicy) => void run({ type: 'set_settings', evilInfoPolicy })}
      />
      <label className={styles['inline']}>
        <span>{SETTING_LABELS.countdownSeconds}</span>
        <input key={s.countdownSeconds} {...seconds('countdownSeconds')} />
      </label>
      <label className={styles['inline']}>
        <span>{SETTING_LABELS.followUpExtensionSeconds}</span>
        <input key={s.followUpExtensionSeconds} {...seconds('followUpExtensionSeconds')} />
      </label>
      <label className={styles['check']}>
        <input
          type="checkbox"
          checked={s.announceDeaths}
          onChange={(e) => void run({ type: 'set_settings', announceDeaths: e.target.checked })}
        />
        {SETTING_LABELS.announceDeaths}
      </label>
      <label className={styles['check']}>
        <input
          type="checkbox"
          checked={s.notifyOnRoleChange}
          onChange={(e) => void run({ type: 'set_settings', notifyOnRoleChange: e.target.checked })}
        />
        {SETTING_LABELS.notifyOnRoleChange}
      </label>
    </Section>
  );
}

export function RoleChecks({
  roles,
  on,
  onToggle,
  unfit,
}: {
  roles: RoleCard[];
  on: readonly string[];
  onToggle: (id: RoleId, checked: boolean) => void;
  /** Why a role cannot be chosen, if it cannot. */
  unfit?: (role: RoleCard) => string | undefined;
}) {
  return (
    <div className={styles['roleChecks']}>
      {[...roles]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((r) => (
          <HoverTip key={r.roleId} text={unfit?.(r) ?? r.abilityText}>
            <label className={styles['check']}>
              <input
                type="checkbox"
                checked={on.includes(r.roleId)}
                disabled={!!unfit?.(r)}
                onChange={(e) => onToggle(r.roleId, e.target.checked)}
              />
              <span className={unfit?.(r) ? 'muted' : `type-${r.type}`}>{r.name}</span>
            </label>
          </HoverTip>
        ))}
    </div>
  );
}

function Script({ view }: { view: StorytellerView }) {
  const { catalog } = useGame();
  const { run } = useCommand();
  const inScript = catalog.filter((c) => SCRIPT_TYPES.includes(c.type));
  const toggle = (id: RoleId, checked: boolean) =>
    void run({
      type: 'set_script',
      roleIds: checked ? [...view.script, id] : view.script.filter((r) => r !== id),
    });
  const table = view.setup.storytellerCharacters;
  return (
    <Section title={`Script (${view.script.length} roles)`}>
      <div className="row">
        <Button tiny onClick={() => void run({ type: 'set_script', roleIds: inScript.map((c) => c.roleId) })}>
          All roles
        </Button>
        <Button tiny onClick={() => void run({ type: 'set_script', roleIds: [] })}>
          Clear
        </Button>
        <ScriptTransfer view={view} />
      </div>
      {SCRIPT_TYPES.map((t) => {
        const roles = inScript.filter((c) => c.type === t);
        if (!roles.length) return null;
        return (
          <div key={t}>
            <h3 className={`type-${t}`}>{typeName(t)}</h3>
            <RoleChecks roles={roles} on={view.script} onToggle={toggle} />
          </div>
        );
      })}
      {TABLE_TYPES.map((t) => {
        const roles = catalog.filter((c) => c.type === t);
        if (!roles.length) return null;
        return (
          <div key={t}>
            <h3 className={`type-${t}`}>{typeName(t)}</h3>
            <RoleChecks
              roles={roles}
              on={table}
              onToggle={(id, checked) =>
                void run({
                  type: 'set_storyteller_characters',
                  roleIds: checked ? [...table, id] : table.filter((r) => r !== id),
                })
              }
            />
          </div>
        );
      })}
    </Section>
  );
}
