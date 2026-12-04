import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

describe('Drunk', () => {
  it('sees the believed character and stays impaired', () => {
    const s = scene({ ann: 'drunk', bo: 't1', cy: 'd1', di: 't2', ed: 't3' }, { believed: { ann: 'empath' } }).start();
    expect(s.g.view(pid('ann') as never).me.role?.name).toBe('Empath');
    expect(s.impaired('ann')).toBe(true);
    expect(s.character('ann')).toBe('drunk');
    // The Review tab says why their answer is not the truth: they are the Drunk.
    expect(s.row('ann')).toMatchObject({ impaired: true, causes: ['drunk:Drunk'] });
  });
  it('believes nothing until a token is drawn for them', () => {
    const s = scene({ ann: 'drunk', bo: 't1', cy: 'd1', di: 't2', ed: 't3' });
    expect(s.g.player(pid('ann')).self.character).toBeNull();
  });
  it('must believe a Townsfolk', () => {
    const s = scene({ ann: 'drunk', bo: 't1', cy: 'd1', di: 't2', ed: 't3' });
    expect(
      s.g.rejected(pid('st'), { type: 'set_believed', playerId: pid('ann') as never, roleId: 'imp' as never }),
    ).toBeTruthy();
  });
  it('the token the Drunk drew can be taken back, and they believe nothing', () => {
    const s = scene({ ann: 'drunk', bo: 't1', cy: 'd1', di: 't2', ed: 't3' }, { believed: { ann: 'empath' } });
    s.g.st({ type: 'set_believed', playerId: pid('ann'), roleId: null });
    expect(s.state.setup.bag.has(pid('ann'))).toBe(false);
    expect(s.g.player(pid('ann')).self).toMatchObject({ character: null, alignment: 'good' });
    expect([...s.state.abilities.values()].filter((a) => a.roleId === 'empath')).toEqual([]);
  });
});
