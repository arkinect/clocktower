// The Night tab: opening and closing the night, and who has sent their choice.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActionSpec, SubmissionRow, type StorytellerView } from '@ct/protocol';
import { console_, player } from '../views';

const ack = vi.hoisted(() => ({ ok: true as boolean }));
const run = vi.hoisted(() => vi.fn(async () => ({ ...ack })));
vi.mock('../../src/app/store', () => ({
  useCommand: () => ({ run, pending: false }),
  useNames: () => ({ players: { aaaaaaaaaaaaaaaa: 'Ann', bbbbbbbbbbbbbbbb: 'Bo' }, roles: { imp: 'Imp' } }),
}));

import { Night } from '../../src/storyteller/Night';

const ANN = 'aaaaaaaaaaaaaaaa';
const BO = 'bbbbbbbbbbbbbbbb';
const spec = ActionSpec.parse({
  key: 'k',
  roleId: null,
  title: 'Imp',
  prompt: 'Choose a player.',
  fields: [{ kind: 'player', label: 'Player', options: [ANN, BO] }],
  distinct: false,
  allowDecline: false,
});
const row = (over: Record<string, unknown>): SubmissionRow =>
  SubmissionRow.parse({
    playerId: ANN,
    wakes: [],
    specs: [],
    expected: true,
    submitted: false,
    byStoryteller: false,
    submission: null,
    ...over,
  });
const view = (stage: 'briefing' | 'collecting' | 'review', board: SubmissionRow[], deadline: number | null = null) =>
  ({
    ...console_({ kind: 'night', n: 2, stage, deadline }, [
      player({ id: ANN, name: 'Ann', seat: 0, character: 'imp' }),
      player({ id: BO, name: 'Bo', seat: 1, alive: false }),
    ]),
    board,
    serverNow: Date.now(),
  }) as StorytellerView;

const item = (name: RegExp) =>
  screen.getAllByRole('listitem').find((li) => name.test(li.textContent ?? '')) as HTMLElement;

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  run.mockClear();
  ack.ok = true;
  vi.useRealTimers();
});

describe('the Night tab', () => {
  it('says so when there is no night', () => {
    render(<Night view={console_({ kind: 'day' })} />);
    expect(screen.getByText('There is no night under way.')).toBeTruthy();
  });

  it('opens the night from the briefing', async () => {
    render(<Night view={view('briefing', [])} />);
    expect(screen.getByRole('heading', { name: 'Night 2' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close the night' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Open the night' }));
    expect(run).toHaveBeenCalledWith({ type: 'open_collecting' });
    expect(screen.getByText('Nobody is seated.')).toBeTruthy();
  });

  it('closes once everyone expected has sent their choice, and not before unless forced', async () => {
    const waiting = [
      row({ playerId: ANN, specs: [spec], wakes: [{ roleId: 'imp', title: 'Imp' }] }),
      row({ playerId: BO, expected: false }),
    ];
    render(<Night view={view('collecting', waiting, Date.now() + 90_000)} />);
    expect(screen.getByRole('timer').textContent).toBe('1:30');
    expect(screen.getByRole('heading', { name: 'Submissions (1 waiting)' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Close the night' }) as HTMLButtonElement).disabled).toBe(true);
    // Forcing it takes a held press.
    await userEvent.click(screen.getByRole('button', { name: 'Force close' }));
    expect(run).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(run).toHaveBeenCalledWith({ type: 'close_collecting', force: true });
    await userEvent.click(screen.getByRole('button', { name: 'Add a minute' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'extend_countdown', seconds: 60 });
    cleanup();
    render(
      <Night
        view={view('collecting', [row({ submitted: true, specs: [spec] }), row({ playerId: BO, expected: false })])}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Force close' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Close the night' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'close_collecting' });
  });

  it('lists each player with what wakes them, and lets the Storyteller act for them', async () => {
    render(
      <Night
        view={view('collecting', [
          row({
            playerId: ANN,
            specs: [spec],
            wakes: [
              { roleId: 'imp', title: 'Imp' },
              { roleId: 'imp', title: 'Extra' },
            ],
          }),
          row({ playerId: BO, expected: false }),
        ])}
      />,
    );
    const ann = item(/^Ann/);
    expect(ann.textContent).toContain('Ann (Imp) Imp, Extra');
    expect(item(/^Bo/).textContent).toContain('(nothing to submit)');
    // Nothing to choose: no Submit for, but it can still be skipped.
    expect(within(item(/^Bo/)).queryByRole('button', { name: 'Submit for' })).toBeNull();
    await userEvent.click(within(item(/^Bo/)).getByRole('button', { name: 'Skip' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'mark_no_action', playerId: BO });

    await userEvent.click(within(ann).getByRole('button', { name: 'Submit for' }));
    const sheet = screen.getByRole('dialog', { name: 'Submit for Ann' });
    await userEvent.selectOptions(within(sheet).getByLabelText('Player'), BO);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Submit' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'submit_for', playerId: ANN, actions: { k: { values: [BO] } } });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the sheet open on a refusal, and Close shuts it', async () => {
    ack.ok = false;
    render(<Night view={view('collecting', [row({ specs: [spec] })])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Submit for' }));
    const sheet = screen.getByRole('dialog');
    expect((within(sheet).getByRole('button', { name: 'Submit' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.selectOptions(within(sheet).getByLabelText('Player'), ANN);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Submit' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a sent choice can be cleared, and says when the Storyteller entered it', async () => {
    render(<Night view={view('collecting', [row({ submitted: true, byStoryteller: true, specs: [spec] })])} />);
    expect(item(/^Ann/).textContent).toContain('(entered by you)');
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(run).toHaveBeenCalledWith({ type: 'clear_submission', playerId: ANN });
  });

  it('in review, the board is for reading only', () => {
    render(<Night view={view('review', [row({ specs: [spec] }), row({ playerId: BO, submitted: true })])} />);
    for (const name of ['Submit for', 'Skip', 'Clear', 'Open the night', 'Close the night', 'Add a minute']) {
      expect(screen.queryByRole('button', { name }), name).toBeNull();
    }
  });
});
