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
  const seating = () => within(screen.getByRole('heading', { name: 'Seating' }).parentElement as HTMLElement);

  it('lists the seats in order, then who has none, and gives one the last seat with +', async () => {
    render(<Setup view={grimoire({ players: three })} />);
    const seats = seating();
    expect(seats.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ann', 'Bo', 'Cy+']);
    await userEvent.click(seats.getByRole('button', { name: 'Seat Cy' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_seating', order: [ANN, BO, CY] });
  });

  it('moves a seat by dragging it, and a press that does not move is not a drag', () => {
    render(<Setup view={grimoire({ players: three.map((p, i) => ({ ...p, seat: i })) })} />);
    const rows = seating().getAllByRole('listitem') as HTMLElement[];
    // No layout in jsdom: each row is put 40px below the last, so the drag can tell where it is.
    rows.forEach((li, i) => {
      li.getBoundingClientRect = () => new DOMRect(0, i * 40, 300, 40);
    });
    const [ann, , cy] = rows as [HTMLElement, HTMLElement, HTMLElement];
    // Cy, dragged to the top, pushes the others down.
    fireEvent.mouseDown(cy, { button: 0, clientX: 10, clientY: 100 });
    fireEvent.mouseMove(document, { clientX: 10, clientY: 60 });
    fireEvent.mouseMove(document, { clientX: 10, clientY: 20 });
    fireEvent.mouseUp(document, { clientX: 10, clientY: 20 });
    // A drag blocks clicks for 50ms after it ends. The clock is fake here, so it is moved on, or the block outlives the
    // test and swallows the next one's clicks.
    act(() => vi.advanceTimersByTime(100));
    expect(run).toHaveBeenLastCalledWith({ type: 'set_seating', order: [CY, ANN, BO] });
    // The dropped order shows at once, before the table sends it back.
    expect(
      seating()
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Cy', 'Ann', 'Bo']);
    run.mockClear();
    fireEvent.mouseDown(ann, { button: 0, clientX: 10, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 11, clientY: 21 });
    fireEvent.mouseUp(document, { clientX: 11, clientY: 21 });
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
