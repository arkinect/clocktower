// The cards that offer to end the game when the rules say it may be over. They are built but hidden
// (SHOW_GAME_END_CARDS), so this file switches them on to test them; everywhere else they stay off.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ANN, BO, grimoire, player } from '../views';

const run = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock('../../src/app/store', () => ({
  useCommand: () => ({ run, pending: false }),
  useGame: () => ({ catalog: [], jinxes: [] }),
  useNames: () => ({ players: { [ANN]: 'Ann', [BO]: 'Bo' }, roles: {} }),
}));
vi.mock('../../src/storyteller/common', async (original) => ({
  ...(await original<typeof import('../../src/storyteller/common')>()),
  SHOW_GAME_END_CARDS: true,
}));

import { Day } from '../../src/storyteller/Day';

const gameEnd = [
  { key: 'mayor', winner: 'good' as const, reason: 'Only 3 players live and no execution occurred.' },
  { key: 'saint', winner: 'evil' as const, reason: 'The Saint was executed.' },
  { key: 'other', winner: null, reason: 'Nobody can win.' },
];

afterEach(() => {
  cleanup();
  run.mockClear();
});

describe('the cards that offer to end the game', () => {
  it('say who may have won and why, and end the game or carry on', async () => {
    render(<Day view={grimoire({ phase: { kind: 'day', n: 2 }, players: [player({ id: ANN, seat: 0 })], gameEnd })} />);
    expect(screen.getByText('Good may have won.')).toBeTruthy();
    expect(screen.getByText('Evil may have won.')).toBeTruthy();
    expect(screen.getByText('The game may be over.')).toBeTruthy();
    expect(screen.getByText(/Only 3 players live/)).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'End the game' })[0] as HTMLElement);
    expect(run).toHaveBeenLastCalledWith({ type: 'confirm_game_end', key: 'mayor' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Carry on' })[1] as HTMLElement);
    expect(run).toHaveBeenLastCalledWith({ type: 'dismiss_game_end', key: 'saint' });
  });
});

describe('the same cards in review', () => {
  it('show the reasons the rules give tonight', async () => {
    const { ReviewView } = await import('@ct/protocol');
    const { Review } = await import('../../src/storyteller/Review');
    const review = ReviewView.parse({
      actors: [],
      results: [],
      decisions: [],
      questions: [],
      notices: [],
      deaths: [],
      revived: [],
      malfunctions: [],
      malfunctionAdjust: { add: [], remove: [] },
      gameEnd: [{ key: 'no_demon', winner: 'good', reason: 'No Demon is alive.' }],
      log: [],
      story: { kind: 'night', n: 2, deaths: [], revived: [], rows: [] },
    });
    render(<Review view={grimoire({ phase: { kind: 'night', n: 2, stage: 'review' }, review })} />);
    expect(screen.getByText('No Demon is alive.')).toBeTruthy();
  });
});
