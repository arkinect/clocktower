// The Setup tab as a whole: the checklist that starts the game, seating, characters, bluffs and the script.
// Its parts with rules of their own (the type counts, settings, fields) are in setup.test.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ANN, BO, grimoire, player } from '../views';

const run = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const catalog = vi.hoisted(() => [
  { roleId: 'empath', name: 'Empath', type: 'townsfolk', abilityText: 'Learns.' },
  { roleId: 'chef', name: 'Chef', type: 'townsfolk', abilityText: 'Cooks.' },
  { roleId: 'imp', name: 'Imp', type: 'demon', abilityText: 'Kills.' },
  { roleId: 'sage', name: 'Sage', type: 'fabled', abilityText: 'Helps.' },
]);
vi.mock('../../src/app/store', () => ({
  useCommand: () => ({ run, pending: false }),
  useGame: () => ({ catalog, jinxes: [] }),
  useNames: () => ({
    players: { [ANN]: 'Ann', [BO]: 'Bo' },
    roles: { empath: 'Empath', chef: 'Chef', imp: 'Imp', sage: 'Sage' },
  }),
}));

import { Setup } from '../../src/storyteller/Setup';

const CY = 'cccccccccccccccc';
const three = [
  player({ id: ANN, name: 'Ann', seat: 0 }),
  player({ id: BO, name: 'Bo', seat: 1 }),
  player({ id: CY, name: 'Cy', seat: null }),
];
const hold = () => act(() => vi.advanceTimersByTimeAsync(3000));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  run.mockClear();
  vi.useRealTimers();
});

describe('the checklist', () => {
  it('marks each item done, missing or a warning, and Night 0 waits for every blocking one unless forced', async () => {
    render(
      <Setup
        view={grimoire({
          setup: {
            checklist: [
              { id: 'a', label: 'Seats published', done: true, blocking: true },
              { id: 'b', label: 'Characters dealt', done: false, blocking: true },
              { id: 'c', label: 'Bluffs chosen', done: false, blocking: false },
            ],
            warnings: ['Two Demons in play'],
          },
        })}
      />,
    );
    const items = within(screen.getByRole('heading', { name: 'Before Night 0' }).parentElement as HTMLElement)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(items).toEqual(['✓ Seats published', '✗ Characters dealt', '⚠ Bluffs chosen', '⚠ Two Demons in play']);
    expect((screen.getByRole('button', { name: 'Begin Night 0' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText('The game is running. Changes here apply at once.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Force start' }));
    await hold();
    expect(run).toHaveBeenCalledWith({ type: 'begin_first_night', force: true });
  });

  it('with nothing blocking, begins Night 0 on a held press', async () => {
    render(
      <Setup view={grimoire({ setup: { checklist: [{ id: 'c', label: 'Bluffs', done: false, blocking: false }] } })} />,
    );
    expect(screen.queryByRole('button', { name: 'Force start' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Begin Night 0' }));
    await hold();
    expect(run).toHaveBeenCalledWith({ type: 'begin_first_night' });
  });

  it('in the lobby, moves on to setup and offers autoplay; while the game runs, warns that changes apply at once and locks it', async () => {
    render(<Setup view={grimoire({ phase: { kind: 'lobby' } })} />);
    expect(screen.queryByRole('button', { name: 'Begin Night 0' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Continue to setup' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'open_setup' });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Steward' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'choose_autoplay' });
    expect(screen.queryByText('The game is running. Changes here apply at once.')).toBeNull();
    cleanup();
    render(<Setup view={grimoire({ phase: { kind: 'day', n: 1 } })} />);
    expect(screen.getByText('The game is running. Changes here apply at once.')).toBeTruthy();
    const box = screen.getByRole('checkbox', { name: 'Steward' }) as HTMLInputElement;
    expect([box.checked, box.disabled]).toEqual([false, true]);
    expect(screen.queryByRole('button', { name: 'Continue to setup' })).toBeNull();
  });
});

describe('seating', () => {
  it('moves a player up or down, or by dragging, and names who has no seat', async () => {
    render(<Setup view={grimoire({ players: three })} />);
    const seats = within(screen.getByRole('heading', { name: 'Seating' }).parentElement as HTMLElement);
    expect(seats.getAllByRole('listitem').map((li) => li.textContent?.replace(/[↑↓]/g, ''))).toEqual([
      '1. Ann',
      '2. Bo',
    ]);
    expect(screen.getByText('Not seated: Cy')).toBeTruthy();
    expect((seats.getByRole('button', { name: 'Move Ann up' }) as HTMLButtonElement).disabled).toBe(true);
    expect((seats.getByRole('button', { name: 'Move Bo down' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(seats.getByRole('button', { name: 'Move Bo up' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_seating', order: [BO, ANN] });
    run.mockClear();
    await userEvent.click(seats.getByRole('button', { name: 'Move Ann down' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_seating', order: [BO, ANN] });
    cleanup();
    render(<Setup view={grimoire({ players: three.map((p, i) => ({ ...p, seat: i })) })} />);
    const [ann, bo, cy] = screen.getAllByRole('listitem').filter((li) => li.draggable) as HTMLElement[];
    run.mockClear();
    // Cy, dragged to the top, pushes the others down.
    fireEvent.dragStart(cy as HTMLElement);
    fireEvent.drop(ann as HTMLElement);
    expect(run).toHaveBeenLastCalledWith({ type: 'set_seating', order: [CY, ANN, BO] });
    // Dropped where it started: nothing to send.
    run.mockClear();
    fireEvent.dragStart(ann as HTMLElement);
    fireEvent.drop(ann as HTMLElement);
    fireEvent.drop(bo as HTMLElement);
    expect(run).not.toHaveBeenCalled();
  });

  it('randomises, and publishes the seats to phones, or republishes them', async () => {
    render(<Setup view={grimoire({ players: three })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Randomise' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'randomise_seating' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish to phones' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'publish_seating' });
    cleanup();
    render(<Setup view={grimoire({ players: three, seatingPublished: true })} />);
    expect(screen.getByRole('button', { name: 'Republish' })).toBeTruthy();
  });
});

describe('characters and bluffs', () => {
  it('assigns a character to each seated player, grouped by type, and suggests a set', async () => {
    render(<Setup view={grimoire({ players: three, script: ['empath', 'imp'] })} />);
    const select = screen.getByRole('combobox', { name: 'Character for Ann' }) as HTMLSelectElement;
    expect([...select.querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Townsfolk', 'Demons']);
    await userEvent.selectOptions(select, 'imp');
    expect(run).toHaveBeenLastCalledWith({ type: 'assign_character', playerId: ANN, roleId: 'imp' });
    await userEvent.selectOptions(select, '');
    expect(run).toHaveBeenLastCalledWith({ type: 'assign_character', playerId: ANN, roleId: null });
    expect(screen.queryByRole('combobox', { name: 'Character for Cy' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Suggest characters' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'suggest_distribution' });
    cleanup();
    render(<Setup view={grimoire()} />);
    expect(screen.getByText('Seat the players first.')).toBeTruthy();
  });

  it('asks a Drunk-like character what they believe', async () => {
    render(
      <Setup
        view={grimoire({
          players: three,
          script: ['empath', 'chef'],
          setup: { believedOptions: { [ANN]: ['empath', 'chef'] } },
        })}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('Ann believes they are'), 'chef');
    expect(run).toHaveBeenLastCalledWith({ type: 'set_believed', playerId: ANN, roleId: 'chef' });
    expect(screen.queryByLabelText('Bo believes they are')).toBeNull();
  });

  it('sets each of the three bluffs on its own, keeping the others, and suggests three', async () => {
    render(<Setup view={grimoire({ setup: { bluffs: ['empath'], bluffCandidates: ['chef', 'imp'] } })} />);
    const first = screen.getByLabelText('Bluff 1') as HTMLSelectElement;
    // A bluff already chosen stays on offer in its own place.
    expect([...first.options].map((o) => o.value)).toEqual(['', 'empath', 'chef', 'imp']);
    expect(first.value).toBe('empath');
    await userEvent.selectOptions(screen.getByLabelText('Bluff 3'), 'chef');
    expect(run).toHaveBeenLastCalledWith({ type: 'set_bluffs', roleIds: ['empath', 'chef'] });
    await userEvent.selectOptions(first, '');
    expect(run).toHaveBeenLastCalledWith({ type: 'set_bluffs', roleIds: [] });
    await userEvent.click(screen.getByRole('button', { name: 'Suggest bluffs' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'suggest_bluffs' });
  });

  it('shows setup choices not tied to a player under Character setup, and a typed one is sent trimmed when left', async () => {
    const text = {
      abilityId: 'a1',
      field: 'word',
      title: 'Mezepheles word',
      kind: 'text' as const,
      options: [],
      value: null,
      suggestible: false,
    };
    const row = { ...text, field: 'minion', title: 'Who babysits', row: { playerId: ANN, label: 'babysits' } };
    render(<Setup view={grimoire({ setup: { fields: [text, row] } })} />);
    const section = within(screen.getByRole('heading', { name: 'Character setup' }).parentElement as HTMLElement);
    expect(section.queryByText('Who babysits')).toBeNull();
    const input = screen.getByRole('textbox', { name: 'Mezepheles word' });
    await userEvent.type(input, '  tomato ');
    fireEvent.blur(input);
    expect(run).toHaveBeenLastCalledWith({ type: 'set_setup_field', abilityId: 'a1', field: 'word', value: 'tomato' });
    await userEvent.clear(input);
    fireEvent.blur(input);
    expect(run).toHaveBeenLastCalledWith({ type: 'set_setup_field', abilityId: 'a1', field: 'word', value: null });
    cleanup();
    render(<Setup view={grimoire()} />);
    expect(screen.queryByRole('heading', { name: 'Character setup' })).toBeNull();
  });
});

describe('the script', () => {
  it('adds and removes roles one at a time, all at once, or none', async () => {
    render(<Setup view={grimoire({ script: ['empath'] })} />);
    expect(screen.getByRole('heading', { name: 'Script (1 roles)' })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'Empath' }) as HTMLInputElement).checked).toBe(true);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Chef' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_script', roleIds: ['empath', 'chef'] });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Empath' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_script', roleIds: [] });
    await userEvent.click(screen.getByRole('button', { name: 'All roles' }));
    // Fabled are the Storyteller's, not the script's.
    expect(run).toHaveBeenLastCalledWith({ type: 'set_script', roleIds: ['empath', 'chef', 'imp'] });
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_script', roleIds: [] });
    expect(screen.queryByRole('heading', { name: 'Outsiders' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Loric' })).toBeNull();
  });

  it('puts a Fabled on the table, or takes it off', async () => {
    render(<Setup view={grimoire()} />);
    expect(screen.getByRole('heading', { name: 'Fabled' })).toBeTruthy();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sage' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_storyteller_characters', roleIds: ['sage'] });
    cleanup();
    render(<Setup view={grimoire({ setup: { storytellerCharacters: ['sage'] } })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sage' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_storyteller_characters', roleIds: [] });
  });
});
