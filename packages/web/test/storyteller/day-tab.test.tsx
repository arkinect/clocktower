// The Day tab, the parts day.test leaves: previews and their questions, statuses, Travellers, notes and prompts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DayActionSpec } from '@ct/protocol';
import { ANN, BO, condition, grimoire, player } from '../views';

const answer = vi.hoisted(() => ({ ok: true as boolean, data: undefined as unknown }));
const run = vi.hoisted(() => vi.fn(async () => ({ ...answer })));
const catalog = vi.hoisted(() => [
  { roleId: 'empath', name: 'Empath', type: 'townsfolk' },
  { roleId: 'beggar', name: 'Beggar', type: 'traveller' },
]);
vi.mock('../../src/app/store', () => ({
  useCommand: () => ({ run, pending: false }),
  useGame: () => ({ catalog, jinxes: [] }),
  useNames: () => ({ players: { [ANN]: 'Ann', [BO]: 'Bo' }, roles: { empath: 'Empath', beggar: 'Beggar' } }),
}));

import { Day, DayEvent, Status } from '../../src/storyteller/Day';

const CY = 'cccccccccccccccc';
const day = (over: Parameters<typeof grimoire>[0] = {}) =>
  grimoire({
    phase: { kind: 'day', n: 2 },
    players: [player({ id: ANN, name: 'Ann', seat: 0 }), player({ id: BO, name: 'Bo', seat: 1 })],
    ...over,
  });
const spec = (over: Record<string, unknown>) =>
  DayActionSpec.parse({
    key: 'k',
    roleId: null,
    title: 'Slayer (Ann)',
    prompt: 'Who did they shoot?',
    fields: [{ kind: 'player', label: 'Target', options: [ANN, BO] }],
    distinct: false,
    allowDecline: false,
    abilityId: 'a1',
    action: 'shoot',
    preview: true,
    recorded: null,
    neededTonight: false,
    ...over,
  });
/** What the server says a preview would do, with one question of its own. */
const preview = {
  summary: 'Bo would die.',
  decisions: [
    {
      key: { kind: 'mayor' },
      title: 'Mayor bounce',
      description: 'Who dies instead?',
      options: [
        { id: 'die', label: 'The Mayor' },
        { id: 'bo', label: 'Bo' },
      ],
      default: 'die',
      chosen: null,
    },
  ],
};

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  run.mockClear();
  Object.assign(answer, { ok: true, data: undefined });
  vi.useRealTimers();
});

describe('an event that happens now', () => {
  it('previews what a choice would do, takes the Storyteller’s answer to its question, and is used with it', async () => {
    answer.data = preview;
    render(<Day view={day({ dayActions: [spec({})] })} />);
    await userEvent.selectOptions(screen.getByLabelText('Slayer (Ann)'), BO);
    expect(run).toHaveBeenLastCalledWith({
      type: 'day_action',
      abilityId: 'a1',
      action: 'shoot',
      values: [BO],
      mode: 'preview',
    });
    expect(await screen.findByText('Bo would die.')).toBeTruthy();
    expect(screen.getByText('Who dies instead?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'The Mayor' }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Bo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(run).toHaveBeenLastCalledWith({
      type: 'day_action',
      abilityId: 'a1',
      action: 'shoot',
      values: [BO],
      mode: 'accept',
      decisions: [{ key: { kind: 'mayor' }, option: 'bo' }],
    });
    expect(screen.queryByText('Bo would die.')).toBeNull();
  });

  it('can be ruled to work or to fail instead', async () => {
    answer.data = { summary: 'Nothing happens.' };
    render(<Day view={day({ dayActions: [spec({})] })} />);
    await userEvent.selectOptions(screen.getByLabelText('Slayer (Ann)'), BO);
    await userEvent.click(await screen.findByRole('button', { name: 'Make it work' }));
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'force_success', values: [BO] }));
    await userEvent.selectOptions(screen.getByLabelText('Slayer (Ann)'), BO);
    await userEvent.click(await screen.findByRole('button', { name: 'Make it fail' }));
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'force_fail', values: [BO] }));
  });

  it('a refused preview shows nothing, a refused Use keeps the choice, and a used one is taken back by Use', async () => {
    answer.ok = false;
    render(<Day view={day({ dayActions: [spec({})] })} />);
    await userEvent.selectOptions(screen.getByLabelText('Slayer (Ann)'), BO);
    expect(screen.queryByText('Your ruling instead:')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect((screen.getByLabelText('Slayer (Ann)') as HTMLSelectElement).value).toBe(BO);
    cleanup();
    answer.ok = true;
    render(<Day view={day({ dayActions: [spec({ recorded: [BO] })] })} />);
    const use = screen.getByRole('button', { name: 'Use' });
    expect(use.getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Slayer (Ann)') as HTMLSelectElement).disabled).toBe(true);
    await userEvent.click(use);
    expect(run).toHaveBeenLastCalledWith({
      type: 'day_action',
      abilityId: 'a1',
      action: 'shoot',
      values: [],
      mode: 'accept',
    });
  });
});

describe('an event with several fields', () => {
  const two = spec({
    title: 'Two at once',
    fields: [
      { kind: 'player', label: 'First', options: [ANN, BO] },
      { kind: 'player', label: 'Second', options: [ANN, BO] },
    ],
  });

  it('needs every field, a preview before it is accepted, and sends the answers to the preview’s questions', async () => {
    answer.data = preview;
    render(<DayEvent view={day()} spec={two} />);
    const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
    expect(button('Preview').disabled).toBe(true);
    await userEvent.selectOptions(screen.getByLabelText('First'), ANN);
    await userEvent.selectOptions(screen.getByLabelText('Second'), BO);
    expect(button('Accept').disabled).toBe(true);
    await userEvent.click(button('Preview'));
    expect(await screen.findByText('Bo would die.')).toBeTruthy();
    await userEvent.click(button('Bo'));
    await userEvent.click(button('Accept'));
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mode: 'accept',
        values: [ANN, BO],
        decisions: [{ key: { kind: 'mayor' }, option: 'bo' }],
      }),
    );
    expect(screen.queryByText('Bo would die.')).toBeNull();
    expect((screen.getByLabelText('First') as HTMLSelectElement).value).toBe('');
    // The next use starts with no answers of its own.
    await userEvent.selectOptions(screen.getByLabelText('First'), BO);
    await userEvent.selectOptions(screen.getByLabelText('Second'), ANN);
    await userEvent.click(button('Preview'));
    await screen.findByText('Bo would die.');
    expect(button('The Mayor').getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(button('Accept'));
    expect(run).toHaveBeenLastCalledWith(expect.not.objectContaining({ decisions: expect.anything() as unknown }));
  });

  it('a changed choice drops the preview; forcing needs none', async () => {
    answer.data = preview;
    render(<DayEvent view={day()} spec={two} />);
    await userEvent.selectOptions(screen.getByLabelText('First'), ANN);
    await userEvent.selectOptions(screen.getByLabelText('Second'), BO);
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await screen.findByText('Bo would die.');
    await userEvent.selectOptions(screen.getByLabelText('Second'), ANN);
    expect(screen.queryByText('Bo would die.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Force it to work' }));
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'force_success', values: [ANN, ANN] }));
    // A ruling is final, as an accept is: the form starts again.
    expect((screen.getByLabelText('First') as HTMLSelectElement).value).toBe('');
    await userEvent.selectOptions(screen.getByLabelText('First'), BO);
    await userEvent.selectOptions(screen.getByLabelText('Second'), BO);
    await userEvent.click(screen.getByRole('button', { name: 'Force it to fail' }));
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'force_fail' }));
  });

  it('a refused accept keeps what was chosen', async () => {
    const plain = { ...two, preview: false };
    answer.ok = false;
    render(<DayEvent view={day()} spec={plain} />);
    await userEvent.selectOptions(screen.getByLabelText('First'), ANN);
    await userEvent.selectOptions(screen.getByLabelText('Second'), BO);
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect((screen.getByLabelText('First') as HTMLSelectElement).value).toBe(ANN);
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
  });
});

describe('an event recorded as rows', () => {
  it('changes one cell of a saved row and keeps the rest', async () => {
    const rows = spec({
      title: 'Juggler (Ann)',
      control: 'rows',
      preview: false,
      maxRows: 3,
      recorded: [ANN, 'empath', BO, 'beggar'],
      fields: [
        { kind: 'player', label: 'Player', options: [ANN, BO] },
        { kind: 'role', label: 'Character', options: ['empath', 'beggar'] },
      ],
    });
    render(<DayEvent view={day()} spec={rows} />);
    await userEvent.selectOptions(screen.getByLabelText('Character 2'), 'empath');
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ values: [ANN, 'empath', BO, 'empath'] }));
  });
});

describe('statuses', () => {
  it('shows impairment by its causes, a marker alone, and anything else with its source', () => {
    render(
      <Status
        player={player({
          causes: ['poisoned:Poisoner'],
          conditions: [
            condition({ id: 'c1', type: 'poisoned' }),
            condition({ id: 'c2', type: 'marker', label: 'Cursed', sourceLabel: 'Witch' }),
            condition({ id: 'c3', type: 'mad', label: 'mad', sourceLabel: 'Cerenovus' }),
          ],
        })}
      />,
    );
    const chips = [...document.querySelectorAll('span > span')].map((s) => s.textContent);
    expect(chips).toEqual(['Poisoned by the Poisoner', 'Cursed', 'mad (Cerenovus)']);
    cleanup();
    const { container } = render(<Status player={player({ conditions: [condition({ type: 'drunk' })] })} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('the rest of the day', () => {
  it('says so when it is not day', () => {
    render(<Day view={grimoire()} />);
    expect(screen.getByText('It is not day.')).toBeTruthy();
  });

  it('asks the Storyteller each prompt, with its options, and shows the day’s standing rules', async () => {
    render(
      <Day
        view={day({
          prompts: [
            {
              id: 'q1',
              title: 'Smite Bo?',
              description: 'The Prompter asks.',
              options: [
                { id: 'yes', label: 'Yes' },
                { id: 'no', label: 'No' },
              ],
            },
          ],
          dayNotices: ['Bo does not die if executed today.'],
        })}
      />,
    );
    expect(screen.getByText('The Prompter asks.')).toBeTruthy();
    expect(screen.getByText('Bo does not die if executed today.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(run).toHaveBeenCalledWith({ type: 'resolve_prompt', id: 'q1', option: 'yes' });
  });

  it('saves the notes when they are left changed, and not otherwise', () => {
    render(<Day view={day({ notes: 'Bo claimed Empath.' })} />);
    const notes = screen.getByLabelText('Notes') as HTMLTextAreaElement;
    fireEvent.blur(notes);
    expect(run).not.toHaveBeenCalled();
    fireEvent.change(notes, { target: { value: 'Bo claimed Chef.' } });
    fireEvent.blur(notes);
    expect(run).toHaveBeenCalledWith({ type: 'set_notes', text: 'Bo claimed Chef.' });
  });

  it('exiles or removes a Traveller in play, and brings a new one in, from those without a seat first', async () => {
    const players = [
      player({ id: ANN, name: 'Ann', seat: 0 }),
      player({ id: BO, name: 'Bo', seat: 1, character: 'beggar' }),
      player({ id: CY, name: 'Cy', seat: null }),
    ];
    render(<Day view={day({ players })} />);
    const section = within(screen.getByRole('heading', { name: 'Travellers' }).closest('section') as HTMLElement);
    expect(section.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Bo (Beggar)ExileCancelRemove']);
    await userEvent.click(section.getByRole('button', { name: 'Remove' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'remove_traveller', playerId: BO });
    await userEvent.click(section.getByRole('button', { name: 'Exile' }));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(run).toHaveBeenLastCalledWith({ type: 'exile_traveller', playerId: BO });

    const add = section.getByRole('button', { name: 'Add Traveller' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    const who = section.getByLabelText('New Traveller') as HTMLSelectElement;
    expect([...who.options].map((o) => o.text).filter(Boolean)).toContain('Cy');
    expect([...who.options].map((o) => o.text)).not.toContain('Ann');
    await userEvent.selectOptions(who, CY);
    expect(add.disabled).toBe(true);
    await userEvent.selectOptions(section.getByLabelText('Character'), 'beggar');
    await userEvent.selectOptions(section.getByLabelText('Alignment'), 'evil');
    await userEvent.click(add);
    expect(run).toHaveBeenLastCalledWith({ type: 'add_traveller', playerId: CY, roleId: 'beggar', alignment: 'evil' });
  });
});
