// The player's phone, whole: its tabs, and what Home shows in each phase. The night's own choices are in phone.test.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActionSpec } from '@ct/protocol';
import { ANN, BO, phone } from '../views';

const ack = vi.hoisted(() => ({ ok: true as boolean, error: undefined as string | undefined }));
const run = vi.hoisted(() => vi.fn(async () => ({ ...ack })));
vi.mock('../../src/app/store', () => ({
  useCommand: () => ({ run, pending: false }),
  useGame: () => ({ catalog: [], jinxes: [] }),
  useNames: () => ({ players: { [ANN]: 'Ann', [BO]: 'Bo' }, roles: {} }),
}));
vi.mock('../../src/games/NightGames', () => ({ default: () => <p>the night games</p> }));

import { PlayerApp } from '../../src/player/PlayerApp';

const spec = (over: Record<string, unknown> = {}): ActionSpec =>
  ActionSpec.parse({
    key: 'k',
    roleId: null,
    title: 'Poisoner',
    prompt: 'Choose a player.',
    fields: [{ kind: 'player', label: 'Player', options: [ANN, BO] }],
    distinct: false,
    allowDecline: false,
    ...over,
  });
const night = (stage: 'briefing' | 'collecting' | 'review', me: NonNullable<Parameters<typeof phone>[0]>['me'] = {}) =>
  phone({ phase: { kind: 'night', n: 2, stage }, me });

afterEach(() => {
  cleanup();
  run.mockClear();
  Object.assign(ack, { ok: true, error: undefined });
});

describe('the tabs', () => {
  it('name Home by the phase, and each shows its section', async () => {
    render(<PlayerApp view={night('collecting')} />);
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Night', 'My role', 'Roles', 'Order', 'Seats']);
    expect(within(nav).getByRole('button', { name: 'Night' }).getAttribute('aria-current')).toBe('page');
    for (const [tab, heading] of [
      ['My role', 'My role'],
      ['Roles', 'Roles in this game’s script'],
      ['Order', 'Night order'],
      ['Seats', 'Seating'],
    ] as [string, string][]) {
      await userEvent.click(within(nav).getByRole('button', { name: tab }));
      expect(screen.getByRole('heading', { level: 2 }).textContent?.replace("'", '’'), tab).toBe(heading);
      expect(within(nav).getByRole('button', { name: tab }).getAttribute('aria-current')).toBe('page');
    }
    cleanup();
    render(<PlayerApp view={phone()} />);
    expect(screen.getByRole('button', { name: 'Day' })).toBeTruthy();
    cleanup();
    render(<PlayerApp view={phone({ phase: { kind: 'lobby', n: 0 } })} />);
    expect(screen.getByRole('button', { name: 'Game' })).toBeTruthy();
  });
});

describe('before the game', () => {
  it('welcomes the player and lists the others, not the Storyteller', () => {
    render(<PlayerApp view={phone({ phase: { kind: 'lobby', n: 0 } })} />);
    expect(screen.getByText('Welcome, Ann')).toBeTruthy();
    expect(screen.getByText('Waiting for the Storyteller.')).toBeTruthy();
    expect(screen.getByText('Players (2)')).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ann (you)', 'Bo']);
    expect(screen.queryByRole('button', { name: 'Become Storyteller' })).toBeNull();
  });

  it('says what it waits for, in setup and in autoplay', () => {
    render(<PlayerApp view={phone({ phase: { kind: 'setup', n: 0 } })} />);
    expect(screen.getByText('The Storyteller is setting up the game.')).toBeTruthy();
    cleanup();
    render(<PlayerApp view={phone({ phase: { kind: 'setup', n: 0 }, steward: BO })} />);
    expect(screen.getByText('Waiting for the game to start.')).toBeTruthy();
  });

  it('with no Storyteller, any player may become it', async () => {
    render(<PlayerApp view={phone({ phase: { kind: 'lobby', n: 0 }, hasStoryteller: false })} />);
    expect(screen.getByText('Nobody is the Storyteller yet.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Become Storyteller' }));
    expect(run).toHaveBeenCalledWith({ type: 'claim_storyteller' });
  });
});

describe('a player who is not seated', () => {
  it('watches, and is told how to play next time', () => {
    render(<PlayerApp view={phone({ me: { seated: false } })} />);
    expect(screen.getByText('You are watching this game. The Storyteller can seat you for the next one.')).toBeTruthy();
    cleanup();
    render(<PlayerApp view={phone({ me: { seated: false }, steward: BO })} />);
    expect(screen.getByText('You are watching this game. You can play in the next one.')).toBeTruthy();
  });
});

describe('the night', () => {
  it('opens on a pointer to the role, and who starts the night', () => {
    render(<PlayerApp view={night('briefing')} />);
    expect(screen.getByText('Night 0 begins')).toBeTruthy();
    expect(screen.getByText('Wait for the Storyteller to start the night.')).toBeTruthy();
    cleanup();
    render(<PlayerApp view={phone({ phase: { kind: 'night', n: 2, stage: 'briefing' }, steward: BO })} />);
    expect(screen.getByText('Look at it. The night starts once everyone has.')).toBeTruthy();
  });

  it('keeps the games locked until the choice is in, then opens them', async () => {
    render(<PlayerApp view={night('collecting', { actions: [spec()] })} />);
    expect(screen.getByText('Make your night choice and submit it.')).toBeTruthy();
    expect(screen.queryByText('the night games')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Night action' }));
    const sheet = screen.getByRole('dialog', { name: 'Night action' });
    const submit = within(sheet).getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await userEvent.selectOptions(within(sheet).getByLabelText('Player'), BO);
    await userEvent.click(submit);
    expect(run).toHaveBeenCalledWith({ type: 'submit_night', actions: { k: { values: [BO] } } });
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    render(<PlayerApp view={night('collecting', { actions: [spec()], submitted: true, submission: {} })} />);
    expect(await screen.findByText('the night games')).toBeTruthy();
  });

  it('a refused choice keeps the sheet open', async () => {
    ack.ok = false;
    render(<PlayerApp view={night('collecting', { actions: [spec()] })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Night action' }));
    await userEvent.selectOptions(screen.getByLabelText('Player'), BO);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByRole('dialog', { name: 'Night action' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('with no action, Continue is all there is', async () => {
    render(<PlayerApp view={night('collecting')} />);
    expect(screen.getByText('Press Continue below.')).toBeTruthy();
    expect(screen.getByText('No night action tonight.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(run).toHaveBeenCalledWith({ type: 'submit_night', actions: {} });
  });

  it('once choices are closed, the games open, and a player who sent nothing is told the night is ending', async () => {
    render(<PlayerApp view={night('review', { actions: [spec()] })} />);
    expect(await screen.findByText('the night games')).toBeTruthy();
    expect(screen.getByText('The night is ending.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    cleanup();
    render(<PlayerApp view={night('review', { actions: [spec()], submitted: true, submission: {} })} />);
    expect(screen.queryByText('The night is ending.')).toBeNull();
  });

  it('asks the questions a role puts while the night is reviewed, and sends each answer', async () => {
    const questions = [
      spec({ key: 'q1', title: 'Ravenkeeper', prompt: 'Choose a player.' }),
      spec({
        key: 'q2',
        title: 'Ravenkeeper',
        prompt: 'And another.',
        fields: [{ kind: 'player', label: 'Other', options: [ANN, BO] }],
      }),
    ];
    render(<PlayerApp view={night('review', { questions })} />);
    const sheet = screen.getByRole('dialog', { name: 'Ravenkeeper' });
    const submit = within(sheet).getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    await userEvent.selectOptions(within(sheet).getByLabelText('Player'), BO);
    expect(submit.disabled).toBe(true);
    await userEvent.selectOptions(within(sheet).getByLabelText('Other'), ANN);
    await userEvent.click(submit);
    expect(run.mock.calls).toEqual([
      [{ type: 'answer_question', key: 'q1', choice: { values: [BO] } }],
      [{ type: 'answer_question', key: 'q2', choice: { values: [ANN] } }],
    ]);
  });

  it('shows what was called out before a question, and sends a choice filled in as it is', async () => {
    const heard = ['The Al-Hadikhia has chosen Ann.', 'The Al-Hadikhia has chosen Bo.'];
    const questions = [
      spec({
        key: 'q1',
        title: 'Butler',
        prompt: 'Knowing this, you may change your choice. Choose your master.',
        heard,
        initial: { values: [BO] },
      }),
    ];
    render(<PlayerApp view={night('review', { questions })} />);
    const sheet = screen.getByRole('dialog', { name: 'Butler' });
    const list = within(sheet).getByRole('list', { name: 'Called out tonight' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(heard);
    expect(within(sheet).getByText(/^Knowing this, you may change your choice/)).toBeTruthy();
    expect((within(sheet).getByLabelText('Player') as HTMLSelectElement).value).toBe(BO);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Submit' }));
    expect(run.mock.calls).toEqual([[{ type: 'answer_question', key: 'q1', choice: { values: [BO] } }]]);
  });
});

describe('the day', () => {
  const message = (n: number, title: string, kind: 'starting' | 'result' | 'notice' = 'result') => ({
    id: `${n}${title}`,
    n,
    kind,
    title,
    lines: [],
  });

  it('shows dawn, who died, and last night’s information apart from what came before', () => {
    render(
      <PlayerApp
        view={phone({
          phase: { kind: 'day', n: 3 },
          announcedDeaths: [BO],
          me: {
            messages: [
              message(0, 'Your fellow Minions', 'starting'),
              message(1, 'Night 1 result'),
              message(2, 'Night 2 result'),
            ],
          },
        })}
      />,
    );
    expect(screen.getByText('☀ Dawn, Day 3')).toBeTruthy();
    expect(screen.getByText('Died in the night: Bo.')).toBeTruthy();
    expect(screen.getByText('Night 2 result')).toBeTruthy();
    const earlier = screen.getByText('Earlier messages').closest('details') as HTMLElement;
    expect(within(earlier).getByText('Night 1 result')).toBeTruthy();
    expect(screen.getAllByText('Night 1 result')).toHaveLength(1);
    expect(within(earlier).queryByText('Night 2 result')).toBeNull();
    expect(screen.queryByText('Your fellow Minions')).toBeNull();
  });

  it('says when nobody died, when there is nothing to show, and not when deaths are not announced', () => {
    render(<PlayerApp view={phone({ announcedDeaths: [] })} />);
    expect(screen.getByText('Nobody died in the night.')).toBeTruthy();
    expect(screen.getByText('You learned nothing.')).toBeTruthy();
    expect(screen.queryByText('Earlier messages')).toBeNull();
    cleanup();
    render(<PlayerApp view={phone()} />);
    expect(screen.queryByText(/died in the night/i)).toBeNull();
  });

  it('a dead player keeps one vote, and marks it used', async () => {
    render(<PlayerApp view={phone({ me: { alive: false } })} />);
    expect(screen.getByText('You have died.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'I used my vote' }));
    expect(run).toHaveBeenCalledWith({ type: 'use_ghost_vote' });
    cleanup();
    render(<PlayerApp view={phone({ me: { alive: false, ghostVoteUsed: true } })} />);
    expect(screen.getByText('You have used your vote.')).toBeTruthy();
    cleanup();
    // In autoplay the steward counts votes: the phone only says one is left.
    render(<PlayerApp view={phone({ me: { alive: false }, steward: BO })} />);
    expect(screen.getByText('You have one vote left.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I used my vote' })).toBeNull();
  });
});

describe('the end', () => {
  it('an autoplay game ended with no winner says so', () => {
    render(<PlayerApp view={phone({ phase: { kind: 'ended', endedReason: 'steward', winner: null } })} />);
    expect(screen.getByText('The game ended with no winner.')).toBeTruthy();
    expect(screen.getByText('Thanks for playing, Ann. Waiting for the next game.')).toBeTruthy();
    cleanup();
    render(<PlayerApp view={phone({ phase: { kind: 'ended', endedReason: 'steward', winner: 'good' } })} />);
    expect(screen.queryByText('The game ended with no winner.')).toBeNull();
    expect(screen.getByText('Good wins.')).toBeTruthy();
  });
});
