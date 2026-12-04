import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'huntsman', bo: 'damsel', cy: 'imp', di: 'm1', ed: 't3' };
// The official Huntsman: with the White Hart on the script, it would hunt that instead.
const ON = { without: ['white_hart'] };
describe('Huntsman', () => {
  it('turns the Damsel into a Townsfolk not in play', () => {
    const s = scene(cast, ON)
      .start()
      .submit({ ann: ['bo'] })
      .review();
    // The same answer whether or not they hit.
    expect(s.truth('ann')).toEqual(['You chose bo.']);
    expect(['huntsman', 'damsel']).not.toContain(s.decision('huntsman_new_role').default);
    s.decide('huntsman_new_role', 'empath').dawn();
    expect(s.character('bo')).toBe('empath');
    // Only the Empath's ability: the Damsel's is gone.
    const held = [...s.state.abilities.values()]
      .filter((a) => a.holder.kind === 'player' && a.holder.id === pid('bo') && a.activeUntil !== 'removed')
      .map((a) => a.roleId);
    expect(held).toEqual(['empath']);
    expect(s.inbox('bo')).toContain('Your role is now Empath');
    expect(s.inbox('bo')).toContain('Each night, you learn how many of your 2 alive neighbours are evil.');
    s.nextNight();
    expect(s.truth('bo')).toHaveLength(1);
  });
  it('a Damsel made evil stays evil as the Townsfolk', () => {
    const s = scene(cast, ON);
    s.g.st({ type: 'set_alignment', playerId: pid('bo'), alignment: 'evil' });
    s.start().submit({ ann: ['bo'] });
    s.decide('huntsman_new_role', 'empath').dawn();
    expect([s.character('bo'), s.alignment('bo')]).toEqual(['empath', 'evil']);
  });

  it('a miss spends the use', () => {
    const s = scene(cast, ON)
      .start()
      .submit({ ann: ['ed'] });
    expect(s.truth('ann')).toEqual(['You chose ed.']);
    expect(s.hasDecision('huntsman_new_role')).toBe(false);
    s.nextNight();
    expect(s.character('ed')).toBe('t-town-3');
    expect(s.specs('ann')).toEqual([]);
    expect(s.character('bo')).toBe('damsel');
  });
  it('with no Townsfolk left out of play, the Damsel stays the Damsel', () => {
    const s = scene(cast, ON);
    s.g.st({ type: 'set_script', roleIds: ['huntsman', 'damsel', 'imp', 't-minion-1', 't-town-3'] as never });
    s.start()
      .submit({ ann: ['bo'] })
      .review();
    expect(s.hasDecision('huntsman_new_role')).toBe(false);
    s.dawn();
    expect(s.character('bo')).toBe('damsel');
    expect(s.specs('ann')).toEqual([]);
  });
  it('drunk or poisoned, finds nothing, and the use is spent', () => {
    const s = scene({ ...cast, di: 'poisoner' }, ON)
      .start()
      .submit({ di: ['ann'], ann: ['bo'] })
      .review();
    expect(s.hasDecision('huntsman_new_role')).toBe(false);
    s.nextNight();
    expect(s.character('bo')).toBe('damsel');
    expect(s.specs('ann')).toEqual([]);
  });
});
