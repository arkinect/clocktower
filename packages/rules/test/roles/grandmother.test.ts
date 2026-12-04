import { describe, expect, it } from 'vitest';
import { resolveNight, type GameStateT } from '../../src';
import { clone } from '../../src/util/clone';
import { scene, type Scene } from '../scenario';
import { pid } from '../helpers/game';

/** The grandchild suggested to the Storyteller, over many nights' seeds. */
const suggested = (s: Scene) =>
  new Set(
    Array.from({ length: 20 }, (_, i) => {
      const w = clone(s.state) as GameStateT;
      if (w.phase.kind === 'night') w.phase.seed = i * 7919 + 1;
      return resolveNight(w).decisions.find((d) => d.key.kind === 'grandmother_grandchild')?.default;
    }),
  );

const cast = { ann: 'grandmother', bo: 'empath', cy: 'imp', di: 't2', ed: 't3' };
describe('Grandmother', () => {
  it('learns a good player and their character', () => {
    const s = scene(cast).start().decide('grandmother_grandchild', 'bo');
    expect(s.truth('ann')).toEqual(['Your grandchild is bo, the Empath.']);
  });
  it('is never suggested a Drunk for a grandchild, who would learn they are one, unless no one else is good', () => {
    const drunk = { believed: { bo: 'empath' } };
    expect(suggested(scene({ ann: 'grandmother', bo: 'drunk', cy: 'imp', di: 't2', ed: 'm1' }, drunk).start())).toEqual(
      new Set([pid('di')]),
    );
    expect(suggested(scene({ ann: 'grandmother', bo: 'drunk', cy: 'imp', di: 'o1', ed: 'm1' }, drunk).start())).toEqual(
      new Set([pid('di')]),
    );
    expect(suggested(scene({ ann: 'grandmother', bo: 'drunk', cy: 'imp', di: 'm1', ed: 'm2' }, drunk).start())).toEqual(
      new Set([pid('bo')]),
    );
  });
  it('dies with the grandchild when the Demon kills them', () => {
    const s = scene(cast)
      .start()
      .decide('grandmother_grandchild', 'bo')
      .nextNight()
      .submit({ cy: ['bo'] })
      .dawn();
    expect(s.alive('ann')).toBe(false);
    expect(s.g.player(pid('ann') as never).life.cause).toBe('grandchild_link');
  });
  it('not when the grandchild is executed', () => {
    const s = scene(cast).start().decide('grandmother_grandchild', 'bo').dawn();
    s.execute('bo').dusk().dawn();
    expect(s.alive('ann')).toBe(true);
  });
  it('not when an Assassin kills them', () => {
    const s = scene({ ...cast, di: 'assassin' })
      .start()
      .decide('grandmother_grandchild', 'bo')
      .nextNight()
      .submit({ di: ['bo'] })
      .review();
    expect(s.res.deaths).toEqual([pid('bo')]);
  });
  it('poisoned on night 0, they get false information and no link', () => {
    const s = scene({ ann: 'grandmother', bo: 'empath', cy: 'imp', di: 'poisoner', ed: 'butler' })
      .start()
      .submit({ di: ['ann'] });
    expect(s.row('ann').impaired).toBe(true);
    s.nextNight()
      .submit({ cy: ['bo'] })
      .review();
    expect(s.res.deaths).toEqual([pid('bo')]);
  });
  it('poisoned, but sent a true grandchild after all: nothing went wrong, for the Mathematician', () => {
    const counted = (lines: string[]) => {
      const s = scene({ ann: 'grandmother', bo: 'empath', cy: 'imp', di: 'poisoner', ed: 'mathematician' })
        .start()
        .submit({ di: ['ann'] })
        .review();
      s.g.st({ type: 'override_result', resultKey: s.row('ann').key, lines });
      return s.truth('ed');
    };
    expect(counted(['Your grandchild is bo, the Empath.'])).toEqual(["0 players' abilities worked abnormally."]);
    expect(counted(['Your grandchild is bo, the Butler.'])).toEqual(["1 player's ability worked abnormally."]);
  });
  it('poisoned when the Demon kills the grandchild, she lives', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .submit({ di: ['ed'] })
      .decide('grandmother_grandchild', 'bo')
      .nextNight()
      .submit({ di: ['ann'], cy: ['bo'] })
      .review();
    expect(s.res.deaths).toEqual([pid('bo')]);
    s.dawn();
    expect(s.alive('ann')).toBe(true);
  });
  it('with no other good player, is told there is none', () => {
    const s = scene(cast);
    for (const id of ['bo', 'di', 'ed']) s.g.st({ type: 'set_alignment', playerId: pid(id), alignment: 'evil' });
    s.start().review();
    expect(s.hasDecision('grandmother_grandchild')).toBe(false);
    expect(s.truth('ann')).toEqual(['There is no good player to be your grandchild.']);
  });
});
