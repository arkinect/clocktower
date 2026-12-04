// The Lobby tab: who has joined, and the link and QR code that bring the others in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { StorytellerView } from '@ct/protocol';
import { console_, player } from '../views';

const run = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const config = vi.hoisted(() => ({ publicUrl: '' }));
const qr = vi.hoisted(() => vi.fn(async (link: string) => `data:image/png;qr,${link}`));
vi.mock('../../src/app/store', () => ({ useCommand: () => ({ run, pending: false }) }));
vi.mock('../../src/app/http', () => ({ api: { config: async () => ({ ok: true, data: { ...config } }) } }));
vi.mock('qrcode', () => ({ default: { toDataURL: qr } }));

import { JoinQr, Lobby } from '../../src/storyteller/Lobby';

const ANN = 'aaaaaaaaaaaaaaaa';
const BO = 'bbbbbbbbbbbbbbbb';
const view = (kind: 'lobby' | 'setup' | 'day') =>
  ({
    ...console_({ kind, n: kind === 'day' ? 1 : 0 }, [
      player({ id: ANN, name: 'Ann', connected: true, rolePreference: 'demon' }),
      player({ id: BO, name: 'Bo', connected: false }),
    ]),
    code: 'home game',
  }) as StorytellerView;
const row = (name: string) =>
  screen.getAllByRole('listitem').find((li) => li.textContent?.startsWith(name)) as HTMLElement;

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  run.mockClear();
  qr.mockClear();
  config.publicUrl = '';
  vi.useRealTimers();
});

describe('the Lobby tab', () => {
  it('lists who has joined, who is online, and what they would like to be', () => {
    render(<Lobby view={view('lobby')} />);
    expect(screen.getByRole('heading', { name: 'Players (2)' })).toBeTruthy();
    expect(row('Ann').textContent).toContain('Ann wants demon');
    expect(row('Ann').querySelector('[title]')?.getAttribute('title')).toBe('Online');
    expect(row('Bo').textContent).not.toContain('wants');
    expect(row('Bo').querySelector('[title]')?.getAttribute('title')).toBe('Offline');
  });

  it('renames and removes players before the game, and moves on to setup', async () => {
    render(<Lobby view={view('lobby')} />);
    await userEvent.click(within(row('Bo')).getByRole('button', { name: 'Rename' }));
    const field = screen.getByLabelText('New name');
    expect((field as HTMLInputElement).value).toBe('Bo');
    await userEvent.clear(field);
    await userEvent.type(field, 'Bob{Enter}');
    expect(run).toHaveBeenCalledWith({ type: 'rename_player', playerId: BO, name: 'Bob' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(within(row('Ann')).getByRole('button', { name: 'Remove' }));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(run).toHaveBeenLastCalledWith({ type: 'remove_player', playerId: ANN });
    await userEvent.click(screen.getByRole('button', { name: 'Continue to setup' }));
    expect(run).toHaveBeenLastCalledWith({ type: 'open_setup' });
  });

  it('in setup, still manages players but has no way back to the lobby; in the game, only lists them', () => {
    render(<Lobby view={view('setup')} />);
    expect(within(row('Ann')).getByRole('button', { name: 'Rename' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue to setup' })).toBeNull();
    cleanup();
    render(<Lobby view={view('day')} />);
    expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});

describe('the join link', () => {
  it('is the public address when there is one, else this one, and the QR code holds it', async () => {
    config.publicUrl = 'https://clock.example/';
    render(<JoinQr code="home game" />);
    expect(await screen.findByText('https://clock.example/g/home%20game')).toBeTruthy();
    expect(qr).toHaveBeenCalledWith('https://clock.example/g/home%20game', { margin: 1, width: 220 });
    expect((await screen.findByRole('img', { name: 'Join QR code' })).getAttribute('src')).toBe(
      'data:image/png;qr,https://clock.example/g/home%20game',
    );
    cleanup();
    config.publicUrl = '';
    render(<JoinQr code="home" />);
    expect(await screen.findByText(`${location.origin}/g/home`)).toBeTruthy();
  });
});
