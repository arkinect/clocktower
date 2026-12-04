// What everything else stands on: a role's defaults, the registry, a new game, the order of moments, and dispatch.
import { describe, expect, it } from 'vitest';
import { roleId, type PlayerId } from '@ct/protocol';
import { createGame, defaultScript, defineRole, dispatch, registerRole, replay } from '../../src';
import { naturalAlignment, roleCard } from '../../src/abilities/define';
import { roleDef } from '../../src/abilities/registry';
import { momentOrder, newAutoplay, phaseMoment, SETUP_MOMENT } from '../../src/model/state';
import { pid, seated, ST } from '../helpers/game';

const plain = { name: 'Plain', type: 'townsfolk' as const, abilityText: 'Nothing.' };

describe('a role', () => {
  it('is evil when a Minion or Demon, and good otherwise, unless it says', () => {
    expect(
      (['townsfolk', 'outsider', 'minion', 'demon', 'traveller', 'fabled'] as const).map(naturalAlignment),
    ).toEqual(['good', 'good', 'evil', 'evil', 'good', 'good']);
    expect(defineRole({ ...plain, id: roleId('f-evil-town'), alignment: 'evil' }).alignment).toBe('evil');
  });

  it('starts with an empty state, and its setup fields as given, or built once when first asked', () => {
    const def = defineRole({ ...plain, id: roleId('f-plain') });
    expect(def.initialState()).toEqual({});
    expect(def.setupFields).toBeUndefined();
    const field = { field: 'x', title: 'X', kind: 'text' as const, options: () => [] };
    expect(defineRole({ ...plain, id: roleId('f-fields'), setupFields: [field] }).setupFields).toEqual([field]);
    let built = 0;
    const lazy = defineRole({
      ...plain,
      id: roleId('f-lazy'),
      setupFields: () => {
        built++;
        return [field];
      },
    });
    expect(built).toBe(0);
    expect(lazy.setupFields).toEqual([field]);
    expect(lazy.setupFields).toEqual([field]);
    expect(built).toBe(1);
  });

  it('card: no reminder, no place in the night and not homebrew, unless it says', () => {
    expect(roleCard(defineRole({ ...plain, id: roleId('f-card') }))).toMatchObject({
      reminder: null,
      firstNight: null,
      otherNight: null,
      homebrew: false,
    });
    const said = defineRole({
      ...plain,
      id: roleId('f-card-said'),
      reminder: 'R',
      night: { first: 5, other: 6 },
      homebrew: true,
    });
    expect(roleCard(said)).toMatchObject({ reminder: 'R', firstNight: 5, otherNight: 6, homebrew: true });
  });
});

describe('the registry', () => {
  it('puts a role on the default script only when asked, and once', () => {
    const before = defaultScript();
    registerRole(defineRole({ ...plain, id: roleId('f-off') }));
    expect(defaultScript()).toEqual(before);
    const on = defineRole({ ...plain, id: roleId('f-on') });
    registerRole(on, { onDefaultScript: true });
    registerRole(on, { onDefaultScript: true });
    expect(defaultScript()).toEqual([...before, on.id]);
  });

  it('hands out a copy of the default script, and refuses an unknown role', () => {
    const before = defaultScript();
    defaultScript().pop();
    expect(defaultScript()).toEqual(before);
    expect(() => roleDef(roleId('f-nobody'))).toThrow('Unknown role f-nobody');
  });
});

describe('a new game', () => {
  it('has no seating shown, no Storyteller characters and nobody dead to the table', () => {
    expect(createGame('ABCD', 0)).toMatchObject({
      seatingPublished: false,
      publishedSeating: [],
      storytellerCharacters: [],
      publicDead: [],
    });
  });

  it('in autoplay, starts with nothing dropped, nobody dead last night, the day open and nobody away', () => {
    expect(newAutoplay()).toMatchObject({ dropped: [], lastNight: [], dayClosed: false, awayTonight: [] });
  });
});

describe('moments', () => {
  it('run night 0, day 1, night 1, day 2', () => {
    const order = [
      { kind: 'night', n: 0 },
      { kind: 'day', n: 1 },
      { kind: 'night', n: 1 },
      { kind: 'day', n: 2 },
    ] as const;
    expect(order.map(momentOrder)).toEqual([0, 1, 2, 3]);
  });

  it("are the phase's own, or once the game is over, its last event's", () => {
    const events = [{ at: { kind: 'night', n: 1 } }, { at: { kind: 'day', n: 2 } }] as never;
    expect(phaseMoment({ phase: { kind: 'night', n: 3 } as never, events: [] })).toEqual({ kind: 'night', n: 3 });
    expect(phaseMoment({ phase: { kind: 'ended' } as never, events })).toEqual({ kind: 'day', n: 2 });
    expect(phaseMoment({ phase: { kind: 'ended' } as never, events: [] })).toEqual(SETUP_MOMENT);
    expect(phaseMoment({ phase: { kind: 'setup' } as never, events })).toEqual(SETUP_MOMENT);
  });
});

describe('dispatch', () => {
  const inputs = { now: 0, seed: 1 };

  it("refuses a player's request from nobody, or from someone not in the game", () => {
    const g = seated(['ann', 'bo', 'cy', 'di', 'ed']);
    const ready = { type: 'claim_storyteller' } as const;
    expect(dispatch(g.state, null, ready, inputs)).toEqual({ ok: false, error: 'Unknown player.' });
    expect(dispatch(g.state, pid('zz'), ready, inputs)).toEqual({ ok: false, error: 'Unknown player.' });
  });

  it('counts each change it makes', () => {
    const g = seated(['ann', 'bo', 'cy', 'di', 'ed']);
    const res = dispatch(g.state, ST, { type: 'randomise_seating' }, inputs);
    expect(res.ok && res.state.seq).toBe(g.state.seq + 1);
  });

  it('a log that no longer replays is an error', () => {
    const log = [{ actor: 'zz' as PlayerId, command: { type: 'open_setup' } as never, ...inputs }];
    expect(() => replay('ABCD', 0, log)).toThrow('Replay failed: Unknown player.');
  });
});
