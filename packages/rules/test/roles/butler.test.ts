import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';
import { row } from '../helpers/scene';

const cast = { ann: 'butler', bo: 't1', cy: 'd1', di: 't2', ed: 'm1' };
describe('Butler', () => {
  it('chooses a master, not themselves', () => {
    const s = scene(cast).start();
    expect(s.specs('ann')[0]?.fields[0]?.options).not.toContain(pid('ann'));
    s.submit({ ann: ['bo'] });
    expect(s.truth('ann')).toEqual(['Your master is bo.']);
    s.dawn();
    expect(s.g.grimoire().dayNotices).toContain('ann (Butler) may only vote if bo votes.');
  });
  it('a master lasts until dusk, and the next night chooses afresh', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .dawn()
      .dusk();
    expect(s.g.grimoire().dayNotices).toEqual([]);
    s.submit({ ann: ['di'] }).dawn();
    expect(s.g.grimoire().dayNotices).toEqual(['ann (Butler) may only vote if di votes.']);
  });
  it('an impaired Butler still hears who they chose, but has no master', () => {
    const s = scene({ ...cast, bo: 'poisoner' })
      .start()
      .submit({ ann: ['bo'], bo: ['ann'] })
      .dawn();
    expect(s.g.grimoire().dayNotices).toEqual([]);
  });
  it("the night's record says the choice had no effect only when impaired", () => {
    const sober = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .review();
    expect(row(sober, 'ann', 'butler')?.outcome).toBe('master: bo');
    const poisoned = scene({ ...cast, bo: 'poisoner' })
      .start()
      .submit({ ann: ['bo'], bo: ['ann'] })
      .review();
    expect(row(poisoned, 'ann', 'butler')?.outcome).toBe('master: bo (no effect, impaired)');
  });
});
