// What a submitted choice must be, and the answer given for someone who gives none.
import { describe, expect, it } from 'vitest';
import type { ActionSpec } from '@ct/protocol';
import {
  actionSpecs,
  answerAtRandom,
  expectedActors,
  resolveNight,
  validateChoice,
  wakingAbilities,
} from '../../src/night/wake';
import { pid } from '../helpers/game';
import { scene } from '../scenario';
import { makeRng } from '../../src/util/rng';

const spec = (o: Partial<ActionSpec> = {}): ActionSpec =>
  ({
    key: 'k',
    roleId: 'x',
    title: 'Pick',
    prompt: '',
    fields: [
      { kind: 'player', label: 'First', options: ['a', 'b'] },
      { kind: 'player', label: 'Second', options: ['a', 'b'] },
    ],
    distinct: true,
    allowDecline: false,
    ...o,
  }) as ActionSpec;

describe('a choice is checked', () => {
  it('each value must be one its field offers, and the message names that field', () => {
    expect(validateChoice(spec(), { values: ['a', 'b'] })).toBeNull();
    expect(validateChoice(spec(), { values: ['a', 'z'] })).toBe('Pick: "Second" is not a legal choice.');
  });

  it('different players when asked, but a character may repeat beside them', () => {
    expect(validateChoice(spec(), { values: ['a', 'a'] })).toBe('Pick: choose different players.');
    expect(validateChoice(spec({ distinct: false }), { values: ['a', 'a'] })).toBeNull();
    const withRoles = spec({
      fields: [
        { kind: 'player', label: 'P', options: ['imp'] },
        { kind: 'role', label: 'R', options: ['imp'] },
      ],
    });
    expect(validateChoice(withRoles, { values: ['imp', 'imp'] })).toBeNull();
  });
});

describe('an answer at random', () => {
  const rng = () => makeRng(7);

  it('names the mode it answers in', () => {
    const moded = spec({
      modes: [
        { id: 'one', label: 'One', maxRows: 1 },
        { id: 'two', label: 'Two' },
      ],
    } as Partial<ActionSpec>);
    const answer = answerAtRandom(moded, rng());
    expect(['one', 'two']).toContain(answer.mode);
  });

  it('declines when it may', () => {
    expect(answerAtRandom(spec({ allowDecline: true }), rng())).toEqual({ decline: true, values: [] });
  });

  it('picks different players when asked, the same one when not, and declines when nothing legal is left', () => {
    for (let seed = 0; seed < 20; seed++) {
      const [x, y] = answerAtRandom(spec(), makeRng(seed)).values;
      expect(x).not.toBe(y);
    }
    const one = (distinct: boolean) =>
      spec({
        distinct,
        fields: [
          { kind: 'player', label: 'A', options: ['a'] },
          { kind: 'player', label: 'B', options: ['a'] },
        ],
      });
    expect(answerAtRandom(one(false), rng())).toEqual({ values: ['a', 'a'] });
    expect(answerAtRandom(one(true), rng())).toEqual({ decline: true, values: [] });
  });

  it('two character fields may name the same character even when players must differ', () => {
    const s = spec({
      fields: [
        { kind: 'role', label: 'R1', options: ['imp'] },
        { kind: 'role', label: 'R2', options: ['imp'] },
      ],
    });
    expect(answerAtRandom(s, rng())).toEqual({ values: ['imp', 'imp'] });
  });
});

describe('who wakes', () => {
  const cast = { ann: 'imp', bo: 'ravenkeeper', cy: 'poisoner', di: 'mayor', ed: 'empath' };

  it('by night: those with a night ability, not a Ravenkeeper still alive nor a player whose ability is passive', () => {
    const s = scene(cast).start().dawn().dusk();
    const wakes = (id: string) => wakingAbilities(s.state, pid(id)).map((a) => a.roleId);
    expect(wakes('ann')).toEqual(['imp']);
    expect(wakes('ed')).toEqual(['empath']);
    expect(wakes('bo')).toEqual([]);
    expect(wakes('di')).toEqual([]);
    expect(expectedActors(s.state).sort()).toEqual([pid('ann'), pid('cy')].sort());
  });

  it('by day: nobody, and there is no night to resolve', () => {
    const s = scene(cast).start().dawn();
    expect(wakingAbilities(s.state, pid('ann'))).toEqual([]);
    expect(actionSpecs(s.state, pid('ann'))).toEqual([]);
    expect(expectedActors(s.state)).toEqual([]);
    expect(() => resolveNight(s.state)).toThrow('Not a night.');
  });

  it('the Storyteller may enter part of a choice for a player, and it stands as entered', () => {
    const s = scene(cast).start().dawn().dusk();
    s.g.st({ type: 'submit_for', playerId: pid('ann'), actions: {} });
    expect(s.state.phase.kind === 'night' && s.state.phase.submissions.get(pid('ann'))?.actions).toEqual({});
    // A player sending nothing at all is refused.
    expect(s.g.tryAs(pid('ann'), { type: 'submit_night', actions: {} }).ok).toBe(false);
  });
});
