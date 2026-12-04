// Tabs are addresses: what a path means, and moving between them without a page load.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigate, parseRoute } from '../../src/app/router';

afterEach(() => vi.restoreAllMocks());

describe('the router', () => {
  it('reads a game, a console and a tab from the path, and nothing else', () => {
    expect(parseRoute('/g/home')).toEqual({ code: 'home', console: null, tab: null });
    expect(parseRoute('/g/my%20game/storyteller/day/')).toEqual({
      code: 'my game',
      console: 'storyteller',
      tab: 'day',
    });
    expect(parseRoute('/g/home/steward')).toEqual({ code: 'home', console: 'steward', tab: null });
    for (const path of ['/', '/g/', '/g/home/admin', '/x/home', '/g/home/storyteller/day/more']) {
      expect(parseRoute(path), path).toBeNull();
    }
  });

  it('adds to the history, or replaces the entry, and does nothing for the page already shown', () => {
    history.replaceState(null, '', '/g/a');
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    navigate('/g/a');
    expect(push).not.toHaveBeenCalled();
    navigate('/g/b');
    expect(location.pathname).toBe('/g/b');
    expect(push).toHaveBeenCalledTimes(1);
    navigate('/g/c', true);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(location.pathname).toBe('/g/c');
  });
});
