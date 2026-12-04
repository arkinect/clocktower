// The complete deal: legal for every size of table, at the odds written down, and refused only for public reasons.
import { describe, expect, it } from 'vitest';
import { roleId } from '@ct/protocol';
import { deal, findRole } from '../../src';
import { actualCounts, setupChecklist, setupWarnings, targetCounts } from '../../src/setup/rules';
import { autoScript, table, type AutoGame } from '../helpers/autoplay';
import { pid } from '../helpers/game';
import { auto } from './lib';

const deals = (g: AutoGame, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const s = deal(g.state, i * 7919 + 1);
    if (!s) throw new Error('no deal');
    return s;
  });
const inPlay = (s: AutoGame['state']) => [...s.players.values()].map((p) => p.character as string);

describe('the deal', () => {
  it('is complete and legal for every number of players', () => {
    for (let n = 5; n <= 15; n++) {
      for (const s of deals(table(n), 15)) {
        const label = `${n} players`;
        const roles = inPlay(s).map((x) => roleId(x));
        expect(
          setupChecklist(s).filter((c) => !c.done),
          label,
        ).toEqual([]);
        expect(setupWarnings(s), label).toEqual([]);
        expect(actualCounts(s), label).toEqual(targetCounts(s, n, roles).counts);
      }
    }
  }, 60_000);

  it('never deals the Vigormortis with the Scarlet Woman', () => {
    const keep = ['vigormortis', 'imp', 'scarlet_woman', 'poisoner'];
    const script = autoScript().filter((r) => {
      const type = findRole(r)?.type;
      return (type !== 'demon' && type !== 'minion') || keep.includes(r);
    });
    // Five players: the chart has no Outsider for the Vigormortis to take away, and it is dealt all the same.
    const all = deals(table(5, script), 120).map(inPlay);
    expect(all.some((d) => d.includes('vigormortis') && d.includes('scarlet_woman'))).toBe(false);
    expect(all.some((d) => d.includes('vigormortis'))).toBe(true);
    expect(all.some((d) => d.includes('scarlet_woman'))).toBe(true);
  });

  it('leaves out any character the Storyteller had held for themselves before autoplay', () => {
    const g = table(7);
    const s = deal({ ...g.state, storytellerCharacters: [roleId('spirit_of_ivory')] }, 1);
    expect(s?.storytellerCharacters).toEqual([]);
  });

  it('draws the characters evenly, whoever asked for what', () => {
    // With an Outsider in the chart: the Vigormortis takes one away.
    const g = table(8);
    const seen = new Map<string, number>();
    for (const s of deals(g, 600)) {
      const demon = inPlay(s).find((r) => findRole(r as never)?.type === 'demon') as string;
      seen.set(demon, (seen.get(demon) ?? 0) + 1);
    }
    const demons = autoScript().filter((r) => findRole(r)?.type === 'demon');
    expect(seen.size).toBe(demons.length);
    for (const d of demons) expect(seen.get(d)).toBeGreaterThan(600 / demons.length / 2);
  });

  it('gives a character twice as often to a player who asked for its type', () => {
    const script = autoScript().filter((r) => !['lil_monsta', 'marionette'].includes(r));
    const g = table(7, script);
    const ann = g.player(pid('n3'));
    g.state = { ...g.state, players: new Map(g.state.players).set(ann.id, { ...ann, rolePreference: 'demon' }) };
    const demons = deals(g, 1500).filter(
      (s) => findRole(s.players.get(ann.id)?.character as never)?.type === 'demon',
    ).length;
    // 2 in 8, against 1 in 7.
    expect(demons / 1500).toBeGreaterThan(0.215);
    expect(demons / 1500).toBeLessThan(0.285);
  });

  it('starts from the steward’s counts, and lets characters change them', () => {
    const g = table(10);
    g.sw({ type: 'steward_counts', counts: [6, 1, 2, 1] });
    for (const s of deals(g, 60)) {
      expect(setupChecklist(s).every((c) => c.done)).toBe(true);
      if (
        inPlay(s).includes('baron') &&
        !inPlay(s).some((r) => ['balloonist', 'godfather', 'huntsman', 'vigormortis'].includes(r))
      ) {
        expect(actualCounts(s)).toEqual([4, 3, 2, 1]);
      }
    }
    expect(g.rejected(g.steward, { type: 'steward_counts', counts: [7, 1, 2, 0] })).toBe('There must be 1 Demon.');
    expect(g.rejected(g.steward, { type: 'steward_counts', counts: [6, 1, 1, 1] })).toMatch(/add up/);
  });

  it('draws the Balloonist’s and the Godfather’s Outsiders either way', () => {
    const script = autoScript();
    const outsiders = (role: string, field: string) => {
      const out = new Set<string>();
      for (const s of deals(table(9, script), 800)) {
        const a = [...s.abilities.values()].find((x) => x.roleId === role && !x.perceivedOnly);
        const holder = a?.holder.kind === 'player' ? s.players.get(a.holder.id) : null;
        if (holder?.character !== role) continue;
        out.add((a?.state as { setup: Record<string, string> }).setup[field] as string);
      }
      return [...out].sort();
    };
    expect(outsiders('balloonist', 'outsiders')).toEqual(['+0', '+1']);
    expect(outsiders('godfather', 'outsiders')).toEqual(['+1', '-1']);
  });

  it('draws the red herring from every good player, the Fortune Teller and the Drunk too', () => {
    const kinds = new Set<string>();
    for (const s of deals(table(8), 1500)) {
      const ft = [...s.abilities.values()].find((a) => a.roleId === 'fortune_teller');
      const herring = (ft?.state as { setup?: { herring?: string } } | undefined)?.setup?.herring;
      if (herring) kinds.add(s.players.get(herring as never)?.character as string);
    }
    expect(kinds).toContain('fortune_teller');
    expect(kinds).toContain('drunk');
  });

  it('draws a red herring for a Fortune Teller gained later, by the Philosopher, from the good players', () => {
    const s = auto(
      { ann: 'imp', bo: 'm1', cy: 'philosopher', di: 't2', ed: 't3', flo: 't4', gus: 'o1' },
      { setup: (g) => void g.st({ type: 'set_script', roleIds: [...g.state.script, roleId('fortune_teller')] }) },
    );
    s.night({ cy: ['fortune_teller'] }, { cy: ['di', 'ed'] });
    const ft = [...s.g.state.abilities.values()].find((a) => a.roleId === 'fortune_teller');
    const herring = (ft?.state as { setup?: { herring?: string } } | undefined)?.setup?.herring;
    expect(['cy', 'di', 'ed', 'flo', 'gus'].map(pid)).toContain(herring);
  });

  it('draws no second red herring when a Fortune Teller in play already has one', () => {
    const s = auto(
      { ann: 'imp', bo: 'm1', cy: 'philosopher', di: 'fortune_teller', ed: 't3', flo: 't4', gus: 'o1' },
      {
        setup(g) {
          const ft = [...g.state.abilities.values()].find((a) => a.roleId === 'fortune_teller');
          g.st({ type: 'set_setup_field', abilityId: ft?.id as never, field: 'herring', value: pid('ed') });
        },
      },
    );
    s.night({ cy: ['fortune_teller'], di: ['ed', 'flo'] }, { cy: ['di', 'ed'] });
    const herrings = [...s.g.state.abilities.values()]
      .filter((a) => a.roleId === 'fortune_teller')
      .map((a) => (a.state as { setup?: { herring?: string } } | undefined)?.setup?.herring ?? null);
    expect(herrings).toEqual([pid('ed'), null]);
  });

  it('draws the bluffs evenly, not Townsfolk only', () => {
    const types = new Set<string>();
    for (const s of deals(table(8), 60)) for (const b of s.setup.bluffs) types.add(findRole(b)?.type as string);
    expect([...types].sort()).toEqual(['outsider', 'townsfolk']);
  });

  it('is refused by a script that is too short, in words about the script', () => {
    const g = table(
      8,
      autoScript().filter((r) => findRole(r)?.type !== 'outsider'),
    );
    expect(g.console().setup.fit).toEqual(['Not enough Outsiders: 0 on the script, 1 needed.']);
    expect(g.rejected(g.steward, { type: 'deal' })).toBe('Not enough Outsiders: 0 on the script, 1 needed.');
    expect(table(4).rejected(pid('n0'), { type: 'deal' })).toBe('Autoplay needs 5 to 15 players.');
  });

  it('is refused before everyone is seated, and by a script short of two types, naming both', () => {
    const g = table(7);
    g.sw({ type: 'steward_seating', order: g.ids.slice(1) });
    expect(g.rejected(g.steward, { type: 'deal' })).toBe('Seat everyone first.');
    const type = (t: string) => autoScript().filter((r) => findRole(r)?.type === t);
    const short = table(8, [...type('townsfolk').slice(0, 4), ...type('minion'), roleId('imp')]);
    const fit = short.console().setup.fit;
    expect(fit).toHaveLength(2);
    expect(short.rejected(short.steward, { type: 'deal' })).toBe(fit.join(' '));
  });

  it('is refused by a script with too few good characters left over for the Demon’s three bluffs', () => {
    const type = (t: string) => autoScript().filter((r) => findRole(r)?.type === t);
    // Seven players: five Townsfolk and no Outsider in play, so five in play and three bluffs make eight.
    const g = table(7, [...type('townsfolk').slice(0, 7), ...type('minion'), roleId('imp')]);
    const fit = 'Not enough good characters for 3 bluffs: 7 on the script, 8 needed.';
    expect(g.console().setup.fit).toEqual([fit]);
    expect(g.rejected(g.steward, { type: 'deal' })).toBe(fit);
    expect(table(7, [...type('townsfolk').slice(0, 8), ...type('minion'), roleId('imp')]).console().setup.fit).toEqual(
      [],
    );
    // A Demon that is given no bluffs needs none.
    if (!autoScript().includes(roleId('lil_monsta'))) throw new Error('Lil’ Monsta is not in autoplay');
    const monsta = [...type('townsfolk').slice(0, 7), ...type('minion'), roleId('lil_monsta')];
    expect(table(7, monsta).console().setup.fit).toEqual([]);
  });

  it('is refused for more than 15 players', () => {
    expect(table(16).console().setup.fit).toEqual(['Autoplay needs 5 to 15 players.']);
    expect(table(15).console().setup.fit).toEqual([]);
  });

  it('counts the Outsiders, on the script and in play, among the good characters the bluffs need', () => {
    const type = (t: string) => autoScript().filter((r) => findRole(r)?.type === t);
    const evil = [...type('minion'), roleId('imp')];
    // Eight players: five Townsfolk and an Outsider in play, and three bluffs, make nine.
    expect(
      table(8, [...type('townsfolk').slice(0, 6), ...type('outsider').slice(0, 2), ...evil]).console().setup.fit,
    ).toEqual(['Not enough good characters for 3 bluffs: 8 on the script, 9 needed.']);
    expect(
      table(8, [...type('townsfolk').slice(0, 7), ...type('outsider').slice(0, 2), ...evil]).console().setup.fit,
    ).toEqual([]);
    // A Demon that is given bluffs may be drawn, beside one that is not.
    const both = [...type('townsfolk').slice(0, 7), ...type('minion'), roleId('imp'), roleId('lil_monsta')];
    expect(table(7, both).console().setup.fit).toEqual([
      'Not enough good characters for 3 bluffs: 7 on the script, 8 needed.',
    ]);
  });

  it('draws again, without failing, when a Drunk has no Townsfolk left to believe', () => {
    const town = autoScript().filter(
      (r) => findRole(r)?.type === 'townsfolk' && !['balloonist', 'huntsman'].includes(r),
    );
    const g = table(8, [...town.slice(0, 5), roleId('drunk'), roleId('goon'), roleId('poisoner'), roleId('imp')]);
    expect(deal(g.state, 1)).toBeNull();
  });

  it("makes up the Mezepheles' word", () => {
    const type = (t: string) => autoScript().filter((r) => findRole(r)?.type === t);
    const g = table(7, [...type('townsfolk'), ...type('outsider'), roleId('mezepheles'), roleId('imp')]);
    for (const s of deals(g, 5)) {
      const a = [...s.abilities.values()].find((x) => x.roleId === roleId('mezepheles'));
      expect((a?.state as { setup: Record<string, string> }).setup['word']).toMatch(/^\S+$/);
    }
  });

  it("draws Lil' Monsta's Minion from the Minions not in play, the Marionette aside, with that Minion's own choices", () => {
    const type = (t: string) => autoScript().filter((r) => findRole(r)?.type === t);
    const g = table(7, [...type('townsfolk'), ...type('outsider'), ...type('minion'), roleId('lil_monsta')]);
    const chosen = new Set<string>();
    for (const s of deals(g, 40)) {
      const a = [...s.abilities.values()].find((x) => x.roleId === roleId('lil_monsta'));
      const setup = (a?.state as { setup?: Record<string, string | null> } | undefined)?.setup ?? {};
      const minion = setup['minion'] as string;
      expect(findRole(minion as never)?.type, minion).toBe('minion');
      expect(minion).not.toBe('marionette');
      expect(inPlay(s)).not.toContain(minion);
      if (minion === 'godfather') expect(['+1', '-1']).toContain(setup['godfather:outsiders']);
      // Only that Minion's choices are made, and the Demon's player is given no bluffs.
      expect(Object.keys(setup).filter((k) => k !== 'minion' && !k.startsWith(`${minion}:`))).toEqual([]);
      expect(s.setup.bluffs).toEqual([]);
      chosen.add(minion);
    }
    expect(chosen).toContain('godfather');
  });

  it('says so when no legal set of characters can be drawn', () => {
    const type = (t: string) => autoScript().filter((r) => findRole(r)?.type === t);
    // The Godfather is the only Minion, and must add or remove an Outsider: there are none to add, and none to remove
    // (the Balloonist, which could add one, is left out).
    const town = type('townsfolk').filter((r) => r !== roleId('balloonist'));
    const g = table(7, [...town, roleId('godfather'), roleId('imp')]);
    expect(g.console().setup.fit).toEqual([]);
    expect(deal(g.state, 1)).toBeNull();
    expect(g.rejected(g.steward, { type: 'deal' })).toBe(
      'No legal set of characters could be found for 7 players on this script.',
    );
  });

  it('cannot be done again', () => {
    const g = table(7);
    g.sw({ type: 'deal' });
    expect(g.rejected(g.steward, { type: 'deal' })).toBe('You cannot do that right now.');
    expect(g.console().seenRole).toEqual({ seen: 0, of: 7 });
  });
});
