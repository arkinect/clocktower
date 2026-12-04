import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'imp', bo: 'marionette', cy: 't1', di: 'm1', ed: 't2', fi: 't3', gu: 't4' };
describe('Marionette', () => {
  it('is drunk, believes a good character and is left out of the Minion info', () => {
    const s = scene(cast, { believed: { bo: 'empath' } }).start();
    expect(s.impaired('bo')).toBe(true);
    const { me } = s.g.view(pid('bo') as never);
    expect(me.role?.name).toBe('Empath');
    expect(JSON.stringify(me)).not.toMatch(/marionette/i);
    expect(s.inbox('di').join(' ')).not.toContain('bo');
    expect(s.inbox('ann')).toContain('The Marionette is: bo');
  });
  it('must sit next to the Demon', () => {
    const s = scene({ ...cast, bo: 't5', cy: 'marionette' }, { believed: { cy: 'empath' } });
    expect(
      s.g
        .grimoire()
        .setup.warnings.concat(s.g.grimoire().setup.checklist.map((c) => (c.done ? '' : c.label)))
        .join(' '),
    ).toMatch(/neighbour|next to/i);
  });
  it('made the Demon, she is no longer drunk', () => {
    const s = scene({ ...cast, di: 't5' }, { believed: { bo: 'empath' } })
      .start()
      .nextNight()
      .submit({ ann: ['ann'] })
      .dawn();
    expect(s.character('bo')).toBe('imp');
    expect(s.impaired('bo')).toBe(false);
  });
  it('the setup checklist is done only once she believes a good character', () => {
    const s = scene(cast);
    const item = () => s.g.grimoire().setup.checklist.find((c) => c.id === `believes:${pid('bo')}`);
    expect(item()).toMatchObject({ done: false, blocking: true });
    expect(s.g.rejected(pid('st'), { type: 'set_believed', playerId: pid('bo'), roleId: 'poisoner' as never })).toBe(
      'That character cannot be believed.',
    );
    s.g.st({ type: 'set_believed', playerId: pid('bo'), roleId: 'empath' as never });
    expect(item()?.done).toBe(true);
  });
});
