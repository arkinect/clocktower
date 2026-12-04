import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionField, ActionSpec, Choice } from '@ct/protocol';
import { Picker, choiceComplete, optionText, type Names } from '../../src/ui/Picker';

afterEach(cleanup);

const names: Names = { players: { a: 'Ann', b: 'Bo', c: 'Cy' }, roles: { imp: 'Imp', monk: 'Monk' } };
const players: ActionField = { kind: 'player', label: 'First', options: ['a', 'b', 'c'] };
const roles: ActionField = { kind: 'role', label: 'A role', options: ['imp', 'monk'] };
const answers: ActionField = {
  kind: 'option',
  label: 'Answer',
  options: ['live', 'die'],
  labels: { live: 'Live', die: 'Die' },
};

const spec = (over: Partial<ActionSpec>): ActionSpec => ({
  key: 'k',
  roleId: null,
  title: 'T',
  prompt: 'Choose',
  fields: [players],
  distinct: false,
  allowDecline: false,
  ...over,
});

function Harness({ s, spy, dead }: { s: ActionSpec; spy: (v: Record<string, Choice>) => void; dead?: Set<string> }) {
  const [value, setValue] = useState<Record<string, Choice>>({});
  return (
    <Picker
      specs={[s]}
      names={names}
      value={value}
      dead={dead}
      onChange={(v) => {
        setValue(v);
        spy(v);
      }}
    />
  );
}

describe('the picker', () => {
  it('player fields show names and return ids', async () => {
    const spy = vi.fn();
    render(<Harness s={spec({})} spy={spy} dead={new Set(['b'])} />);
    expect(screen.getByRole('option', { name: 'Bo (dead)' })).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText('First'), 'c');
    expect(spy).toHaveBeenLastCalledWith({ k: { values: ['c'] } });
  });

  it('role fields show role names', async () => {
    const spy = vi.fn();
    render(<Harness s={spec({ fields: [roles] })} spy={spy} />);
    await userEvent.selectOptions(screen.getByLabelText('A role'), 'Monk');
    expect(spy).toHaveBeenLastCalledWith({ k: { values: ['monk'] } });
  });

  it('option fields are buttons with labels, keyboard reachable', async () => {
    const spy = vi.fn();
    render(<Harness s={spec({ fields: [answers] })} spy={spy} />);
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(spy).toHaveBeenLastCalledWith({ k: { values: ['live'] } });
    expect(screen.getByRole('button', { name: 'Live' }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Die' }));
    expect(spy).toHaveBeenLastCalledWith({ k: { values: ['die'] } });
  });

  it('distinct disables what another field has taken, and never a field’s own pick', async () => {
    const second = { ...players, label: 'Second' };
    render(<Harness s={spec({ fields: [players, second], distinct: true })} spy={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText('First'), 'a');
    const option = (label: string, v: string) =>
      screen.getByLabelText(label).querySelector(`option[value="${v}"]`) as HTMLOptionElement;
    expect(option('Second', 'a').disabled).toBe(true);
    expect(option('First', 'a').disabled).toBe(false);
  });

  it('without distinct, two fields may name the same player, and each is filled on its own', async () => {
    const spy = vi.fn();
    const second = { ...players, label: 'Second' };
    render(<Harness s={spec({ fields: [players, second] })} spy={spy} />);
    await userEvent.selectOptions(screen.getByLabelText('Second'), 'a');
    expect(spy).toHaveBeenLastCalledWith({ k: { values: ['', 'a'] } });
    const again = screen.getByLabelText('First').querySelector('option[value="a"]') as HTMLOptionElement;
    expect(again.disabled).toBe(false);
  });

  it('heads the fields with the prompt, or names them by the title when there is none', () => {
    render(<Harness s={spec({})} spy={vi.fn()} />);
    expect(screen.getByRole('group').querySelector('legend')?.textContent).toBe('Choose');
    cleanup();
    render(<Harness s={spec({ prompt: '', title: 'Cannibal' })} spy={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Cannibal' }).querySelector('legend')).toBeNull();
  });

  it('decline clears the picks and uses the label the server sent', async () => {
    const spy = vi.fn();
    render(<Harness s={spec({ allowDecline: true, declineLabel: 'Not tonight' })} spy={spy} />);
    await userEvent.selectOptions(screen.getByLabelText('First'), 'a');
    await userEvent.click(screen.getByLabelText('Not tonight'));
    expect(spy).toHaveBeenLastCalledWith({ k: { decline: true, values: [] } });
    await userEvent.click(screen.getByLabelText('Not tonight'));
    expect(spy).toHaveBeenLastCalledWith({ k: { values: [] } });
  });

  it('no decline box without allowDecline', () => {
    render(<Harness s={spec({})} spy={vi.fn()} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  describe('rows', () => {
    const player = { ...players, label: 'Player' };
    const role = { ...roles, label: 'Character' };
    const rows = spec({ fields: [player, role], maxRows: 2, distinct: true });

    it('a new row appears once the last is filled in, up to maxRows', async () => {
      const spy = vi.fn();
      render(<Harness s={rows} spy={spy} />);
      expect(screen.queryByLabelText('Player 2')).toBeNull();
      expect(screen.getByText('1 of 2')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText('Player 1'), 'a');
      expect((screen.getByLabelText('Player 1') as HTMLSelectElement).value).toBe('a');
      // A row half filled in can be removed already.
      expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
      expect(spy).toHaveBeenLastCalledWith({ k: { values: ['a', ''] } });
      expect(screen.queryByLabelText('Player 2')).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText('Character 1'), 'imp');
      await userEvent.selectOptions(screen.getByLabelText('Player 2'), 'b');
      await userEvent.selectOptions(screen.getByLabelText('Character 2'), 'monk');
      expect(spy).toHaveBeenLastCalledWith({ k: { values: ['a', 'imp', 'b', 'monk'] } });
      expect(screen.queryByLabelText('Player 3')).toBeNull();
      expect(screen.getByText('2 of 2')).toBeTruthy();
      // A character may be named in two rows; only players are kept apart. A row's own player is not greyed.
      const option = (label: string, v: string) =>
        screen.getByLabelText(label).querySelector(`option[value="${v}"]`) as HTMLOptionElement;
      expect(option('Character 2', 'imp').disabled).toBe(false);
      expect(option('Player 2', 'b').disabled).toBe(false);
      // Removing the first row keeps the second.
      await userEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0] as HTMLElement);
      expect(spy).toHaveBeenLastCalledWith({ k: { values: ['b', 'monk'] } });
    });

    it('without distinct, a player may be in two rows', async () => {
      render(<Harness s={{ ...rows, distinct: false }} spy={vi.fn()} />);
      await userEvent.selectOptions(screen.getByLabelText('Player 1'), 'a');
      await userEvent.selectOptions(screen.getByLabelText('Character 1'), 'imp');
      const option = screen.getByLabelText('Player 2').querySelector('option[value="a"]') as HTMLOptionElement;
      expect(option.disabled).toBe(false);
    });

    it('a player in another row is greyed out, and Remove takes a row away', async () => {
      const spy = vi.fn();
      render(<Harness s={rows} spy={spy} />);
      await userEvent.selectOptions(screen.getByLabelText('Player 1'), 'a');
      await userEvent.selectOptions(screen.getByLabelText('Character 1'), 'imp');
      const taken = screen.getByLabelText('Player 2').querySelector('option[value="a"]') as HTMLOptionElement;
      expect(taken.disabled).toBe(true);
      await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
      expect(spy).toHaveBeenLastCalledWith({ k: { values: [] } });
      expect(screen.getByLabelText('Player 1')).toBeTruthy();
    });
  });
});

describe('modes', () => {
  const player = { ...players, label: 'Player' };
  const either = spec({
    fields: [player],
    distinct: true,
    allowDecline: true,
    declineLabel: 'No one',
    modes: [
      { id: 'curse', label: 'Curse', maxRows: 2 },
      { id: 'kill', label: 'Kill' },
    ],
  });
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

  it('starts on the first, and each has its own number of rows', async () => {
    const spy = vi.fn();
    render(<Harness s={either} spy={spy} />);
    expect(pressed('Curse')).toBe('true');
    await userEvent.selectOptions(screen.getByLabelText('Player 1'), 'a');
    await userEvent.selectOptions(screen.getByLabelText('Player 2'), 'b');
    expect(spy).toHaveBeenLastCalledWith({ k: { mode: 'curse', values: ['a', 'b'] } });
    await userEvent.click(screen.getByRole('button', { name: 'Kill' }));
    expect(spy).toHaveBeenLastCalledWith({ k: { mode: 'kill', values: ['a'] } });
    await userEvent.selectOptions(screen.getByLabelText('Player'), 'c');
    expect(spy).toHaveBeenLastCalledWith({ k: { mode: 'kill', values: ['c'] } });
  });

  it('declining leaves no mode, and picking one again takes the decline back', async () => {
    const spy = vi.fn();
    render(<Harness s={either} spy={spy} />);
    await userEvent.selectOptions(screen.getByLabelText('Player 1'), 'a');
    await userEvent.click(screen.getByLabelText('No one'));
    expect(spy).toHaveBeenLastCalledWith({ k: { decline: true, values: [] } });
    expect((screen.getByLabelText('Player 1') as HTMLSelectElement).value).toBe('');
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect([pressed('Curse'), pressed('Kill')]).toEqual(['false', 'false']);
    await userEvent.click(screen.getByRole('button', { name: 'Kill' }));
    expect(spy).toHaveBeenLastCalledWith({ k: { mode: 'kill', values: [] } });
  });

  it('keeps the whole rows that fit a mode switched to', async () => {
    const pair = spec({
      fields: [
        { ...players, label: 'Player' },
        { ...roles, label: 'Character' },
      ],
      modes: [
        { id: 'many', label: 'Many', maxRows: 2 },
        { id: 'one', label: 'One' },
      ],
    });
    const spy = vi.fn();
    render(<Harness s={pair} spy={spy} />);
    await userEvent.selectOptions(screen.getByLabelText('Player 1'), 'a');
    await userEvent.selectOptions(screen.getByLabelText('Character 1'), 'imp');
    await userEvent.selectOptions(screen.getByLabelText('Player 2'), 'b');
    await userEvent.click(screen.getByRole('button', { name: 'One' }));
    expect(spy).toHaveBeenLastCalledWith({ k: { mode: 'one', values: ['a', 'imp'] } });
  });

  it('a choice is complete for its own mode', () => {
    expect(choiceComplete(either, { values: ['a'] })).toBe(false);
    expect(choiceComplete(either, { mode: 'curse', values: ['a', 'b'] })).toBe(true);
    expect(choiceComplete(either, { mode: 'kill', values: ['a'] })).toBe(true);
    expect(choiceComplete(either, { mode: 'kill', values: ['a', 'b'] })).toBe(false);
    expect(choiceComplete(either, { mode: 'kill', values: [] })).toBe(false);
    expect(choiceComplete(either, { decline: true, values: [] })).toBe(true);
  });
});

describe('choiceComplete', () => {
  const two = spec({ fields: [players, roles], distinct: true });

  it('needs every field', () => {
    expect(choiceComplete(two, undefined)).toBe(false);
    expect(choiceComplete(two, { values: ['a', ''] })).toBe(false);
    expect(choiceComplete(two, { values: ['a'] })).toBe(false);
    expect(choiceComplete(two, { values: ['a', 'imp'] })).toBe(true);
  });

  it('checks distinct and decline', () => {
    const dup = spec({ fields: [players, players], distinct: true });
    expect(choiceComplete(dup, { values: ['a', 'a'] })).toBe(false);
    expect(choiceComplete({ ...dup, distinct: false }, { values: ['a', 'a'] })).toBe(true);
    expect(choiceComplete(dup, { values: [], decline: true })).toBe(false);
    expect(choiceComplete({ ...dup, allowDecline: true }, { values: [], decline: true })).toBe(true);
  });

  it('rows: one to maxRows whole rows, with distinct players across them', () => {
    const rows = spec({ fields: [players, roles], maxRows: 2, distinct: true });
    expect(choiceComplete(rows, { values: [] })).toBe(false);
    expect(choiceComplete(rows, { values: ['a'] })).toBe(false);
    expect(choiceComplete(rows, { values: ['a', ''] })).toBe(false);
    expect(choiceComplete(rows, { values: ['a', 'imp'] })).toBe(true);
    expect(choiceComplete(rows, { values: ['a', 'imp', 'b', 'imp'] })).toBe(true);
    expect(choiceComplete(rows, { values: ['a', 'imp', 'a', 'monk'] })).toBe(false);
    expect(choiceComplete(rows, { values: ['a', 'imp', 'b', 'imp', 'c', 'imp'] })).toBe(false);
  });

  it('falls back to ids for unknown options', () => {
    expect(optionText(players, 'zz', names)).toBe('zz');
    expect(optionText(roles, 'zz', names)).toBe('zz');
    expect(optionText(answers, 'zz', names)).toBe('zz');
    expect(optionText({ kind: 'option', label: 'Bare', options: ['yes'] }, 'yes', names)).toBe('yes');
  });
});
