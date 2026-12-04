// Small controls used on every screen.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { HoldButton, HoverTip, Info, UpdateBar } from '../../src/ui/ui';

afterEach(cleanup);

describe('the hold button', () => {
  it('keeps both labels in place and shows one', async () => {
    render(<HoldButton onConfirm={vi.fn()}>End the game</HoldButton>);
    const button = screen.getByRole('button', { name: 'End the game' });
    const [idle, armed] = Array.from(button.querySelectorAll('span span'));
    expect(idle?.textContent).toBe('End the game');
    expect(armed?.textContent).toBe('Cancel');
    expect(armed?.getAttribute('aria-hidden')).toBe('true');
    await userEvent.click(button);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBe(button);
    expect(idle?.getAttribute('aria-hidden')).toBe('true');
    expect(armed?.getAttribute('aria-hidden')).toBeNull();
  });
});

describe('the hold button, held', () => {
  it('acts once held for its time, and a second press before then calls it off', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const confirm = vi.fn();
    render(<HoldButton onConfirm={confirm}>End the game</HoldButton>);
    await userEvent.click(screen.getByRole('button', { name: 'End the game' }));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'End the game' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'End the game' }));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(confirm).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe('the ⓘ', () => {
  it('explains on hover or focus, and hides again when left', () => {
    render(<Info label="About it">The rule.</Info>);
    const button = screen.getByRole('button', { name: 'About it' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(button);
    expect(screen.getByRole('tooltip').textContent).toBe('The rule.');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.blur(button);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(button.parentElement as HTMLElement);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.mouseLeave(button.parentElement as HTMLElement);
    expect(screen.queryByRole('tooltip')).toBeNull();
    // A tap on a phone that does not focus the button opens it.
    fireEvent.click(button);
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });

  it('a tap that hovers and focuses the button before its click leaves it open', () => {
    render(<Info label="About it">The rule.</Info>);
    const button = screen.getByRole('button', { name: 'About it' });
    fireEvent.mouseEnter(button.parentElement as HTMLElement);
    fireEvent.focus(button);
    fireEvent.click(button);
    expect(screen.getByRole('tooltip').textContent).toBe('The rule.');
    // Tapping elsewhere takes the focus away and closes it.
    fireEvent.blur(button);
    fireEvent.mouseLeave(button.parentElement as HTMLElement);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('a hover tip', () => {
  it('opens below what is hovered in the top half of the window, and above it in the bottom half', async () => {
    render(
      <HoverTip text="What it does.">
        <span>Empath</span>
      </HoverTip>,
    );
    const label = screen.getByText('Empath');
    const wrap = label.parentElement as HTMLElement;
    const at = (top: number) => {
      wrap.getBoundingClientRect = () =>
        ({ top, bottom: top + 20, left: 10, right: 100, width: 90, height: 20 }) as DOMRect;
    };
    at(100);
    await userEvent.hover(label);
    expect(screen.getByRole('tooltip').style.top).toBe('120px');
    expect(screen.getByRole('tooltip').style.bottom).toBe('');
    await userEvent.unhover(label);
    at(window.innerHeight - 50);
    await userEvent.hover(label);
    expect(screen.getByRole('tooltip').style.bottom).toBe('50px');
    // A press hides it.
    fireEvent.pointerDown(wrap);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('the update bar', () => {
  it('Dismiss hides it', async () => {
    render(<UpdateBar />);
    expect(screen.getByText(/A new version is ready/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/A new version is ready/)).toBeNull();
  });

  it('Reload reloads the page', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...location, reload });
    render(<UpdateBar />);
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
