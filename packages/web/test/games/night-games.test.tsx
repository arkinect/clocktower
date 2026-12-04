// The games a player waits with at night: the picker, and Lantern Slice, drawn on a canvas this test stands in for.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SliceGame } from '../../src/games/MiniGame';

describe('the game picker', () => {
  // Each game stands in for itself here: what is under test is which one shows, and that the choice is kept.
  vi.doMock('../../src/games/MiniGame', () => ({ SliceGame: () => <p>slice game</p> }));
  vi.doMock('../../src/games/Game2048', () => ({
    Game2048: ({ owner }: { owner: string }) => <p>2048 game for {owner}</p>,
  }));
  vi.doMock('../../src/games/CrazyEights', () => ({ CrazyEights: () => <p>eights game</p> }));

  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('starts on Lantern Slice, switches on a tap, and remembers the choice on this device', async () => {
    const { default: NightGames } = await import('../../src/games/NightGames');
    render(<NightGames owner="p1" />);
    expect(screen.getByText('slice game')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lantern Slice' }).className).toBe('on');
    await userEvent.click(screen.getByRole('button', { name: '2048' }));
    expect(screen.getByText('2048 game for p1')).toBeTruthy();
    expect(screen.queryByText('slice game')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Crazy 8s' }));
    expect(screen.getByText('eights game')).toBeTruthy();
    cleanup();
    render(<NightGames owner="p1" />);
    expect(screen.getByText('eights game')).toBeTruthy();
  });

  it('without storage on the device, still starts and still switches', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('private mode');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('private mode');
    });
    const { default: NightGames } = await import('../../src/games/NightGames');
    render(<NightGames owner="p1" />);
    expect(screen.getByText('slice game')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '2048' }));
    expect(screen.getByText('2048 game for p1')).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('ignores a choice it does not know', async () => {
    localStorage.setItem('ct_night_game', 'chess');
    const { default: NightGames } = await import('../../src/games/NightGames');
    render(<NightGames owner="p1" />);
    expect(screen.getByText('slice game')).toBeTruthy();
  });
});

describe('Lantern Slice', () => {
  let frames: FrameRequestCallback[] = [];
  let now = 1000;
  let random: number[] = [];

  beforeEach(() => {
    frames = [];
    now = 1000;
    random = [];
    const ctx = new Proxy(
      {},
      {
        get: (target: Record<string, unknown>, k: string) => (k in target ? target[k] : () => undefined),
        set: (t, k: string, v) => ((t[k] = v), true),
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    Object.defineProperty(HTMLCanvasElement.prototype, 'clientWidth', { configurable: true, get: () => 300 });
    Object.defineProperty(HTMLCanvasElement.prototype, 'clientHeight', { configurable: true, get: () => 400 });
    Object.defineProperty(HTMLCanvasElement.prototype, 'setPointerCapture', {
      configurable: true,
      value: () => undefined,
    });
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(Math, 'random').mockImplementation(() => random.shift() ?? 0.5);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** One frame, 50 ms on. */
  const frame = () => {
    now += 50;
    const f = frames.shift() as FrameRequestCallback;
    act(() => f(now));
  };
  const pointer = (type: string, x: number, y: number) => {
    const target = type === 'pointerup' ? window : (document.querySelector('canvas') as HTMLCanvasElement);
    act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })));
  };
  // Every lantern is thrown from the bottom middle, straight up: 50 ms in, it is at about (150, 399), 23 across.
  const swipe = (from: number, to: number, y = 399) => {
    pointer('pointerdown', from, y);
    pointer('pointermove', (from + to) / 2, y);
    pointer('pointermove', to, y);
    pointer('pointerup', to, y);
  };

  it('shows the score and the canvas, and a swipe through a lantern scores a point', () => {
    render(<SliceGame />);
    expect(screen.getByText('Swipe to slice the lanterns')).toBeTruthy();
    expect(screen.getByText('✦ 0')).toBeTruthy();
    frame();
    swipe(100, 200);
    expect(screen.getByText('✦ 1')).toBeTruthy();
    // Its halves fall away: slicing the same place again scores nothing.
    frame();
    swipe(100, 200, 375);
    expect(screen.getByText('✦ 1')).toBeTruthy();
  });

  it('a star is worth three', () => {
    // The seventh draw of a lantern is its shape: high enough for the last, the star.
    random = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.95];
    render(<SliceGame />);
    frame();
    swipe(100, 200);
    expect(screen.getByText('✦ 3')).toBeTruthy();
  });

  it('a swipe that misses, or a finger moved without pressing, scores nothing', () => {
    render(<SliceGame />);
    frame();
    swipe(10, 60);
    pointer('pointermove', 100, 399);
    pointer('pointermove', 200, 399);
    expect(screen.getByText('✦ 0')).toBeTruthy();
  });

  const recording = () => {
    const calls: string[] = [];
    const ctx = new Proxy(
      {},
      {
        get:
          (_t, k: string) =>
          (..._args: unknown[]) =>
            void calls.push(String(k)),
        set: () => true,
      },
    );
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx as never);
    return calls;
  };

  it.each([
    ['circle', 0, 'arc'],
    ['square', 0.25, 'rect'],
    ['triangle', 0.45, 'closePath'],
    ['diamond', 0.65, 'closePath'],
    ['star', 0.85, 'closePath'],
  ])('draws a %s lantern', (_shape, pick, call) => {
    const calls = recording();
    // The seventh draw of a lantern picks its shape.
    random = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, pick];
    render(<SliceGame />);
    frame();
    expect(calls.filter((c) => c === 'fill')).toHaveLength(1);
    expect(calls).toContain(call);
  });

  it('draws both halves of a sliced lantern, each clipped to its side', () => {
    const calls = recording();
    render(<SliceGame />);
    frame();
    swipe(100, 200);
    calls.length = 0;
    frame();
    expect(calls.filter((c) => c === 'clip')).toHaveLength(2);
    expect(calls.filter((c) => c === 'fill')).toHaveLength(2);
  });

  it('stops drawing and listening when it is closed', () => {
    const { unmount } = render(<SliceGame />);
    frame();
    unmount();
    expect(cancelAnimationFrame).toHaveBeenCalled();
  });
});
