import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'devils_advocate', bo: 't1', cy: 'd1', di: 't2', ed: 't3' };
const executions = (s: ReturnType<typeof scene>) =>
  s.state.events.filter((e) => e.kind === 'execution').map((e) => e.kind === 'execution' && [e.playerId, e.died]);

describe("Devil's Advocate", () => {
  it('marks a player and cannot repeat them the next night', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .dawn();
    expect(s.g.grimoire().dayNotices).toContain('bo does not die if executed today.');
    s.dusk();
    expect(s.specs('ann')[0]?.fields[0]?.options).not.toContain(pid('bo'));
    // Only last night's: the night after, bo can be chosen again.
    s.submit({ ann: ['di'] })
      .dawn()
      .dusk();
    expect(s.specs('ann')[0]?.fields[0]?.options).toContain(pid('bo'));
  });

  it('the marked player is executed at dusk and does not die', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .dawn()
      .execute('bo')
      .dusk();
    expect(s.alive('bo')).toBe(true);
    expect(executions(s)).toEqual([[pid('bo'), false]]);
  });

  it('anyone else executed dies', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .dawn()
      .execute('di')
      .dusk();
    expect(s.alive('di')).toBe(false);
    expect(executions(s)).toEqual([[pid('di'), true]]);
  });

  it('protects only the day after the choice', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .dawn()
      .dusk()
      .submit({ ann: ['di'] })
      .dawn()
      .execute('bo')
      .dusk();
    expect(s.alive('bo')).toBe(false);
  });

  it('a marked Fool keeps their own save', () => {
    const s = scene({ ...cast, bo: 'fool' })
      .start()
      .submit({ ann: ['bo'] })
      .dawn()
      .execute('bo')
      .dusk();
    expect(s.alive('bo')).toBe(true);
    expect([...s.state.abilities.values()].find((a) => a.roleId === ('fool' as never))?.used).toBe(false);
  });
  it('poisoned by the time of the execution, protects nobody', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .dawn();
    s.g.st({ type: 'add_condition', target: pid('ann'), condition: 'poisoned' });
    s.execute('bo').dusk();
    expect(s.alive('bo')).toBe(false);
    expect(executions(s)).toEqual([[pid('bo'), true]]);
  });
  it('poisoned by the Pukka after choosing, protects nobody, and that is logged as a malfunction', () => {
    const s = scene({ ...cast, cy: 'pukka' })
      .start()
      .submit({ ann: ['di'], cy: ['ann'] })
      .dawn();
    expect(s.g.grimoire().dayNotices).toContain('di does not die if executed today.');
    s.execute('di').dusk();
    expect(s.alive('di')).toBe(false);
    const failed = s.state.events.find((e) => e.kind === 'malfunction' && e.playerId === pid('ann'));
    expect(failed).toMatchObject({ detail: "Devil's Advocate protection failed" });
  });
  it('poisoned when choosing, protects nobody the next day', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .submit({ di: ['ann'], ann: ['bo'] })
      .dawn();
    expect(s.g.grimoire().dayNotices).not.toContain('bo does not die if executed today.');
    s.execute('bo').dusk();
    expect(s.alive('bo')).toBe(false);
  });
  it('saves only from execution: not from the Demon that night, nor a Slayer by day', () => {
    const night = scene({ ...cast, cy: 'imp' })
      .start()
      .dawn()
      .dusk()
      .submit({ ann: ['bo'], cy: ['bo'] })
      .dawn();
    expect(night.alive('bo')).toBe(false);
    const shot = scene({ ...cast, cy: 'imp', di: 'slayer' })
      .start()
      .submit({ ann: ['cy'] })
      .dawn();
    shot.act('slayer', 'shoot', ['cy']);
    expect(shot.alive('cy')).toBe(false);
  });
  it('dead by the time of the execution, protects nobody', () => {
    const s = scene(cast)
      .start()
      .submit({ ann: ['bo'] })
      .dawn()
      .kill('ann')
      .execute('bo')
      .dusk();
    expect(s.alive('bo')).toBe(false);
  });
});
