// The store on its own: where it keeps its file, sessions dropped per player, and closing.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Store } from '../src/store/store';

const session = (hash: string, code: string, playerId: string) => ({ hash, code, playerId, createdAt: 1 });

describe('the store', () => {
  it('makes its folder when there is none yet', () => {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), 'ct-store-')), 'a', 'b');
    const store = new Store(dir);
    store.close();
    expect(existsSync(path.join(dir, 'clocktower.db'))).toBe(true);
  });

  it('kept in memory, makes no folder', () => {
    rmSync(':memory:', { recursive: true, force: true });
    new Store(':memory:').close();
    expect(existsSync(':memory:')).toBe(false);
  });

  it("drops one player's sessions in one game, and no others", () => {
    const store = new Store(':memory:');
    store.addSession(session('h1', 'g1', 'p1'));
    store.addSession(session('h2', 'g1', 'p1'));
    store.addSession(session('h3', 'g1', 'p2'));
    store.addSession(session('h4', 'g2', 'p1'));
    store.dropSessions('g1', 'p1');
    expect(
      store
        .sessions()
        .map((s) => s.hash)
        .sort(),
    ).toEqual(['h3', 'h4']);
    store.close();
  });

  it('once closed, is closed', () => {
    const store = new Store(':memory:');
    store.close();
    expect(() => store.sessions()).toThrow(/not open/);
  });
});
