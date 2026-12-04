import { describe, expect, it } from 'vitest';
import { TRAVELLER } from '../helpers/plain';
import { scene } from '../scenario';
import { pid } from '../helpers/game';
import { row } from '../helpers/scene';

const cast = { ann: 'mayor', bo: 't1', cy: 'imp', di: 't2', ed: 'm1' };
describe('Mayor', () => {
  it('the Storyteller can bounce a night kill', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ cy: ['ann'] })
      .decide('mayor', 'bo')
      .dawn();
    expect(s.alive('ann')).toBe(true);
    expect(s.alive('bo')).toBe(false);
  });
  it('or let the Mayor die', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ cy: ['ann'] })
      .decide('mayor', 'die')
      .dawn();
    expect(s.alive('ann')).toBe(false);
  });
  it('or save everyone, and the night says so', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ cy: ['ann'] })
      .review();
    // Anyone alive but the Mayor can be attacked instead.
    expect(s.decision('mayor').options.map((o) => o.id)).toEqual(['die', 'none', ...['bo', 'cy', 'di', 'ed'].map(pid)]);
    s.decide('mayor', 'none');
    expect(row(s, 'cy')?.outcome).toContain("Mayor ann attacked: nobody dies (Storyteller's choice)");
    s.dawn();
    expect(s.alive('ann')).toBe(true);
  });
  it('a bounce goes through other protections', () => {
    const s = scene({ ...cast, bo: 'fool' })
      .start()
      .nextNight()
      .submit({ cy: ['ann'] })
      .decide('mayor', 'bo')
      .dawn();
    expect(s.alive('bo')).toBe(true);
    expect(s.alive('ann')).toBe(true);
  });
  it('even an Assassin can be bounced', () => {
    const s = scene({ ...cast, ed: 'assassin' })
      .start()
      .nextNight()
      .submit({ ed: ['ann'] })
      .decide('mayor', 'bo')
      .dawn();
    expect(s.alive('bo')).toBe(false);
  });
  it.each([
    ['nobody else', {}],
    ['a Traveller, who does not count', { vi: TRAVELLER[0] as string }],
  ])('wins with 3 alive and no execution: 3 and %s', (_name, extra) => {
    const s = scene({ ...cast, ...extra })
      .start()
      .dawn();
    s.execute('bo').dusk().dawn().kill('ed');
    s.execute(null).dusk();
    // The win is stored, and the night starts all the same.
    expect(s.state.phase.kind).toBe('night');
    expect(s.winners()).toContain('good');
  });
  it('not with an attack on someone else', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ cy: ['bo'] })
      .review();
    expect(s.hasDecision('mayor')).toBe(false);
    expect(s.res.deaths).toEqual([pid('bo')]);
  });
  it('not with a day kill', () => {
    const s = scene({ ...cast, bo: 'slayer' })
      .start()
      .dawn();
    s.act('slayer', 'shoot', ['ann'], { mode: 'force_success' });
    expect(s.alive('ann')).toBe(false);
  });
  it('a random bounce is recommended, and may land on a protected player', () => {
    let found = false;
    for (let seed = 1; seed < 60 && !found; seed++) {
      const s = scene({ ...cast, di: 'innkeeper', ed: 'empath', fi: 't3' })
        .start()
        .dawn();
      s.g.seed = seed * 31;
      s.dusk()
        .submit({ cy: ['ann'], di: ['bo', 'ed'] })
        .review();
      if (s.decision('mayor').default === 'die') continue;
      found = true;
      s.decide('mayor', 'bo');
      expect(s.res.deaths).toEqual([]);
      s.decide('mayor', 'die');
      expect(s.res.deaths).toEqual([pid('ann')]);
    }
    expect(found).toBe(true);
  });
  it('drunk or poisoned, dies when attacked, with nothing to decide', () => {
    const s = scene({ ...cast, ed: 'poisoner' })
      .start()
      .nextNight()
      .submit({ ed: ['ann'], cy: ['ann'] })
      .review();
    expect(s.hasDecision('mayor')).toBe(false);
    expect(s.res.deaths).toEqual([pid('ann')]);
  });
  it('the bounce recommended is the coin’s: the Mayor dies on heads, and on tails another, never the Demon', () => {
    const defaults = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const s = scene(cast).start().dawn();
      s.g.seed = seed * 7;
      s.dusk()
        .submit({ cy: ['ann'] })
        .review();
      const d = s.decision('mayor');
      defaults.add(d.default === 'die' ? 'die' : (s.ids.find((id) => id === d.default) ?? 'not a player'));
      expect(d.description, `seed ${seed}`).toMatch(
        d.default === 'die' ? /^Coin: heads/ : /^Coin: tails, redirect to /,
      );
    }
    expect(defaults).toContain('die');
    expect([...defaults].filter((x) => x !== 'die').sort()).toEqual([pid('bo'), pid('di'), pid('ed')].sort());
  });
  it.each([
    ['an execution happened', { ...cast, fi: 't3' }, (s: ReturnType<typeof scene>) => s.execute('fi')],
    ['an execution happened that killed nobody', cast, (s: ReturnType<typeof scene>) => s.execute('bo', false)],
    ['the Mayor is dead', { ...cast, fi: 't3' }, (s: ReturnType<typeof scene>) => s.kill('ann').execute(null)],
    // The No Dashii poisons its nearest Townsfolk, the Mayor beside it, for as long as it lives.
    ['the Mayor is poisoned', { ...cast, bo: 'no_dashii', cy: 't1' }, (s: ReturnType<typeof scene>) => s.execute(null)],
    ['four are alive', { ...cast, fi: 't3' }, (s: ReturnType<typeof scene>) => s.execute(null)],
  ])('no win when %s', (_why, chars, day) => {
    const s = scene(chars).start().dawn();
    // Down to three alive, the Mayor among them, or four where Fi is cast too.
    s.kill('di').kill('ed');
    day(s);
    s.dusk();
    expect(s.winners()).toEqual([]);
  });
  it('an evil Mayor wins for evil', () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'set_alignment', playerId: pid('ann'), alignment: 'evil' });
    s.execute('bo').dusk().dawn().kill('ed');
    s.execute(null).dusk();
    expect(s.winners()).toEqual(['evil']);
  });
});
