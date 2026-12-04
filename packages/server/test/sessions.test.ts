// Sessions on their own: the cookie, expiry at start-up, the cap per player, dropping, and the site password.
import { describe, expect, it } from 'vitest';
import {
  cookieHeader,
  passwordMatches,
  readCookie,
  SESSION_SECONDS,
  SESSIONS_PER_PLAYER,
  Sessions,
} from '../src/auth/sessions';
import { Store } from '../src/store/store';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

describe('the cookie', () => {
  it('is read by name among others, and an empty one is no session', () => {
    expect(readCookie('a=1; ct_session=tok; b=2')).toBe('tok');
    expect(readCookie('ct_session=; ct_session=tok')).toBe('tok');
    expect(readCookie('ct_session=')).toBeNull();
    expect(readCookie('other=tok')).toBeNull();
  });

  it('is marked Secure only when asked', () => {
    expect(cookieHeader('tok', false)).not.toContain('Secure');
    expect(cookieHeader('tok', true)).toMatch(/; Secure$/);
  });
});

describe('sessions', () => {
  it('older than their age are dropped from the store at start-up', () => {
    const store = new Store(':memory:');
    store.addSession({ hash: 'old', code: 'g', playerId: 'p', createdAt: NOW - SESSION_SECONDS * 1000 - 1 });
    store.addSession({ hash: 'new', code: 'g', playerId: 'p', createdAt: NOW - DAY });
    new Sessions(store, NOW);
    expect(store.sessions().map((s) => s.hash)).toEqual(['new']);
  });

  it("are capped per player in one game, not counting their sessions elsewhere or anyone else's", () => {
    const sessions = new Sessions(new Store(':memory:'), NOW);
    const mine = Array.from({ length: SESSIONS_PER_PLAYER }, () => sessions.issue('g', 'p', NOW));
    sessions.issue('g', 'q', NOW);
    sessions.issue('h', 'p', NOW);
    expect(mine.map((t) => sessions.find(t, NOW)?.playerId)).toEqual(mine.map(() => 'p'));
    sessions.issue('g', 'p', NOW);
    expect(sessions.find(mine[0] as string, NOW)).toBeNull();
  });

  it("are dropped for one player in one game, or for a whole game, and nobody else's", () => {
    const sessions = new Sessions(new Store(':memory:'), NOW);
    const t = {
      gp: sessions.issue('g', 'p', NOW),
      gq: sessions.issue('g', 'q', NOW),
      hp: sessions.issue('h', 'p', NOW),
      kp: sessions.issue('k', 'p', NOW),
    };
    const held = () =>
      Object.entries(t)
        .filter(([, token]) => sessions.find(token, NOW))
        .map(([k]) => k);
    sessions.drop('g', 'p');
    expect(held()).toEqual(['gq', 'hp', 'kp']);
    sessions.dropGame('h');
    expect(held()).toEqual(['gq', 'kp']);
  });
});

describe('the site password', () => {
  it('is matched only by the same string', () => {
    expect(passwordMatches('pw', 'pw')).toBe(true);
    expect(passwordMatches('px', 'pw')).toBe(false);
    expect(passwordMatches(123, 'pw')).toBe(false);
  });
});
