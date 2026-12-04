import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'virgin', bo: 't1', cy: 'imp', di: 'm1', ed: 't3', fi: 'cannibal' };
const executions = (s: ReturnType<typeof scene>) => s.state.events.filter((e) => e.kind === 'execution');
const virgin = (s: ReturnType<typeof scene>) => s.dayActions().filter((d) => d.roleId === 'virgin');

describe('Virgin', () => {
  it("a Townsfolk nominator is executed, as today's execution", () => {
    const s = scene(cast).start().dawn();
    const [row] = virgin(s);
    expect(row).toMatchObject({ preview: true, recorded: null });
    // Anyone but the Virgin herself.
    expect(row?.fields[0]?.options).toEqual(['bo', 'cy', 'di', 'ed', 'fi'].map(pid));
    expect(s.act('virgin', 'nominated', ['bo'])).toMatchObject({
      summary: 'bo is executed as the night starts.',
      effective: true,
    });
    // Chosen for execution, which happens as the night starts.
    expect(executions(s)).toMatchObject([{ playerId: pid('bo'), died: true }]);
    expect(s.alive('bo')).toBe(true);
    s.dusk();
    expect(s.alive('bo')).toBe(false);
    expect(s.g.player(pid('bo') as never).life.cause).toBe('execution');
  });
  it('replaces an execution recorded earlier today, and the Cannibal eats the nominator at dusk', () => {
    const s = scene(cast).start().dawn().execute(null);
    s.act('virgin', 'nominated', ['bo']);
    expect(executions(s)).toMatchObject([{ playerId: pid('bo') }]);
    s.dusk();
    const eaten = [...s.state.abilities.values()].filter(
      (a) => a.holder.kind === 'player' && a.holder.id === pid('fi') && a.origin.kind !== 'character',
    );
    expect(eaten.map((a) => a.roleId)).toEqual([s.character('bo')]);
  });
  it('a nominator who is not a Townsfolk: nothing happens, and the use is spent', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('virgin', 'nominated', ['di']).effective).toBe(false);
    expect(s.alive('di')).toBe(true);
    expect(s.state.abilities.get(s.ability('virgin'))?.used).toBe(true);
    expect(virgin(s)[0]?.recorded).toEqual([pid('di')]);
    s.dusk().dawn();
    expect(virgin(s)).toEqual([]);
  });
  it("taking back a nomination that executed nobody leaves today's execution alone", () => {
    const s = scene(cast).start().dawn().execute('ed');
    s.act('virgin', 'nominated', ['di']);
    expect(s.act('virgin', 'nominated', [])).toMatchObject({ summary: 'Taken back.', effective: true });
    expect(executions(s).at(-1)).toMatchObject({ playerId: pid('ed'), died: true });
  });
  it('with no nomination today, there is nothing to take back', () => {
    const s = scene(cast).start().dawn();
    expect(s.act('virgin', 'nominated', [])).toMatchObject({ summary: 'Nothing to take back.', effective: false });
  });
  it('an impaired Virgin spends the use for nothing', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .submit({ di: ['ann'] })
      .dawn();
    expect(s.act('virgin', 'nominated', ['bo'])).toMatchObject({
      summary: 'The Virgin is drunk or poisoned: nothing happens.',
      effective: false,
    });
    expect(s.alive('bo')).toBe(true);
    expect(s.state.abilities.get(s.ability('virgin'))?.used).toBe(true);
  });
  it('a poisoned Virgin worked abnormally, for the Mathematician; a sober one did not', () => {
    const counted = (poisoned: boolean) => {
      const s = scene({ ...cast, di: 'poisoner', ed: 'mathematician' })
        .start()
        .submit({ di: [poisoned ? 'ann' : 'bo'] })
        .dawn();
      s.act('virgin', 'nominated', ['bo']);
      s.dusk()
        .submit({ di: ['fi'], cy: ['cy'] })
        .review();
      return s.truth('ed');
    };
    expect(counted(true)).toEqual(["1 player's ability worked abnormally."]);
    expect(counted(false)).toEqual(["0 players' abilities worked abnormally."]);
  });
  it('a second Use takes it back: the execution chosen before is restored', () => {
    const s = scene(cast).start().dawn().execute('di');
    // A nomination since does not hide the execution chosen before it.
    s.nominate('cy', 'ed');
    s.act('virgin', 'nominated', ['bo']);
    expect(executions(s).at(-1)).toMatchObject({ playerId: pid('bo'), died: true });
    expect(s.act('virgin', 'nominated', [])).toMatchObject({
      summary: 'Taken back: bo is no longer executed.',
      effective: true,
    });
    expect(executions(s).at(-1)).toMatchObject({ playerId: pid('di'), died: true });
    expect(virgin(s)[0]?.recorded).toBeNull();
    expect(s.state.abilities.get(s.ability('virgin'))?.used).toBe(false);
    // With no execution chosen before, none is left.
    const none = scene(cast).start().dawn();
    none.act('virgin', 'nominated', ['bo']);
    none.act('virgin', 'nominated', []);
    none.dusk();
    expect(none.alive('bo')).toBe(true);
  });
  it('a preview changes nothing, and the Storyteller can force either way', () => {
    const p = scene(cast).start().dawn();
    p.act('virgin', 'nominated', ['bo'], { mode: 'preview' });
    expect(executions(p)).toEqual([]);
    expect(virgin(p)).toHaveLength(1);
    const s = scene(cast).start().dawn();
    expect(s.act('virgin', 'nominated', ['di'], { mode: 'force_success' }).summary).toBe(
      'di is executed as the night starts (forced).',
    );
    s.dusk();
    expect(s.alive('di')).toBe(false);
    const t = scene(cast).start().dawn();
    expect(t.act('virgin', 'nominated', ['bo'], { mode: 'force_fail' })).toMatchObject({
      summary: 'bo is not executed (forced).',
      effective: false,
    });
    expect(t.alive('bo')).toBe(true);
    expect(executions(t)).toEqual([]);
  });
});
