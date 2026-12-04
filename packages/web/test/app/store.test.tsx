// The store itself: the address it connects to, who it tells of a change, and what it needs around it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PROTOCOL_VERSION } from '@ct/protocol';
import { GameStore, useGame } from '../../src/app/store';

class FakeSocket {
  static made: FakeSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }
  send() {}
  close() {}
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  FakeSocket.made = [];
});

describe('the store', () => {
  it('connects over wss on an https page, and ws otherwise, to the host it came from', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('location', { protocol: 'https:', host: 'clock.example' });
    new GameStore('home', 'b1').start();
    vi.stubGlobal('location', { protocol: 'http:', host: '192.168.1.5:8080' });
    new GameStore('home', 'b1').start();
    expect(FakeSocket.made.map((s) => s.url)).toEqual(['wss://clock.example/ws', 'ws://192.168.1.5:8080/ws']);
  });

  it('tells each listener of a change until it stops listening', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const store = new GameStore('home', 'b1');
    store.start();
    const heard = vi.fn();
    const stop = store.subscribe(heard);
    const socket = FakeSocket.made[0] as FakeSocket;
    socket.onmessage?.({ data: JSON.stringify({ v: PROTOCOL_VERSION, type: 'reload' }) });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.getState().reload).toBe(true);
    stop();
    socket.onmessage?.({ data: JSON.stringify({ v: PROTOCOL_VERSION, type: 'cards', table: null }) });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('cannot be read outside a game', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Reader = () => <p>{useGame().status}</p>;
    expect(() => render(<Reader />)).toThrow('useGame needs a GameProvider');
  });
});
