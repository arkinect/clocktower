// Joining a game: the password, the name list, a new player and one coming back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type Result = { ok: boolean; status: number; error?: string; data?: unknown };
const api = vi.hoisted(() => ({
  names: vi.fn(async (_code?: string, _pw?: string): Promise<Result> => ({
    ok: true,
    status: 200,
    data: { players: [], hasStoryteller: false },
  })),
  join: vi.fn(async (): Promise<Result> => ({ ok: true, status: 200, data: { playerId: 'p1' } })),
  rejoin: vi.fn(async (): Promise<Result> => ({ ok: true, status: 200, data: { playerId: 'p9' } })),
}));
vi.mock('../../src/app/http', () => ({ api }));

import { Join } from '../../src/player/Join';

const onJoined = vi.fn();
const show = (over: { passwordRequired?: boolean; notice?: string | null } = {}) =>
  render(
    <Join
      code="home"
      passwordRequired={over.passwordRequired ?? false}
      notice={over.notice ?? null}
      onJoined={onJoined}
    />,
  );
const names = (players: { id: string; name: string; isStoryteller: boolean }[], hasStoryteller = false) =>
  api.names.mockResolvedValue({ ok: true, status: 200, data: { players, hasStoryteller } });

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  api.names.mockResolvedValue({ ok: true, status: 200, data: { players: [], hasStoryteller: false } });
});

describe('joining', () => {
  it('sends the name trimmed, the type wanted, and a wish to be Storyteller only while there is none', async () => {
    show({ notice: 'You are no longer in this game. Join again to carry on.' });
    expect(screen.getByText('You are no longer in this game. Join again to carry on.')).toBeTruthy();
    await userEvent.type(await screen.findByPlaceholderText('Name'), '  Ann ');
    await userEvent.selectOptions(screen.getByLabelText('Role type you would like'), 'demon');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'I am the Storyteller' }));
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));
    expect(api.join).toHaveBeenCalledWith('home', { name: 'Ann', rolePreference: 'demon', wantsStoryteller: true });
    expect(onJoined).toHaveBeenCalledWith('p1');
  });

  it('has no Storyteller box once there is one', async () => {
    names([{ id: 'st', name: 'Stella', isStoryteller: true }], true);
    show();
    await screen.findByPlaceholderText('Name');
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.queryByRole('checkbox', { name: 'I am the Storyteller' })).toBeNull();
  });

  it('a ticked Storyteller box counts for nothing once someone else has become Storyteller', async () => {
    show();
    await userEvent.type(await screen.findByPlaceholderText('Name'), 'Ann');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'I am the Storyteller' }));
    // Switching tabs reloads the name list, which now has a Storyteller.
    names([{ id: 'st', name: 'Stella', isStoryteller: true }], true);
    await userEvent.click(screen.getByRole('button', { name: "I'm already in this game" }));
    await screen.findByRole('button', { name: 'Stella (Storyteller)' });
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));
    expect(api.join).toHaveBeenCalledWith('home', expect.objectContaining({ wantsStoryteller: false }));
  });

  it('a refused join says why, and can be tried again', async () => {
    api.join.mockResolvedValueOnce({ ok: false, status: 409, error: 'That name is already taken.' });
    show();
    await userEvent.type(await screen.findByPlaceholderText('Name'), 'Ann');
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));
    expect(await screen.findByText('That name is already taken.')).toBeTruthy();
    expect(onJoined).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));
    expect(onJoined).toHaveBeenCalledWith('p1');
    expect(screen.queryByText('That name is already taken.')).toBeNull();
  });
});

describe('coming back', () => {
  it('lists who is in the game, the Storyteller marked, and continues as the one picked', async () => {
    names([
      { id: 'p9', name: 'Bo', isStoryteller: false },
      { id: 'st', name: 'Stella', isStoryteller: true },
    ]);
    show();
    await userEvent.click(screen.getByRole('button', { name: "I'm already in this game" }));
    expect(await screen.findByRole('button', { name: 'Stella (Storyteller)' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Bo' }));
    expect(api.rejoin).toHaveBeenCalledWith('home', { playerId: 'p9' });
    expect(onJoined).toHaveBeenCalledWith('p9');
  });

  it('says so when nobody has joined, and why a rejoin was refused', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: "I'm already in this game" }));
    expect(await screen.findByText('Nobody has joined yet.')).toBeTruthy();
    cleanup();
    names([{ id: 'p9', name: 'Bo', isStoryteller: false }]);
    api.rejoin.mockResolvedValueOnce({ ok: false, status: 404, error: 'No such player.' });
    show();
    await userEvent.click(screen.getByRole('button', { name: "I'm already in this game" }));
    await userEvent.click(await screen.findByRole('button', { name: 'Bo' }));
    expect(await screen.findByText('No such player.')).toBeTruthy();
    expect(onJoined).not.toHaveBeenCalled();
  });
});

describe('a private game', () => {
  it('asks for the password first, takes Enter, and sends it with the join', async () => {
    api.names.mockImplementation(async (_code?: string, pw?: string): Promise<Result> =>
      pw === 'pw'
        ? { ok: true, status: 200, data: { players: [], hasStoryteller: false } }
        : { ok: false, status: 401, error: 'Wrong password.' },
    );
    show({ passwordRequired: true });
    expect(api.names).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(screen.getByLabelText('Password'), ' pw {Enter}');
    await userEvent.type(await screen.findByPlaceholderText('Name'), 'Ann');
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));
    expect(api.join).toHaveBeenCalledWith('home', expect.objectContaining({ password: 'pw' }));
  });

  it('tries the name list again while the server is busy or out of reach, and not after a refusal', async () => {
    api.names
      .mockResolvedValueOnce({ ok: false, status: 429, error: 'Too many requests. Try again shortly.' })
      .mockResolvedValueOnce({ ok: false, status: 0, error: 'Cannot reach the server.' });
    show();
    expect(await screen.findByText('Too many requests. Try again shortly.')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(await screen.findByText('Cannot reach the server.')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.queryByText('Cannot reach the server.')).toBeNull();
    expect(api.names).toHaveBeenCalledTimes(3);
    cleanup();
    api.names.mockClear();
    api.names.mockResolvedValueOnce({ ok: false, status: 401, error: 'Wrong password.' });
    show({ passwordRequired: true });
    await userEvent.type(screen.getByLabelText('Password'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Wrong password.')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(api.names).toHaveBeenCalledTimes(1);
  });
});
