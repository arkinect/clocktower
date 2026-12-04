// The app shell over a fake server: what a phone shows from first load to a game, and how it rides out the network.
// The store and router are the real ones; only the screens behind them are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PROTOCOL_VERSION } from '@ct/protocol';

/** A screen that shows which view it was given and sends commands the way every screen does. */
vi.mock('../../src/player/PlayerApp', async () => {
  const { Probe } = await import('./probe');
  return { PlayerApp: () => <Probe kind="player" /> };
});
vi.mock('../../src/storyteller/Console', async () => {
  const { Probe } = await import('./probe');
  return { default: ({ tab }: { tab: string | null }) => <Probe kind="storyteller" tab={tab} /> };
});
vi.mock('../../src/steward/Console', async () => {
  const { Probe } = await import('./probe');
  return { default: ({ tab }: { tab: string | null }) => <Probe kind="steward" tab={tab} /> };
});

import { App } from '../../src/app/App';

class FakeSocket {
  static readonly OPEN = 1;
  static made: FakeSocket[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }
  send(text: string) {
    this.sent.push(JSON.parse(text) as Record<string, unknown>);
  }
  close() {
    this.drop();
  }
  accept() {
    act(() => {
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    });
  }
  receive(m: Record<string, unknown>) {
    act(() => this.onmessage?.({ data: JSON.stringify({ v: PROTOCOL_VERSION, ...m }) }));
  }
  drop() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    act(() => this.onclose?.());
  }
  commands() {
    return this.sent.filter((m) => m['type'] === 'command');
  }
}
const sock = () => FakeSocket.made.at(-1) as FakeSocket;

/** What the fake server answers. `down` makes a call fail as a network error would. */
const server = {
  buildId: 'b1',
  passwordRequired: false,
  password: 'pw',
  configDown: 0,
  sessionDown: 0,
  session: null as string | null,
  players: [] as { id: string; name: string; isStoryteller: boolean }[],
  calls: [] as string[],
};

function reply(status: number, body: unknown) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
}

function fakeFetch(url: string, init: RequestInit = {}) {
  const method = init.method ?? 'GET';
  server.calls.push(`${method} ${url}`);
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  const headers = (init.headers ?? {}) as Record<string, string>;
  const allowed = (given: unknown) => !server.passwordRequired || given === server.password;
  if (url === '/api/config') {
    if (server.configDown > 0) {
      server.configDown -= 1;
      return Promise.reject(new TypeError('Failed to fetch'));
    }
    return reply(200, {
      publicUrl: '',
      defaultGame: 'home',
      passwordRequired: server.passwordRequired,
      buildId: server.buildId,
    });
  }
  if (url.endsWith('/session')) {
    if (server.sessionDown > 0) {
      server.sessionDown -= 1;
      return reply(503, { ok: false, error: 'Restarting' });
    }
    return reply(200, { playerId: server.session });
  }
  if (url.endsWith('/names')) {
    if (!allowed(headers['x-site-password'])) return reply(401, { ok: false, error: 'Wrong password.', retryMs: 1000 });
    return reply(200, { ok: true, players: server.players, hasStoryteller: false });
  }
  if (url.endsWith('/join')) {
    if (!allowed(body['password'])) return reply(401, { ok: false, error: 'Wrong password.' });
    server.session = 'p1';
    return reply(200, { ok: true, playerId: 'p1' });
  }
  if (url.endsWith('/rejoin')) {
    server.session = String(body['playerId']);
    return reply(200, { ok: true, playerId: body['playerId'] });
  }
  return reply(404, { ok: false, error: 'Not found' });
}

const playerView = { kind: 'player', players: [{ id: 'p1', name: 'Ann' }] };
const welcome = (buildId = 'b1') => ({ type: 'welcome', buildId, catalog: [], jinxes: [] });

/** The game open on this phone: socket accepted, welcomed, and a view sent. */
async function inGame(view: Record<string, unknown> = playerView) {
  server.session = 'p1';
  render(<App />);
  await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
  sock().accept();
  sock().receive(welcome());
  sock().receive({ type: 'view', view });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  FakeSocket.made = [];
  Object.assign(server, {
    buildId: 'b1',
    passwordRequired: false,
    configDown: 0,
    sessionDown: 0,
    session: null,
    players: [],
    calls: [],
  });
  history.replaceState(null, '', '/g/home');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loading', () => {
  it('opens the default game when the address names none', async () => {
    history.replaceState(null, '', '/');
    render(<App />);
    await waitFor(() => expect(location.pathname).toBe('/g/home'));
    expect(await screen.findByRole('button', { name: 'Join game' })).toBeTruthy();
  });

  it('keeps asking the server for its settings and for who this phone is, until it can answer', async () => {
    server.configDown = 2;
    server.sessionDown = 1;
    render(<App />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByText('Loading…')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(await screen.findByRole('button', { name: 'Join game' })).toBeTruthy();
    expect(server.calls.filter((c) => c === 'GET /api/config')).toHaveLength(3);
    expect(server.calls.filter((c) => c.endsWith('/session'))).toHaveLength(2);
  });
});

describe('joining', () => {
  it('a phone with no session joins, and the game opens on it', async () => {
    render(<App />);
    await userEvent.type(await screen.findByPlaceholderText('Name'), 'Ann');
    await userEvent.click(screen.getByRole('button', { name: 'Join game' }));
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    expect(sock().url).toBe(`ws://${location.host}/ws`);
    expect(screen.getByText('Connecting…')).toBeTruthy();
    sock().accept();
    expect(sock().sent[0]).toEqual({ v: PROTOCOL_VERSION, type: 'hello', buildId: 'b1' });
    sock().receive({ type: 'view', view: playerView });
    expect(screen.getByText('player screen')).toBeTruthy();
  });

  it('a wrong password is refused with the reason, and the right one lets the phone in', async () => {
    server.passwordRequired = true;
    server.players = [{ id: 'p9', name: 'Bo', isStoryteller: false }];
    render(<App />);
    const field = await screen.findByLabelText('Password');
    await userEvent.type(field, 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Wrong password.')).toBeTruthy();
    await userEvent.clear(field);
    await userEvent.type(field, 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await userEvent.click(await screen.findByRole('button', { name: "I'm already in this game" }));
    await userEvent.click(await screen.findByRole('button', { name: 'Bo' }));
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    expect(server.calls).toContain('POST /api/g/home/rejoin');
  });
});

describe('the connection', () => {
  it('lost, says so and comes back by itself, without asking who the phone is', async () => {
    await inGame();
    const asked = server.calls.length;
    sock().drop();
    expect(screen.getByText('Reconnecting…')).toBeTruthy();
    // The screen stays as it was while it reconnects.
    expect(screen.getByText('player screen')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(FakeSocket.made).toHaveLength(2);
    sock().accept();
    expect(screen.queryByText('Reconnecting…')).toBeNull();
    expect(server.calls).toHaveLength(asked);
  });

  it('refused before it ever opened, asks whether the session still holds, and goes back to joining if not', async () => {
    server.session = 'p1';
    render(<App />);
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    server.session = null;
    sock().drop();
    expect(await screen.findByText('You are no longer in this game. Join again to carry on.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Join game' })).toBeTruthy();
  });

  it('refused while the server cannot say who the phone is, keeps trying', async () => {
    server.session = 'p1';
    render(<App />);
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    server.sessionDown = 5;
    sock().drop();
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(FakeSocket.made).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Join game' })).toBeNull();
  });

  it('a player removed from the game is sent back to joining, told why, and the socket is closed', async () => {
    await inGame();
    const socket = sock();
    socket.receive({ type: 'removed' });
    expect(await screen.findByText('You are no longer in this game. Join again to carry on.')).toBeTruthy();
    expect(socket.readyState).toBe(3);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(FakeSocket.made).toHaveLength(1);
  });
});

describe('a new version', () => {
  it.each([
    ['the server runs another build', [welcome('b2')]],
    ['the server says to reload', [welcome(), { type: 'reload' }]],
  ])('is offered when %s, and can be put off', async (_why, messages) => {
    server.session = 'p1';
    render(<App />);
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    sock().accept();
    for (const m of messages) sock().receive(m);
    expect(screen.getByText(/A new version is ready/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/A new version is ready/)).toBeNull();
  });

  it('is not offered for the same build', async () => {
    await inGame();
    expect(screen.queryByText(/A new version is ready/)).toBeNull();
  });
});

describe('commands', () => {
  it('a refused one shows the server’s reason, and each of two at once gets its own answer', async () => {
    await inGame();
    await userEvent.click(screen.getByRole('button', { name: 'Send open_setup' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send start_night' }));
    const [first, second] = sock().commands();
    expect([first?.['command'], second?.['command']]).toEqual([{ type: 'open_setup' }, { type: 'start_night' }]);
    sock().receive({ type: 'ack', requestId: second?.['requestId'], ok: false, error: 'Not now.' });
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Not now.');
    expect(screen.getByText('start_night: refused')).toBeTruthy();
    expect(screen.getByText('open_setup: waiting (pending)')).toBeTruthy();
    sock().receive({ type: 'ack', requestId: first?.['requestId'], ok: true });
    expect(await screen.findByText('open_setup: done')).toBeTruthy();
  });

  it('is pending until answered; an accepted one shows nothing, and a shown refusal goes after a while', async () => {
    await inGame();
    await userEvent.click(screen.getByRole('button', { name: 'Send open_setup' }));
    expect(screen.getByText('open_setup: waiting (pending)')).toBeTruthy();
    const [first] = sock().commands();
    sock().receive({ type: 'ack', requestId: first?.['requestId'], ok: true });
    expect(await screen.findByText('open_setup: done')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Send open_setup' }));
    const second = sock().commands().at(-1);
    sock().receive({ type: 'ack', requestId: second?.['requestId'], ok: false });
    expect((await screen.findByRole('alert')).textContent).toBe('Something went wrong.');
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closes the connection when the game is left, and does not come back', async () => {
    await inGame();
    const socket = sock();
    cleanup();
    expect(socket.readyState).toBe(3);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(FakeSocket.made).toHaveLength(1);
  });

  it('sent while offline is refused at once, without reaching the server', async () => {
    await inGame();
    sock().drop();
    await userEvent.click(screen.getByRole('button', { name: 'Send open_setup' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Not connected. Try again in a moment.');
    expect(sock().commands()).toEqual([]);
  });

  it('names players from the view and roles from the catalog', async () => {
    server.session = 'p1';
    render(<App />);
    await waitFor(() => expect(FakeSocket.made).toHaveLength(1));
    sock().accept();
    sock().receive({ ...welcome(), catalog: [{ roleId: 'empath', name: 'Empath' }] });
    sock().receive({
      type: 'view',
      view: {
        kind: 'player',
        players: [
          { id: 'p1', name: 'Ann' },
          { id: 'p2', name: 'Bo' },
        ],
      },
    });
    expect(screen.getByText('names: Ann, Bo; roles: Empath')).toBeTruthy();
  });

  it('sends a move at the card table with no answer expected, and drops one made offline', async () => {
    await inGame();
    await userEvent.click(screen.getByRole('button', { name: 'Sit' }));
    expect(sock().sent.at(-1)).toEqual({ v: PROTOCOL_VERSION, type: 'cards', action: { type: 'sit' } });
    const before = sock().sent.length;
    sock().drop();
    await userEvent.click(screen.getByRole('button', { name: 'Sit' }));
    expect(sock().sent).toHaveLength(before);
  });

  it('the card table is cleared when the connection drops', async () => {
    await inGame();
    sock().receive({ type: 'cards', table: { seats: [] } });
    expect(screen.getByText('cards: open')).toBeTruthy();
    sock().drop();
    expect(screen.getByText('cards: none')).toBeTruthy();
  });
});

describe('the consoles', () => {
  it('the Storyteller is taken to their console, and the steward to theirs on the same tab', async () => {
    await inGame({ kind: 'storyteller', players: [] });
    await waitFor(() => expect(location.pathname).toBe('/g/home/storyteller'));
    expect(await screen.findByText('storyteller screen')).toBeTruthy();
    act(() => history.pushState(null, '', '/g/home/storyteller/setup'));
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    expect(await screen.findByText('storyteller screen, tab setup')).toBeTruthy();
    sock().receive({ type: 'view', view: { kind: 'steward', players: [] } });
    await waitFor(() => expect(location.pathname).toBe('/g/home/steward/setup'));
    expect(await screen.findByText('steward screen, tab setup')).toBeTruthy();
    sock().receive({ type: 'view', view: playerView });
    await waitFor(() => expect(location.pathname).toBe('/g/home'));
  });
});
