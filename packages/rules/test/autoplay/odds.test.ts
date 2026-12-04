// The odds of what the app draws in place of a Storyteller, over many nights.
import { describe, expect, it } from 'vitest';
import { roleId, type RoleId } from '@ct/protocol';
import { findRole, resolveNight, type GameStateT } from '../../src';
import { clone } from '../../src/util/clone';
import { autoCast, type AutoGame } from '../helpers/autoplay';
import { pid } from '../helpers/game';
import { MINION, OUT, TOWN } from '../helpers/plain';
import { auto } from './lib';

const r = (x: string) => roleId(x);

/** This night's resolution from a fresh seed. */
function seeded(g: AutoGame, seed: number): GameStateT {
  const s = clone(g.state) as GameStateT;
  if (s.phase.kind === 'night') s.phase.seed = seed * 104729 + 13;
  return s;
}

const tally = <T>(n: number, draw: (seed: number) => T) => {
  const out = new Map<T, number>();
  for (let i = 1; i <= n; i++) {
    const x = draw(i);
    out.set(x, (out.get(x) ?? 0) + 1);
  }
  return out;
};

const abilityOf = (g: { state: GameStateT }, role: string) =>
  [...g.state.abilities.values()].find((a) => a.roleId === role)?.id as never;

/** Everyone presses done, and the night is in. */
function closed(g: AutoGame, actions: Record<string, string[]> = {}) {
  for (const id of g.ids) {
    const spec = g.view(id).me.actions[0];
    const name = Object.keys(actions).find((x) => pid(x) === id);
    const values = name ? (actions[name] as string[]).map((x) => (findRole(x as RoleId) ? x : pid(x))) : null;
    const choice = values ? { values } : { decline: true, values: [] };
    if (name && spec) g.as(id, { type: 'submit_night', actions: { [spec.key]: choice } });
    else g.sw({ type: 'set_away', playerId: id, away: true });
  }
  return g.autopilot();
}

const told = (s: GameStateT, who: string) => {
  const row = resolveNight(s).results.find((x) => x.playerId === pid(who));
  return { final: row?.final.join(' ') ?? '', truth: row?.truth.join(' ') ?? '' };
};

describe('impaired information', () => {
  it('is true one time in four, and otherwise any of the false answers', () => {
    const g = autoCast(
      { ann: r('empath'), bo: r('imp'), cy: MINION[0] as RoleId, di: TOWN[0] as RoleId, ed: TOWN[1] as RoleId },
      { open: (x) => void x.st({ type: 'add_condition', target: pid('ann'), condition: 'drunk' }) },
    );
    closed(g);
    const n = 2000;
    const seen = tally(n, (i) => told(seeded(g, i), 'ann').final);
    const truth = told(g.state, 'ann').truth;
    expect((seen.get(truth) ?? 0) / n).toBeGreaterThan(0.2);
    expect((seen.get(truth) ?? 0) / n).toBeLessThan(0.3);
    expect(seen.size).toBe(3);
    for (const [k, v] of seen) if (k !== truth) expect(v / n).toBeGreaterThan(0.3);
  });

  it('is always something the Grandmother could be told', () => {
    const g = autoCast(
      {
        ann: r('grandmother'),
        bo: r('imp'),
        cy: MINION[0] as RoleId,
        di: r('empath'),
        ed: TOWN[1] as RoleId,
        flo: r('butler'),
      },
      { open: (x) => void x.st({ type: 'add_condition', target: pid('ann'), condition: 'drunk' }) },
    );
    closed(g, { flo: ['ann'] });
    const n = 1500;
    let honest = 0;
    let goodLied = 0;
    for (let i = 1; i <= n; i++) {
      const { final, truth } = told(seeded(g, i), 'ann');
      const role = [...g.state.script].find((x) => final.includes(findRole(x)?.name as string)) as RoleId;
      expect(findRole(role)?.type, final).toMatch(/townsfolk|outsider/);
      expect(final).not.toMatch(/\bann\b/i);
      expect(final).not.toContain('Grandmother');
      const real = [...g.state.players.values()].find((p) => final.toLowerCase().includes(p.name.toLowerCase()));
      if (real?.character === role) honest += 1;
      else if (real?.alignment === 'good') goodLied += 1;
      // Told something true, that is the truth the Review tab and the story show; otherwise there is none to show.
      expect(truth, final).toBe(real?.character === role ? final : '(impaired: no grandchild is recorded)');
    }
    expect(honest / n).toBeGreaterThan(0.2);
    expect(honest / n).toBeLessThan(0.31);
    // A lie may name a good player with a character they don't have.
    expect(goodLied).toBeGreaterThan(0);
  });
});

describe('the Godfather', () => {
  it('drunk, is told the truth one time in four, or any wrong list of as many Outsiders or one more or fewer', () => {
    // Three Outsiders on the script, two in play: six wrong lists.
    const g = autoCast(
      { ann: r('godfather'), bo: r('recluse'), cy: r('imp'), di: OUT[0] as RoleId, ed: TOWN[0] as RoleId },
      {
        setup(x) {
          const script = x.state.script.filter((id) => findRole(id)?.type !== 'outsider' || id === OUT[1]);
          x.st({ type: 'set_script', roleIds: [...script, r('recluse'), OUT[0] as RoleId] });
          x.st({ type: 'set_setup_field', abilityId: abilityOf(x, 'godfather'), field: 'outsiders', value: '+1' });
        },
        open: (x) => void x.st({ type: 'add_condition', target: pid('ann'), condition: 'drunk' }),
      },
    );
    closed(g);
    const n = 1400;
    const seen = tally(n, (i) => told(seeded(g, i), 'ann').final);
    const truth = told(g.state, 'ann').truth;
    expect(truth).toBe('Outsiders in play: Recluse, Out 1');
    const lies = ['Recluse', 'Out 1', 'Out 2', 'Recluse, Out 2', 'Out 1, Out 2', 'Recluse, Out 1, Out 2'].map(
      (x) => `Outsiders in play: ${x}`,
    );
    expect([...seen.keys()].filter((x) => x !== truth).sort()).toEqual(lies.sort());
    expect((seen.get(truth) ?? 0) / n).toBeGreaterThan(0.2);
    expect((seen.get(truth) ?? 0) / n).toBeLessThan(0.3);
  });
});

describe('the Grandmother', () => {
  it('is given any good player as her grandchild, the Drunk too', () => {
    const g = autoCast(
      { ann: r('grandmother'), bo: r('drunk'), cy: r('imp'), di: TOWN[0] as RoleId, ed: MINION[0] as RoleId },
      { setup: (x) => void x.st({ type: 'set_believed', playerId: pid('bo'), roleId: TOWN[1] as RoleId }) },
    );
    closed(g);
    const seen = tally(40, (i) => told(seeded(g, i), 'ann').final);
    expect([...seen.keys()].sort()).toEqual([
      'Your grandchild is bo, the Drunk.',
      'Your grandchild is di, the Town 1.',
    ]);
  });
});

describe('the Balloonist', () => {
  it('impaired, names a player of a different type from last night only about one time in four', () => {
    const s = auto({ ann: 'balloonist', bo: 'poisoner', cy: 'imp', di: 't1', ed: 't2', flo: 'o1', gus: 't3' })
      .night()
      .dusk()
      .done({ bo: ['ann'] });
    const last = (s.g.state.abilities.get(abilityOf(s.g, 'balloonist')) as { state: { last: string | null } }).state
      .last;
    expect(last).not.toBeNull();
    const n = 400;
    let differs = 0;
    for (let i = 1; i <= n; i++) {
      const named = told(seeded(s.g, i), 'ann').final;
      const p = [...s.g.state.players.values()].find((x) => x.name.toLowerCase() === named.toLowerCase());
      expect(p, named).toBeDefined();
      if (findRole(p?.character as RoleId)?.type !== last) differs += 1;
    }
    expect(differs / n).toBeGreaterThan(0.15);
    expect(differs / n).toBeLessThan(0.35);
  });
});

describe('Mathematician', () => {
  it('counts an impaired ability only when it went wrong', () => {
    const g = autoCast({
      ann: r('empath'),
      bo: r('imp'),
      cy: r('poisoner'),
      di: r('mathematician'),
      ed: TOWN[1] as RoleId,
      flo: TOWN[2] as RoleId,
    });
    closed(g, { cy: ['ann'] });
    let honest = 0;
    for (let i = 1; i <= 300; i++) {
      const s = seeded(g, i);
      const { final, truth } = told(s, 'ann');
      const count = told(s, 'di').final;
      if (final === truth) honest += 1;
      expect(count, `${final} / ${truth}`).toContain(final === truth ? '0' : '1');
    }
    expect(honest).toBeGreaterThan(40);
  });
});

describe('a starpass', () => {
  it('goes to any living Minion, evenly', () => {
    const g = autoCast({
      ann: r('imp'),
      bo: MINION[0] as RoleId,
      cy: MINION[1] as RoleId,
      di: TOWN[0] as RoleId,
      ed: TOWN[1] as RoleId,
      flo: TOWN[2] as RoleId,
    });
    closed(g).wait(31).sw({ type: 'call_dawn' }).as(g.steward, { type: 'execute', playerId: null, yes: [] });
    g.sw({ type: 'begin_night' });
    closed(g, { ann: ['ann'] });
    const heirs = tally(400, (i) => {
      const after = resolveNight(seeded(g, i)).after;
      return [...after.players.values()].find((p) => p.character === 'imp' && p.life.alive)?.name ?? '';
    });
    expect([...heirs.keys()].sort()).toEqual(['bo', 'cy']);
    for (const v of heirs.values()) expect(v).toBeGreaterThan(150);
  });
});
