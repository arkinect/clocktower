import { describe, expect, it } from 'vitest';
import { findRole, type GameStateT } from '../../src';
import { Run } from '../../src/night/run';
import { clone } from '../../src/util/clone';
import { scene } from '../scenario';
import { pid } from '../helpers/game';
import { row } from '../helpers/scene';

const cast = { ann: 'moonchild', bo: 't1', cy: 'imp', di: 'm1', ed: 't3' };
const fact = (s: ReturnType<typeof scene>) => s.dayActions().find((d) => d.roleId === 'moonchild');

describe('Moonchild', () => {
  it('executed: learns it the next morning, chooses then, and a good target dies that night', () => {
    const s = scene(cast).start().dawn().execute('ann');
    expect(fact(s)).toBeUndefined();
    s.dusk().dawn();
    expect(s.alive('ann')).toBe(false);
    expect(s.act('moonchild', 'target', ['bo'])).toMatchObject({ summary: "Moonchild's target: bo.", effective: true });
    s.dusk().review();
    expect(row(s, 'ann', 'moonchild')?.outcome).toContain('target bo');
    s.dawn();
    expect(s.alive('bo')).toBe(false);
    // Spent: it does not wake again.
    s.dusk().review();
    expect(row(s, 'ann', 'moonchild')).toBeUndefined();
  });
  it('"no one" is the default: left alone, dusk records it, the ability is spent and nothing wakes', () => {
    const s = scene(cast).start().dawn().execute('ann').dusk().dawn();
    expect(fact(s)).toMatchObject({ recorded: null, default: ['none'] });
    expect(fact(s)?.blocksNight).toBeFalsy();
    expect(fact(s)?.fields[0]?.options[0]).toBe('none');
    // Only the living can be chosen.
    expect(fact(s)?.fields[0]?.labels).toEqual({
      none: 'No one',
      ...Object.fromEntries(['bo', 'cy', 'di', 'ed'].map((id) => [pid(id), id])),
    });
    s.dusk().review();
    expect(s.state.abilities.get(s.ability('moonchild'))?.used).toBe(true);
    s.dawn();
    expect(s.alive('bo')).toBe(true);
    expect(fact(s)).toBeUndefined();
  });
  it('"no one" chosen spends the ability at once, and can still be changed that day', () => {
    const s = scene(cast).start().dawn().execute('ann').dusk().dawn();
    expect(s.act('moonchild', 'target', ['none'])).toMatchObject({
      summary: 'The Moonchild chose no one.',
      effective: true,
    });
    expect(fact(s)?.recorded).toEqual(['none']);
    expect(s.state.abilities.get(s.ability('moonchild'))?.used).toBe(true);
    s.act('moonchild', 'target', ['bo']);
    expect(fact(s)?.recorded).toEqual([pid('bo')]);
    expect(s.state.abilities.get(s.ability('moonchild'))?.used).toBe(false);
  });
  it('an evil target lives', () => {
    const s = scene(cast).start().dawn().execute('ann').dusk().dawn();
    s.act('moonchild', 'target', ['di']);
    s.dusk().dawn();
    expect(s.alive('di')).toBe(true);
  });
  it('impaired when they died means no effect, whoever dies after them', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .submit({ di: ['ann'] })
      .dawn()
      .execute('ann')
      .dusk()
      .dawn();
    s.act('moonchild', 'target', ['bo']);
    s.execute('ed').dusk().dawn();
    expect(s.alive('bo')).toBe(true);
  });
  it('a target who has died since is not killed again', () => {
    const s = scene(cast).start().dawn().kill('ann');
    s.act('moonchild', 'target', ['bo']);
    s.execute('bo').dusk().review();
    expect(row(s, 'ann', 'moonchild')?.outcome).toContain('target already dead');
  });
  it('a choice made before being brought back does not carry over to a later death', () => {
    const s = scene(cast).start().dawn().kill('ann');
    s.act('moonchild', 'target', ['bo']);
    s.g.st({ type: 'mark_alive', playerId: pid('ann'), alive: true });
    // Alive at dusk: nothing wakes.
    s.dusk().dawn();
    expect(s.alive('bo')).toBe(true);
    s.kill('ann');
    expect(fact(s)?.recorded).toBeNull();
  });
  it('saved from the execution by the Tea Lady: never dead, so nothing to choose', () => {
    const s = scene({ ann: 'moonchild', bo: 'tea_lady', cy: 't1', di: 'imp', ed: 'm1' })
      .start()
      .dawn()
      .execute('ann')
      .dusk()
      .dawn();
    expect(s.alive('ann')).toBe(true);
    expect(fact(s)).toBeUndefined();
  });
  it('killed at night: chosen the next day, and spent', () => {
    const s = scene(cast)
      .start()
      .nextNight()
      .submit({ cy: ['ann'] })
      .dawn();
    expect(s.alive('ann')).toBe(false);
    s.act('moonchild', 'target', ['bo']);
    s.dusk().dawn();
    expect(s.alive('bo')).toBe(false);
    // Spent: nothing to choose the next day.
    expect(fact(s)).toBeUndefined();
  });
  it('a day death in front of everyone is learned at once: chosen that day, and the target dies that night', () => {
    const s = scene(cast).start().dawn().kill('ann');
    s.act('moonchild', 'target', ['bo']);
    s.dusk().dawn();
    expect(s.alive('bo')).toBe(false);
  });
  it('impaired when they died, but brought back and killed again healthy: works', () => {
    const s = scene({ ...cast, di: 'poisoner' })
      .start()
      .submit({ di: ['ann'] })
      .dawn()
      .execute('ann')
      .dusk()
      .dawn();
    s.g.st({ type: 'mark_alive', playerId: pid('ann'), alive: true });
    expect(fact(s)).toBeUndefined();
    s.kill('ann');
    s.act('moonchild', 'target', ['bo']);
    s.dusk().dawn();
    expect(s.alive('bo')).toBe(false);
  });
  it('run with no target recorded, chooses no one and spends the ability (it does not wake so)', () => {
    const s = scene(cast).start().dawn();
    const run = new Run({ world: clone(s.state) as GameStateT, moment: { kind: 'night', n: 1 }, seed: 1, now: 0 });
    const a = run.reader.instances.find((x) => x.roleId === 'moonchild');
    findRole('moonchild')?.ability.resolve?.(run.ctx(a!));
    expect(JSON.stringify(run.log)).toContain('no player chosen');
    expect(a?.used).toBe(true);
  });
});
