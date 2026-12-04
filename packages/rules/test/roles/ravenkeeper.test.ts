import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';
import { resolveNight, type GameStateT } from '../../src';
import { clone } from '../../src/util/clone';

const cast = { ann: 'ravenkeeper', bo: 'empath', cy: 'imp', di: 't2', ed: 't3' };
describe('Ravenkeeper', () => {
  it('asks only after dying at night', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ cy: ['ann'] })
      .review();
    expect(s.res.questions.map((q) => q.playerId)).toEqual([pid('ann')]);
    // Their phone asks in the Ravenkeeper's own words.
    expect(s.g.view(pid('ann')).me.questions[0]).toMatchObject({
      prompt: 'You have died. Choose a player: you learn their character.',
    });
    s.answer('ann', ['bo']);
    expect(s.truth('ann')).toEqual(['bo is the Empath.']);
    // The Review tab shows whom they chose, as for any night choice.
    expect(s.res.actors.find((a) => a.roleId === 'ravenkeeper')?.input).toBe('bo');
  });
  it('not when executed', () => {
    const s = scene(cast).start().dawn();
    s.execute('ann')
      .dusk()
      .submit({ cy: ['bo'] });
    expect(s.res.questions).toEqual([]);
  });
  it('sees a poisoned result as false', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .nextNight()
      .submit({ cy: ['ann'], di: ['ann'] });
    s.answer('ann', ['bo']);
    expect(s.row('ann').impaired).toBe(true);
    expect(s.row('ann').final).not.toEqual(['bo is the Empath.']);
  });
  it('the false answer suggested is some other character on the script, never the true one', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .nextNight()
      .submit({ cy: ['ann'], di: ['ann'] });
    s.answer('ann', ['bo']);
    const suggested = new Set(
      Array.from({ length: 200 }, (_, i) => {
        const w = clone(s.state) as GameStateT;
        if (w.phase.kind === 'night') w.phase.seed = i * 7919 + 1;
        return resolveNight(w)
          .results.find((r) => r.playerId === pid('ann'))
          ?.suggested.join('');
      }),
    );
    expect(suggested.has('bo is the Empath.')).toBe(false);
    expect(suggested.size).toBeGreaterThan(2);
    for (const l of suggested) expect(l).toMatch(/^bo is the .+\.$/);
  });
});
