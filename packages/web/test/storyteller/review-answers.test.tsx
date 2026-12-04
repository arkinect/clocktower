// The Review tab, the parts review.test leaves: the answer a drunk or poisoned player is given, a written answer the
// night has moved under, publishing dawn, notices, and what Cancel puts back on a player's card.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReviewView, type StorytellerView } from '@ct/protocol';
import { ANN, BO, ability, grimoire, player } from '../views';

const run = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock('../../src/app/store', () => ({
  useCommand: () => ({ run, pending: false }),
  useGame: () => ({ catalog: [], jinxes: [] }),
  useNames: () => ({ players: { [ANN]: 'Ann', [BO]: 'Bo' }, roles: { empath: 'Empath' } }),
}));

import { Review } from '../../src/storyteller/Review';

const result = (over: Record<string, unknown> = {}) => ({
  key: 'r1',
  playerId: ANN,
  roleId: 'empath',
  title: 'Empath',
  truth: ['1'],
  suggested: ['2'],
  transformed: null,
  final: ['2'],
  impaired: true,
  causes: ['poisoned:Poisoner', 'drunk:Sailor'],
  overridden: false,
  staleOverride: false,
  alternatives: [['0'], ['1'], ['2']],
  confirmation: false,
  ...over,
});
const review = (over: Record<string, unknown> = {}) =>
  ReviewView.parse({
    actors: [],
    results: [],
    decisions: [],
    questions: [],
    notices: [],
    deaths: [],
    revived: [],
    malfunctions: [],
    malfunctionAdjust: { add: [], remove: [] },
    gameEnd: [],
    log: [],
    story: { kind: 'night', n: 2, deaths: [], revived: [], rows: [] },
    ...over,
  });
let game = 0;
/** Each view its own game code: open cards are remembered by game and night. */
const view = (over: Record<string, unknown> = {}, extra: Partial<StorytellerView> = {}) =>
  grimoire({
    code: `R${(game += 1)}`,
    phase: { kind: 'night', n: 2, stage: 'review' },
    players: [
      player({
        id: ANN,
        name: 'Ann',
        seat: 0,
        character: 'empath',
        abilities: [ability({ id: 'a3', roleId: 'empath' })],
      }),
      player({ id: BO, name: 'Bo', seat: 1 }),
    ],
    review: review(over),
    ...extra,
  });
const answer = () => screen.getByRole('combobox', { name: 'Answer for Empath' }) as HTMLSelectElement;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  run.mockClear();
  vi.useRealTimers();
});

describe('the answer a drunk or poisoned player is given', () => {
  it('heads the result with how they are impaired, and offers the suggestion first, then every other answer', async () => {
    render(<Review view={view({ results: [result()] })} />);
    const heading = screen.getByRole('heading', { name: /Empath/ });
    expect(heading.textContent).toBe('Ann Empath - poisoned, drunk');
    expect(heading.querySelector('[title]')?.getAttribute('title')).toBe(
      'Poisoned by the Poisoner, Drunk by the Sailor',
    );
    expect([...answer().options].map((o) => o.text)).toEqual(['2', '0', '1', 'Write an answer…']);
    await userEvent.selectOptions(answer(), '0');
    expect(run).toHaveBeenLastCalledWith({ type: 'override_result', resultKey: 'r1', lines: ['0'] });
  });

  it('marks the suggestion and a written answer once one is written, and goes back to the suggestion', async () => {
    render(<Review view={view({ results: [result({ overridden: true, final: ['Six'] })] })} />);
    expect([...answer().options].map((o) => o.text)).toEqual([
      '2 (suggestion)',
      '0',
      '1',
      'Six (your answer)',
      'Write an answer…',
    ]);
    expect(answer().selectedOptions[0]?.text).toBe('Six (your answer)');
    await userEvent.selectOptions(answer(), '2 (suggestion)');
    expect(run).toHaveBeenLastCalledWith({ type: 'override_result', resultKey: 'r1', lines: null });
  });

  it('a transformed answer is the suggestion', () => {
    render(<Review view={view({ results: [result({ transformed: ['Twisted 2'] })] })} />);
    expect(answer().options[0]?.text).toBe('Twisted 2');
  });

  it('writes an answer, one line per line, blank lines dropped, ten at most', async () => {
    render(<Review view={view({ results: [result()] })} />);
    await userEvent.selectOptions(answer(), 'Write an answer…');
    const field = screen.getByLabelText('One line per message line');
    expect((field as HTMLTextAreaElement).value).toBe('2');
    await userEvent.clear(field);
    await userEvent.type(field, '  first  {Enter}{Enter}second');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'override_result', resultKey: 'r1', lines: ['first', 'second'] });
    await userEvent.selectOptions(answer(), 'Write an answer…');
    await userEvent.clear(screen.getByLabelText('One line per message line'));
    await userEvent.type(
      screen.getByLabelText('One line per message line'),
      Array.from({ length: 12 }, (_, i) => `l${i}`).join('{Enter}'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(run).toHaveBeenLastCalledWith(
      expect.objectContaining({ lines: Array.from({ length: 10 }, (_, i) => `l${i}`) }),
    );
  });

  it('a written answer the night has moved under holds dawn back, until it is kept or dropped', async () => {
    render(<Review view={view({ results: [result({ overridden: true, staleOverride: true, final: ['Six'] })] })} />);
    expect(screen.getByText(/The night changed after you wrote this answer/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Publish dawn' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Keep this answer' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'override_result', resultKey: 'r1', lines: ['Six'] });
    await userEvent.click(screen.getByRole('button', { name: 'Use the suggestion' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'override_result', resultKey: 'r1', lines: null });
  });
});

describe('publishing', () => {
  it('publishes dawn, or reopens the night', async () => {
    render(<Review view={view()} />);
    expect(screen.queryByRole('button', { name: 'Force publish' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Publish dawn' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'publish_dawn' });
    await userEvent.click(screen.getByRole('button', { name: 'Reopen the night' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'reopen_collecting' });
  });

  it('held back by an unanswered question, can still be forced', async () => {
    const q = {
      key: 'a3:q',
      playerId: ANN,
      roleId: 'empath',
      spec: { key: 'a3:q', roleId: null, title: 'Q', prompt: 'P', fields: [], distinct: false, allowDecline: true },
      answered: false,
      answer: null,
    };
    render(<Review view={view({ questions: [q] })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Force publish' }));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(run).toHaveBeenLastCalledWith({ type: 'publish_dawn', force: true });
  });

  it('says so when there is nothing to review', () => {
    render(<Review view={grimoire({ phase: { kind: 'night', n: 2, stage: 'collecting' } })} />);
    expect(screen.getByText('There is no night to review yet.')).toBeTruthy();
  });

  it('lists the notices going out, each title ending as a sentence', () => {
    render(
      <Review
        view={view({
          notices: [
            { playerId: ANN, title: 'You are now the Imp', lines: ['Kill tomorrow.'] },
            { playerId: BO, title: 'Damsel?', lines: [] },
          ],
        })}
      />,
    );
    const notices = within(screen.getByRole('heading', { name: 'Notices' }).closest('section') as HTMLElement);
    expect(notices.getAllByText(/./, { selector: 'p' }).map((p) => p.textContent)).toEqual([
      'Ann: You are now the Imp. Kill tomorrow.',
      'Bo: Damsel? ',
    ]);
  });
});

describe("a player's card", () => {
  it('shows what their abilities did tonight, and whether they worked', async () => {
    const actors = [
      {
        slot: 'Empath',
        playerId: ANN,
        roleId: 'empath',
        input: 'none',
        impaired: true,
        causes: ['drunk:Sailor'],
        outcome: 'learns 2',
      },
      { slot: 'Watcher', playerId: ANN, roleId: 'empath', input: 'Bo', impaired: true, causes: [], outcome: '' },
      { slot: 'Other', playerId: BO, roleId: 'empath', input: 'x', impaired: false, causes: [], outcome: '' },
    ];
    render(<Review view={view({ actors })} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Add a player' }), ANN);
    expect(screen.getByText('Empath: none. learns 2 (drunk)')).toBeTruthy();
    expect(screen.getByText('Watcher: Bo (not working)')).toBeTruthy();
    expect(screen.queryByText(/Other: x/)).toBeNull();
  });

  it('keeps the questions their abilities asked, and Cancel puts back a changed answer and an emptied choice', async () => {
    const spec = {
      key: 'a3:q',
      roleId: null,
      title: 'Ravenkeeper',
      prompt: 'Choose.',
      fields: [{ kind: 'player', label: 'Player', options: [ANN, BO] }],
      distinct: false,
      allowDecline: false,
    };
    const q = (values: string[]) => ({
      key: 'a3:q',
      playerId: BO,
      roleId: 'empath',
      spec,
      answered: true,
      answer: { values },
    });
    const board = (submission: Record<string, { values: string[] }> | null) => [
      {
        playerId: ANN,
        wakes: [],
        specs: [],
        expected: false,
        submitted: !!submission,
        byStoryteller: !!submission,
        submission,
      },
    ];
    const first = view({ questions: [q([ANN])] }, { board: board(null) } as never);
    const { rerender } = render(<Review view={first} />);
    // The question was put to Bo, but by Ann's ability: it is on Ann's card.
    expect(screen.getByRole('heading', { name: 'Questions' })).toBeTruthy();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Add a player' }), ANN);
    expect(screen.queryByRole('heading', { name: 'Questions' })).toBeNull();
    const after = {
      ...(first as object),
      review: review({ questions: [q([BO])] }),
      board: board({ k: { values: [BO] } }),
    } as unknown as StorytellerView;
    rerender(<Review view={after} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel changes to Ann' }));
    expect(run.mock.calls).toEqual([
      [{ type: 'clear_submission', playerId: ANN }],
      [{ type: 'answer_question_for', key: 'a3:q', choice: { values: [ANN] } }],
    ]);
  });

  it('a card opens even when the browser will not store it (a private window)', async () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('No storage.');
    });
    try {
      render(<Review view={view()} />);
      const add = screen.getByRole('combobox', { name: 'Add a player' }) as HTMLSelectElement;
      await userEvent.selectOptions(add, ANN);
      expect(refuse).toHaveBeenCalled();
      expect([...add.options].map((o) => o.value)).not.toContain(ANN);
    } finally {
      refuse.mockRestore();
    }
  });

  it('a card saved in a form this version cannot read is forgotten', () => {
    const v = view();
    localStorage.setItem(`ct.review.cards:${v.code}:2`, '{not json');
    render(<Review view={v} />);
    expect(screen.queryByRole('button', { name: /Cancel changes/ })).toBeNull();
  });
});
