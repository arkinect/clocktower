// The words a picker shows, and what is left when they are taken away.
import { describe, expect, it } from 'vitest';
import type { ActionSpec } from '@ct/protocol';
import { bareSpec, noLegalChoice, NO_LEGAL_CHOICE, plainLabel } from '../../src/night/info';

const player = (options: string[] = ['a', 'b']) => ({ kind: 'player' as const, options });
const role = (options: string[] = ['imp']) => ({ kind: 'role' as const, options });

describe('plain labels', () => {
  it('name a field by its kind, numbered only among several of that kind', () => {
    const fields = [player(), role(), player()];
    expect(fields.map((_, i) => plainLabel(fields, i))).toEqual(['Player 1', 'Character', 'Player 2']);
    expect(plainLabel([{ kind: 'option' }], 0)).toBe('Choice');
  });
});

describe('no legal choice', () => {
  it('when a field offers nothing, or there are too few players to choose different ones', () => {
    expect(noLegalChoice([player(), role()], true)).toBe(false);
    expect(noLegalChoice([player([]), role()], false)).toBe(true);
    expect(noLegalChoice([player(['a']), player(['a'])], true)).toBe(true);
    expect(noLegalChoice([player(['a']), player(['a'])], false)).toBe(false);
    // Exactly enough players is enough.
    expect(noLegalChoice([player(['a', 'b']), player(['a', 'b'])], true)).toBe(false);
    // Only player fields need different players: two character fields may name the same character.
    expect(noLegalChoice([player(['a']), role(['imp']), role(['imp'])], true)).toBe(false);
  });
});

describe('a bare picker', () => {
  const spec: ActionSpec = {
    key: 'k',
    roleId: 'empath' as never,
    title: 'Empath',
    prompt: 'Choose two players.',
    fields: [
      { kind: 'player', label: 'First', options: ['a'] },
      { kind: 'player', label: 'Second', options: ['a'] },
    ],
    distinct: true,
    allowDecline: true,
    declineLabel: 'Not tonight',
    modes: [
      { id: 'one', label: 'Curse' },
      { id: 'two', label: 'Kill' },
    ],
  } as ActionSpec;

  it('loses its prompt, its labels and its decline label, and says when there is no legal choice', () => {
    expect(bareSpec(spec)).toEqual({
      key: 'k',
      roleId: 'empath',
      title: 'Empath',
      prompt: '',
      fields: [
        { kind: 'player', label: 'Player 1', options: ['a'] },
        { kind: 'player', label: 'Player 2', options: ['a'] },
      ],
      distinct: true,
      allowDecline: true,
      declineLabel: NO_LEGAL_CHOICE,
      modes: [
        { id: 'one', label: 'Choice 1' },
        { id: 'two', label: 'Choice 2' },
      ],
    });
  });

  it('with a legal choice, no decline label at all; with none to begin with, none added', () => {
    const { modes: _m, ...noModes } = spec;
    const bare = bareSpec({ ...noModes, distinct: false } as ActionSpec);
    expect(bare).not.toHaveProperty('declineLabel');
    expect(bare).not.toHaveProperty('modes');
    const { declineLabel: _d, ...plain } = spec;
    expect(bareSpec(plain as ActionSpec)).not.toHaveProperty('declineLabel');
  });
});
