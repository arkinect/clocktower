// 2048 as a player meets it: tiles slide and merge, the score counts merges, and the game ends when nothing moves.
// A board is set up through the game's own save, which is how a phone carries one across nights.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Game2048 } from '../../src/games/Game2048';

const SAVE = 'ct_2048_save';
type Cell = { v: number; r: number; c: number };

/** A board from rows of numbers, 0 for empty. */
const board = (rows: number[][]): Cell[] => rows.flatMap((row, r) => row.flatMap((v, c) => (v ? [{ v, r, c }] : [])));

const saved = () => JSON.parse(localStorage.getItem(SAVE) as string) as { tiles: Cell[]; score: number; best: number };

/** The board as rows, from the save the game keeps. */
const rows = () => {
  const out = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const t of saved().tiles) (out[t.r] as number[])[t.c] = t.v;
  return out;
};

function start(rowsIn: number[][], score = 0, best = 0, owner = 'p1') {
  localStorage.setItem(SAVE, JSON.stringify({ owner, tiles: board(rowsIn), score, best }));
  return render(<Game2048 owner={owner} />);
}

/** A key, then the slide finishing and the new tile landing. */
async function press(key: string) {
  await userEvent.keyboard(`{${key}}`);
  await act(() => vi.advanceTimersByTimeAsync(200));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  // New tiles land in the first empty cell, as a 2.
  vi.spyOn(Math, 'random').mockReturnValue(0);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('2048', () => {
  it('slides every tile to the side pressed, merging each equal pair once, and scores the merged tiles', async () => {
    start([
      [2, 2, 4, 0],
      [2, 2, 2, 2],
      [0, 0, 0, 8],
      [4, 0, 4, 4],
    ]);
    await press('ArrowLeft');
    // The new 2 lands in the first empty cell, reading across from the top.
    expect(rows()).toEqual([
      [4, 4, 2, 0],
      [4, 4, 0, 0],
      [8, 0, 0, 0],
      [8, 4, 0, 0],
    ]);
    expect(saved().score).toBe(20);
    expect(screen.getByText(/✦ 20/)).toBeTruthy();
  });

  it.each([
    ['ArrowRight', { r: 1, c: 3 }],
    ['ArrowUp', { r: 0, c: 1 }],
    ['ArrowDown', { r: 3, c: 1 }],
    ['ArrowLeft', { r: 1, c: 0 }],
  ])('%s moves a tile as far as it goes that way', async (key, at) => {
    start([
      [0, 0, 0, 0],
      [0, 4, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    await press(key);
    expect(
      saved().tiles.find((t) => t.v === 4),
      key,
    ).toEqual({ v: 4, ...at });
  });

  it('a press that moves nothing adds no tile and scores nothing', async () => {
    start([
      [2, 4, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    await press('ArrowLeft');
    expect(rows()[0]).toEqual([2, 4, 0, 0]);
    expect(saved().tiles).toHaveLength(2);
    expect(saved().score).toBe(0);
  });

  it('a swipe moves the tiles the way the finger went; a short one does nothing', async () => {
    const { container } = start([
      [0, 0, 0, 0],
      [0, 64, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const area = container.firstChild as HTMLElement;
    // jsdom has no PointerEvent: a mouse event of that name carries the position just the same.
    const swipe = async (dx: number, dy: number) => {
      act(() => void area.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 })));
      act(
        () =>
          void area.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 100 + dx, clientY: 100 + dy })),
      );
      await act(() => vi.advanceTimersByTimeAsync(200));
      return saved().tiles.find((t) => t.v === 64);
    };
    expect(await swipe(15, -10)).toEqual({ v: 64, r: 1, c: 1 });
    expect(await swipe(80, 30)).toEqual({ v: 64, r: 1, c: 3 });
    expect(await swipe(-20, 90)).toEqual({ v: 64, r: 3, c: 3 });
    // The 2s that landed since sit in the way.
    expect(await swipe(-90, 20)).toEqual({ v: 64, r: 3, c: 1 });
    expect(await swipe(10, -60)).toEqual({ v: 64, r: 1, c: 1 });
  });

  it('with no move left, says so, and a new game starts from nothing', async () => {
    start(
      [
        [2, 4, 2, 4],
        [4, 2, 4, 2],
        [2, 4, 2, 4],
        [4, 2, 4, 2],
      ],
      300,
      500,
    );
    expect(screen.getByText('No moves left')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByText('No moves left')).toBeNull();
    expect(saved().score).toBe(0);
    expect(saved().best).toBe(500);
    expect(saved().tiles).toHaveLength(2);
  });

  it('a 2048 tile wins, and play may go on', async () => {
    start([
      [1024, 1024, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    expect(screen.queryByText('You made 2048!')).toBeNull();
    await press('ArrowLeft');
    expect(screen.getByText('You made 2048!')).toBeTruthy();
    expect(screen.getByText('or keep sliding')).toBeTruthy();
  });

  it('keeps the best score, raised by a better one', async () => {
    start(
      [
        [2, 2, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      10,
      12,
    );
    await press('ArrowLeft');
    expect(saved()).toMatchObject({ score: 14, best: 14 });
    expect(screen.getByText(/best 14/)).toBeTruthy();
  });

  it('starts fresh on another player’s save, and carries an old best score over once', () => {
    start([[2, 2, 0, 0]], 40, 80, 'someone-else');
    cleanup();
    render(<Game2048 owner="p1" />);
    expect(saved()).toMatchObject({ owner: 'p1', score: 0, best: 0 });
    expect(saved().tiles).toHaveLength(2);
    cleanup();
    localStorage.clear();
    localStorage.setItem('ct_2048_best', '96');
    render(<Game2048 owner="p1" />);
    expect(saved().best).toBe(96);
    expect(localStorage.getItem('ct_2048_best')).toBeNull();
  });

  it('a phone that is nobody yet plays without saving', () => {
    render(<Game2048 owner={null} />);
    expect(localStorage.getItem(SAVE)).toBeNull();
    expect(screen.getAllByText('2')).toHaveLength(2);
  });

  it('a save it cannot read starts a new game, and a device that cannot save still plays', async () => {
    localStorage.setItem(SAVE, '{broken');
    render(<Game2048 owner="p1" />);
    expect(saved().tiles).toHaveLength(2);
    cleanup();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('private mode');
    });
    render(<Game2048 owner="p2" />);
    expect(screen.getAllByText('2')).toHaveLength(2);
  });

  it('a swipe that is cancelled moves nothing', async () => {
    const { container } = start([
      [0, 0, 0, 0],
      [0, 64, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const area = container.firstChild as HTMLElement;
    act(() => void area.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 })));
    act(() => void area.dispatchEvent(new MouseEvent('pointercancel', { bubbles: true })));
    act(() => void area.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 200, clientY: 100 })));
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(saved().tiles).toEqual([{ v: 64, r: 1, c: 1 }]);
  });
});
