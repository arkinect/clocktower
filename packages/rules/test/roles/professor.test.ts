import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';
import { row } from '../helpers/scene';

const cast = { ann: 'professor', bo: 'empath', cy: 'imp', di: 'm1', ed: 'recluse' };
describe('Professor', () => {
  it('does not wake on the first night', () => {
    expect(scene(cast).start().specs('ann')).toEqual([]);
  });
  it('poisoned, brings nobody back, and the use is spent', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .dawn();
    s.execute('bo')
      .dusk()
      .submit({ di: ['ann'], ann: ['bo'] })
      .review();
    expect(row(s, 'ann', 'professor')?.outcome).toContain('impaired: nothing happens, use spent');
    expect(s.res.revived).toEqual([]);
  });
  it('may wait for another night', () => {
    const s = scene(cast).start().dawn().execute('bo').dusk();
    expect(s.specs('ann')[0]).toMatchObject({ allowDecline: true, declineLabel: 'Not tonight' });
  });
  it('resurrects a dead Townsfolk', () => {
    const s = scene(cast).start().dawn();
    s.execute('bo')
      .dusk()
      .submit({ ann: ['bo'] })
      .dawn();
    expect(s.alive('bo')).toBe(true);
  });
  it('who they bring back is alive as if they had never died', () => {
    const s = scene(cast).start().dawn().execute('bo').dusk();
    s.g.st({ type: 'set_ghost_vote', playerId: pid('bo'), used: true });
    s.submit({ ann: ['bo'] }).dawn();
    expect(s.g.player(pid('bo')).life).toMatchObject({ alive: true, diedAt: null, ghostVoteUsed: false });
    // Dead again, their ability is gone again.
    s.execute('bo').dusk();
    expect(s.truth('bo')).toEqual([]);
  });
  it('a Drunk who thinks they are a Townsfolk stays dead', () => {
    const s = scene({ ...cast, bo: 'drunk' }, { believed: { bo: 'empath' } })
      .start()
      .dawn();
    s.execute('bo')
      .dusk()
      .submit({ ann: ['bo'] })
      .review();
    expect(s.res.revived).toEqual([]);
  });
  it('an Outsider stays dead and the use is spent', () => {
    const s = scene(cast).start().dawn();
    s.execute('ed')
      .dusk()
      .submit({ ann: ['ed'] })
      .dawn();
    expect(s.alive('ed')).toBe(false);
    s.execute('bo').dusk();
    expect(s.specs('ann')).toEqual([]);
  });
  it('one the Shabaloth brings back earlier the same night is not dead: nothing happens, use spent', () => {
    const s = scene({ ann: 'professor', bo: 't1', cy: 'shabaloth', di: 't2', ed: 't3', fi: 't4', gu: 'm1' })
      .start()
      .nextNight()
      .submit({ cy: ['bo', 'di'] })
      .dawn()
      .dusk()
      .submit({ ann: ['bo'], cy: ['ed', 'fi'] })
      .review();
    s.decide('shabaloth', 'bo');
    const prof = s.res.actors.find((a) => a.roleId === 'professor');
    expect(prof?.outcome).toContain('bo is not dead');
    s.dawn();
    expect(s.state.abilities.get(s.ability('professor'))?.used).toBe(true);
  });

  it('picks only from those dead before tonight', () => {
    const s = scene(cast).start().dawn();
    s.execute('bo')
      .dusk()
      .submit({ cy: ['ed'] });
    expect(s.specs('ann')[0]?.fields[0]?.options).toEqual([pid('bo')]);
  });
});
