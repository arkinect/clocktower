// The helpers a character's ability is given, through a throwaway character that reports what they say.
import { roleId, type PlayerId } from '@ct/protocol';
import { describe, expect, it } from 'vitest';
import { defineRole, registerRole, type RoleDef } from '../../src';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

// Each night* may choose a player, by one of two ways: they get their vote back, are killed if alive, and are poisoned
// and made drunk. Then it says what the helpers report.
registerRole(
  defineRole({
    id: roleId('x-probe'),
    name: 'Probe',
    type: 'townsfolk',
    abilityText: 'Each night*, choose a player, or no one.',
    night: { other: 1002 },
    ability: {
      picker: (ctx) => ({
        title: 'Probe',
        fields: [{ kind: 'player', options: ctx.seated }],
        modes: [
          { id: 'one', label: 'One' },
          { id: 'two', label: 'Two' },
        ],
        allowDecline: true,
      }),
      resolve(ctx) {
        const [t] = ctx.choice as PlayerId[];
        if (t) {
          ctx.restoreGhostVote(t);
          ctx.forceKill(t, 'probe');
          ctx.addCondition(t, 'poisoned', { until: 'dusk' });
          ctx.addCondition(t, 'drunk', { until: 'dusk' });
        }
        ctx.outcome(
          `mode ${ctx.mode}; poisons ${ctx.conditionsFrom('poisoned').length}; all ${ctx.conditionsFrom().length}`,
        );
      },
    },
  }) as RoleDef,
);

// The first night, queues two messages for the player after them and one for themself, then takes back the ones
// whose title starts "Drop" for that player only.
registerRole(
  defineRole({
    id: roleId('x-herald'),
    name: 'Herald',
    type: 'townsfolk',
    abilityText: 'The first night, queue messages, then take some back.',
    night: { first: 1002 },
    ability: {
      resolve(ctx) {
        const next = ctx.seated[(ctx.seated.indexOf(ctx.holder) + 1) % ctx.seated.length] as PlayerId;
        ctx.notify(next, 'Keep: x', [], { pending: true });
        ctx.notify(next, 'Drop: y', [], { pending: true });
        ctx.notify(ctx.holder, 'Drop: z', [], { pending: true });
        ctx.dropPending(next, 'Drop');
      },
    },
  }) as RoleDef,
);

const cast = { ann: 'imp', bo: 'x-probe', cy: 't1', di: 't2', ed: 't3' };
const night = (choice: string[] | null, setUp: (s: ReturnType<typeof scene>) => unknown = () => null) => {
  const s = scene(cast).start().dawn();
  setUp(s);
  return s
    .dusk()
    .submit(choice ? { bo: choice, ann: ['ann'] } : { ann: ['ann'] })
    .review();
};
const outcome = (s: ReturnType<typeof night>) => s.res.actors.find((r) => r.playerId === pid('bo'))?.outcome;

describe('the ability context', () => {
  it('the mode is the one chosen, and none when the choice is declined or never sent', () => {
    expect(outcome(night(['two', 'cy']))).toBe('cy dies (probe); mode two; poisons 1; all 2');
    expect(outcome(night([]))).toBe('mode null; poisons 0; all 0');
    // Nothing sent at all: no mode either.
    expect(outcome(night(null))).toBe('mode null; poisons 0; all 0');
  });

  it('a kill nothing can stop takes the living, and leaves the dead alone; a dead player gets their vote back', () => {
    expect(night(['one', 'cy']).res.deaths).toEqual(expect.arrayContaining([pid('cy')]));
    const s = night(['one', 'di'], (x) => {
      x.kill('di');
      x.g.as(pid('di'), { type: 'use_ghost_vote' });
    });
    expect(s.res.deaths).not.toContain(pid('di'));
    s.dawn();
    expect(s.g.view(pid('di')).me.ghostVoteUsed).toBe(false);
  });
});

it("taking back queued messages takes only that player's, and only those whose title starts so", () => {
  // Read from the night as resolved: messages queued at night are not kept at dawn (see publish).
  const s = scene({ ann: 'imp', bo: 'x-herald', cy: 't1', di: 't2', ed: 't3' }).start().review();
  expect(s.res.after.pendingNotices.map((n) => [n.playerId, n.title])).toEqual([
    [pid('cy'), 'Keep: x'],
    [pid('bo'), 'Drop: z'],
  ]);
});
