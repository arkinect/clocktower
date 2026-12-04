// Joining, names, the Storyteller's seat, and taking a player out before the game starts.
import { describe, expect, it } from 'vitest';
import type { PlayerId } from '@ct/protocol';
import { pid, seated, ST, TestGame } from '../helpers/game';
import { scene } from '../scenario';

const join = (g: TestGame, id: PlayerId, name: string, wantsStoryteller = false) =>
  g.tryAs(null, { type: 'join', id, name, rolePreference: 'none', wantsStoryteller });

describe('names', () => {
  it('control characters go, runs of spaces become one, and the ends are trimmed', () => {
    const g = new TestGame();
    expect(join(g, pid('a'), '  Ann\u0000 \u0007\u007f  Lee\t\n ').ok).toBe(true);
    expect(g.player(pid('a')).name).toBe('Ann Lee');
  });

  it('a name of 1 to 24 characters, once cleaned', () => {
    const g = new TestGame();
    expect(join(g, pid('a'), 'x').ok).toBe(true);
    expect(join(g, pid('b'), 'y'.repeat(24)).ok).toBe(true);
    expect(join(g, pid('c'), 'z'.repeat(25))).toMatchObject({
      ok: false,
      error: 'Enter a name of 1 to 24 characters.',
    });
    expect(join(g, pid('d'), ' \u0001 ').ok).toBe(false);
    // Spaces count only once collapsed.
    expect(join(g, pid('e'), `${'w'.repeat(12)}     ${'w'.repeat(11)}`).ok).toBe(true);
  });

  it('a name already in use, in any case, is refused, except a rename to your own', () => {
    const g = seated(['ann', 'bo']);
    expect(join(g, pid('cy'), 'ANN')).toMatchObject({ ok: false, error: expect.stringMatching(/already taken/) });
    join(g, pid('zed'), 'Zed');
    expect(join(g, pid('zz'), 'zED').ok).toBe(false);
    // The same player joining again under another name.
    expect(join(g, pid('zed'), 'Zara')).toMatchObject({ ok: false, error: 'That player already exists.' });
    expect(g.rejected(ST, { type: 'rename_player', playerId: pid('bo'), name: 'Ann' })).toBe('That name is taken.');
    g.st({ type: 'rename_player', playerId: pid('ann'), name: 'ANN' });
    expect(g.player(pid('ann')).name).toBe('ANN');
    expect(g.rejected(ST, { type: 'rename_player', playerId: pid('ann'), name: '\u0001' })).toBe('Invalid name.');
    expect(g.rejected(ST, { type: 'rename_player', playerId: pid('zz'), name: 'Zed' })).toBe('Invalid name.');
  });
});

describe('joining and the Storyteller', () => {
  it('a new player has not seen a character; setup seats everyone in the order they joined', () => {
    const g = new TestGame();
    join(g, ST, 'Storyteller', true);
    for (const n of ['cy', 'ann', 'bo']) join(g, pid(n), n);
    expect(g.player(pid('cy')).hasSeenRole).toBe(false);
    g.st({ type: 'open_setup' });
    expect(g.state.seats.map((x) => x.playerId)).toEqual([pid('cy'), pid('ann'), pid('bo')]);
  });

  it('who joins during setup takes the next seat; the reply says whether they are the Storyteller', () => {
    const g = seated(['ann', 'bo']);
    const res = join(g, pid('cy'), 'cy');
    expect(res.ok && res.data).toEqual({ playerId: pid('cy'), isStoryteller: false });
    expect(g.state.seats.map((x) => x.playerId)).toEqual([pid('ann'), pid('bo'), pid('cy')]);
    const lobby = new TestGame();
    const st = join(lobby, ST, 'Storyteller', true);
    expect(st.ok && st.data).toEqual({ playerId: ST, isStoryteller: true });
  });

  it('asking to be Storyteller when there is one already seats you as a player; claiming the role in the lobby leaves you unseated', () => {
    const g = seated(['bo']);
    g.as(null, { type: 'join', id: pid('zed'), name: 'zed', rolePreference: 'none', wantsStoryteller: true });
    expect(g.state.seats.map((x) => x.playerId)).toEqual([pid('bo'), pid('zed')]);
    const lobby = new TestGame();
    for (const n of ['ann', 'bo', 'cy']) join(lobby, pid(n), n);
    lobby.as(pid('ann'), { type: 'claim_storyteller' });
    expect(lobby.rejected(pid('bo'), { type: 'claim_storyteller' })).toBe('There is already a Storyteller.');
    lobby.as(pid('ann'), { type: 'open_setup' });
    expect(lobby.state.seats.map((x) => x.playerId)).toEqual([pid('bo'), pid('cy')]);
  });
});

describe('taking a player out', () => {
  it('takes their seat and the abilities they hold; not the Storyteller', () => {
    const s = scene({ ann: 'imp', bo: 'empath', cy: 'poisoner', di: 't1', ed: 't2' });
    s.g.st({ type: 'remove_player', playerId: pid('bo') });
    expect(s.state.seats.map((x) => x.playerId)).not.toContain(pid('bo'));
    expect([...s.state.abilities.values()].some((a) => a.holder.kind === 'player' && a.holder.id === pid('bo'))).toBe(
      false,
    );
    expect(s.state.players.has(pid('ann'))).toBe(true);
    expect(s.g.rejected(ST, { type: 'remove_player', playerId: ST })).toBe('The Storyteller cannot be removed.');
    expect(s.g.rejected(ST, { type: 'remove_player', playerId: pid('zz') })).toBe('No such player.');
  });
});
