import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';
import { row } from '../helpers/scene';

const cast = { ann: 'mezepheles', bo: 't1', cy: 'imp', di: 't2', ed: 't3' };
const opts = { fields: { mezepheles: { word: 'apple' } } };
describe('Mezepheles', () => {
  it('knows the word, chosen at setup: any word of up to 24 characters', () => {
    const s = scene(cast);
    const item = () => s.g.grimoire().setup.checklist.find((c) => c.id === 'word');
    expect(item()).toMatchObject({ done: false, blocking: true });
    expect(s.g.grimoire().setup.fields.find((f) => f.field === 'word')).toMatchObject({ kind: 'text', options: [] });
    const set = (value: string) => ({
      type: 'set_setup_field' as const,
      abilityId: s.ability('mezepheles'),
      field: 'word',
      value,
    });
    expect(s.g.rejected(pid('st'), set('a'.repeat(25)))).toBe('Enter a word (max 24 characters).');
    s.g.st(set('a'.repeat(24)));
    expect(item()?.done).toBe(true);
    const told = scene(cast, opts).start();
    expect(told.inbox('ann')).toContain('The word is: apple');
    expect(told.g.view(pid('ann')).me.messages.find((m) => m.title === 'Your secret word')?.kind).toBe('starting');
  });
  it('with no word chosen, is told none', () => {
    expect(scene(cast).start().inbox('ann').join(' ')).not.toMatch(/word/);
  });
  it('turns the first good player to say it evil that night', () => {
    const s = scene(cast, opts).start().dawn();
    expect(s.dayActions().find((d) => d.roleId === 'mezepheles')).toMatchObject({ preview: false, recorded: null });
    // Nobody has said it yet: nothing wakes.
    s.dusk().review();
    expect(row(s, 'ann', 'mezepheles')).toBeUndefined();
    s.dawn();
    expect(s.act('mezepheles', 'sayer', ['bo'])).toMatchObject({ summary: 'bo said the word.', effective: true });
    s.dusk().dawn();
    expect(s.alignment('bo')).toBe('evil');
    expect(s.inbox('bo')).toContain('You are now evil.');
    expect(s.inbox('bo')).toContain('Your character has not changed, but you are now on the evil team.');
    // Once only.
    expect(s.dayActions().filter((d) => d.roleId === 'mezepheles')).toEqual([]);
    s.dusk().review();
    expect(row(s, 'ann', 'mezepheles')).toBeUndefined();
  });
  it('does not turn an evil speaker', () => {
    const s = scene(cast, opts).start().dawn();
    s.act('mezepheles', 'sayer', ['cy']);
    s.dusk().dawn();
    expect(s.alignment('cy')).toBe('evil');
    expect(s.inbox('cy')).not.toContain('You are now evil.');
  });
  it('a recorded speaker can be cleared before dusk', () => {
    const s = scene(cast, opts).start().dawn();
    s.act('mezepheles', 'sayer', ['bo']);
    expect(s.act('mezepheles', 'sayer', [])).toMatchObject({ summary: 'Nobody has said the word.', effective: true });
    expect(s.dayActions().find((d) => d.roleId === 'mezepheles')?.recorded).toBeNull();
    s.dusk().dawn();
    expect(s.alignment('bo')).toBe('good');
  });
  it('poisoned the night after the word is said: the word is spent with no effect', () => {
    const s = scene({ ...cast, di: 'poisoner' }, opts)
      .start()
      .dawn();
    s.act('mezepheles', 'sayer', ['bo']);
    s.dusk()
      .submit({ di: ['ann'] })
      .dawn();
    expect(s.alignment('bo')).toBe('good');
    expect(s.inbox('bo')).not.toContain('You are now evil.');
    expect(s.dayActions()).toEqual([]);
  });
  it('executed the day the word is said: nobody turns, and the word is gone', () => {
    const s = scene(cast, opts).start().dawn();
    s.act('mezepheles', 'sayer', ['bo']);
    s.execute('ann').dusk().dawn();
    expect(s.alignment('bo')).toBe('good');
    expect(s.dayActions().filter((d) => d.roleId === 'mezepheles')).toEqual([]);
  });
});
