// Crazy 8s on the phone: it draws the table it is sent and says which card was tapped. The server runs the game.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CardsView } from '@ct/protocol';

const cards = vi.hoisted(() => ({
  table: null as unknown,
  status: 'open' as 'open' | 'offline' | 'connecting',
  act: vi.fn(),
}));
vi.mock('../../src/app/store', () => ({ useCards: () => cards }));

import { CrazyEights } from '../../src/games/CrazyEights';

const table = (over: Partial<CardsView> = {}): CardsView => ({
  serverNow: 1000,
  seats: [
    { count: 3, turn: true },
    { count: 7, turn: false },
    { count: 1, turn: false },
    { count: 5, turn: false },
  ],
  direction: 1,
  top: { id: 50, colour: 'red', face: '5' },
  colour: 'red',
  hand: [
    { id: 1, colour: 'red', face: '7', playable: true },
    { id: 2, colour: 'blue', face: 'skip', playable: false },
    { id: 3, colour: null, face: 'wild4', playable: true },
  ],
  myTurn: true,
  canDraw: true,
  canPass: false,
  owed: 0,
  deadline: 31_000,
  result: null,
  note: null,
  ...over,
});

const show = (over: Partial<CardsView> | null = {}) => {
  cards.table = over === null ? null : table(over);
  return render(<CrazyEights />);
};

beforeEach(() => {
  cards.status = 'open';
  cards.act.mockClear();
});
afterEach(cleanup);

describe('Crazy 8s', () => {
  it('sits down once connected, and gets up when it is closed', () => {
    cards.status = 'connecting';
    const { rerender, unmount } = show();
    expect(cards.act).not.toHaveBeenCalled();
    cards.status = 'open';
    rerender(<CrazyEights />);
    expect(cards.act.mock.calls).toEqual([[{ type: 'sit' }]]);
    unmount();
    expect(cards.act.mock.calls.at(-1)).toEqual([{ type: 'leave' }]);
  });

  it('sitting out, keeps the hand waiting and deals back in on a tap', async () => {
    show(null);
    expect(screen.getByText('You are sitting out. Your hand is waiting for you.')).toBeTruthy();
    cards.act.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Deal me in' }));
    expect(cards.act).toHaveBeenCalledWith({ type: 'sit' });
  });

  it('shows the other seats by their count and turn only, the direction, and the top card', () => {
    show({ direction: -1, seats: table().seats.map((x, i) => ({ ...x, turn: i === 2 })), myTurn: false });
    expect(screen.getByLabelText('Seat 2: 7 cards')).toBeTruthy();
    expect(screen.getByLabelText('Seat 3: 1 cards').className).toContain(' on');
    expect(screen.getByLabelText('Seat 4: 5 cards').className).not.toContain(' on');
    expect(screen.getByLabelText('Play runs right to left').textContent).toBe('you ← ← ← you');
    expect(screen.getByLabelText('Top card: red 5')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Waiting for the other seats.');
    cleanup();
    // A wild on top says the colour that was named for it.
    show({ top: { id: 51, colour: null, face: 'wild' }, colour: 'green' });
    expect(screen.getByLabelText('Top card: green wild')).toBeTruthy();
  });

  it('plays a card that can be played, and not one that cannot', async () => {
    show();
    expect(screen.getByRole('status').textContent).toBe('Your turn.');
    expect((screen.getByRole('button', { name: 'blue skip' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'red 7' }));
    expect(cards.act).toHaveBeenLastCalledWith({ type: 'play', card: 1 });
  });

  it('asks for a colour for a wild, and can go back without playing it', async () => {
    show();
    cards.act.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'wild draw four' }));
    expect(screen.getByText('Which colour?')).toBeTruthy();
    expect(cards.act).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByText('Which colour?')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'wild draw four' }));
    await userEvent.click(screen.getByRole('button', { name: 'green' }));
    expect(cards.act.mock.calls).toEqual([[{ type: 'play', card: 3, colour: 'green' }]]);
    expect(screen.queryByText('Which colour?')).toBeNull();
  });

  it('drops the colour choice when the turn passes', async () => {
    const { rerender } = show();
    await userEvent.click(screen.getByRole('button', { name: 'wild draw four' }));
    cards.table = table({ myTurn: false });
    rerender(<CrazyEights />);
    expect(screen.queryByText('Which colour?')).toBeNull();
  });

  it('draws, what is owed or one card, and passes after drawing', async () => {
    show({ owed: 4 });
    await userEvent.click(screen.getByRole('button', { name: 'Draw 4' }));
    expect(cards.act).toHaveBeenLastCalledWith({ type: 'draw' });
    cleanup();
    show({ canDraw: false, canPass: true });
    expect((screen.getByRole('button', { name: 'Draw' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Play the card you drew, or pass.');
    await userEvent.click(screen.getByRole('button', { name: 'Pass' }));
    expect(cards.act).toHaveBeenLastCalledWith({ type: 'pass' });
    cleanup();
    show({ canPass: false });
    expect(screen.queryByRole('button', { name: 'Pass' })).toBeNull();
  });

  it('says how the round ended, and what the last move did to whom', () => {
    show({ result: 'won', note: null });
    expect(screen.getByRole('status').textContent).toBe('You won the round!');
    cleanup();
    show({ result: 'lost', myTurn: false });
    expect(screen.getByRole('status').textContent).toBe('Another seat won the round.');
    cleanup();
    show({ note: 'You were skipped.', myTurn: false });
    expect(screen.getByRole('status').textContent).toBe('Waiting for the other seats.You were skipped.');
  });

  it('runs the turn clock from what is left of the turn, and has none when it is not running', () => {
    const { container } = show({ serverNow: 1000, deadline: 31_000 });
    expect((container.querySelector('.c8-clock') as HTMLElement).style.animationDuration).toBe('30000ms');
    cleanup();
    const late = show({ serverNow: 40_000, deadline: 31_000 });
    expect((late.container.querySelector('.c8-clock') as HTMLElement).style.animationDuration).toBe('0ms');
    cleanup();
    const none = show({ deadline: null });
    expect(none.container.querySelector('.c8-clock')).toBeNull();
  });
});
