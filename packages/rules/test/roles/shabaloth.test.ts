import { describe, expect, it } from 'vitest';
import { pid } from '../helpers/game';
import { scene } from '../scenario';
import { resolveNight, type GameStateT } from '../../src';
import { clone } from '../../src/util/clone';

const cast = { ann: 'shabaloth', bo: 't1', cy: 't2', di: 't3', ed: 't4', fi: 't5', gu: 'm1', hal: 't6', ivy: 't7' };
describe('Shabaloth', () => {
  it('kills two a night, and can bring back any earlier victim', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['bo', 'cy'] })
      .dawn();
    expect(s.dead('bo', 'cy')).toBe(true);
    s.dusk()
      .submit({ ann: ['di', 'ed'] })
      .decide('shabaloth', 'none')
      .nextNight()
      .submit({ ann: ['fi', 'hal'] })
      .review();
    const offered = s.decision('shabaloth').options.map((o) => o.id);
    expect(offered.sort()).toEqual([...['bo', 'cy', 'di', 'ed'].map(pid), 'none'].sort());
    s.decide('shabaloth', 'cy');
    expect(s.res.revived).toEqual([pid('cy')]);
    s.dawn();
    expect(s.alive('cy')).toBe(true);
    expect(s.alive('bo')).toBe(false);
  });
  it('suggests bringing one back on a 1-in-3 roll, and nobody otherwise', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['bo', 'cy'] })
      .dawn()
      .dusk()
      .submit({ ann: ['di', 'ed'] })
      .review();
    const seen = Array.from({ length: 60 }, (_, i) => {
      const w = clone(s.state) as GameStateT;
      if (w.phase.kind === 'night') w.phase.seed = i * 7919 + 1;
      const d = resolveNight(w).decisions.find((x) => x.key.kind === 'shabaloth');
      return { roll: d?.description, back: d?.default };
    });
    const won = seen.filter((x) => x.roll === '1-in-3 roll succeeded.');
    const lost = seen.filter((x) => x.roll === '1-in-3 roll failed.');
    expect(won.length + lost.length).toBe(60);
    expect(won.length).toBeGreaterThan(10);
    expect(won.length).toBeLessThan(30);
    expect(new Set(won.map((x) => x.back))).toEqual(new Set(['bo', 'cy'].map(pid)));
    expect(new Set(lost.map((x) => x.back))).toEqual(new Set(['none']));
  });
  it('offers only its own victims: not one brought back another way and dead again, nor one already dead when chosen', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ ann: ['bo', 'cy'] })
      .dawn();
    s.g.st({ type: 'mark_alive', playerId: pid('bo'), alive: true });
    s.execute('bo')
      .dusk()
      .submit({ ann: ['bo', 'di'] })
      .decide('shabaloth', 'none')
      .dawn()
      .dusk()
      .review();
    expect(
      s
        .decision('shabaloth')
        .options.map((o) => o.id)
        .sort(),
    ).toEqual([pid('cy'), pid('di'), 'none'].sort());
  });
});
