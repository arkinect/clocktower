import { describe, expect, it } from 'vitest';
import { findRole, resolveNight, type GameStateT } from '../../src';
import { Run } from '../../src/night/run';
import { clone } from '../../src/util/clone';
import { scene, type Scene } from '../scenario';
import { pid } from '../helpers/game';

/** The answer suggested for a player, over many nights' seeds. */
const suggestions = (s: Scene, id: string) =>
  Array.from({ length: 20 }, (_, i) => {
    const w = clone(s.state) as GameStateT;
    if (w.phase.kind === 'night') w.phase.seed = i * 7919 + 1;
    return (
      resolveNight(w)
        .results.find((r) => r.playerId === pid(id))
        ?.suggested.join(' ') ?? ''
    );
  });

const cast = { ann: 'godfather', bo: 'recluse', cy: 'imp', di: 'zealot', ed: 't2' };
const opts = { fields: { godfather: { outsiders: '+1' } } };
describe('Godfather', () => {
  it('learns the Outsiders, the first night, with nothing to choose', () => {
    const s = scene(cast, opts).start();
    expect(s.truth('ann')).toEqual(['Outsiders in play: Recluse, Zealot']);
    expect(s.specs('ann')).toEqual([]);
    // Only the Recluse might not register as an Outsider, so only it is asked about; listing it is no malfunction.
    expect(s.res.decisions.filter((d) => d.key.kind === 'godfather_recluse').map((d) => d.key.subject)).toEqual([
      pid('bo'),
    ]);
    expect(s.res.malfunctions).toEqual([]);
    expect(s.hasDecision('godfather_trigger')).toBe(false);
  });
  it('wakes only the first night, or after an Outsider died by day', () => {
    const s = scene(cast, opts).start().nextNight();
    expect(s.res.actors.some((a) => a.roleId === 'godfather')).toBe(false);
    expect(s.truth('ann')).toEqual([]);
  });
  it('poisoned, is suggested as many Outsiders with one of them changed for one not in play', () => {
    const s = scene({ ...cast, ed: 'poisoner' }, opts)
      .start()
      .submit({ ed: ['ann'] });
    const spare = s.state.script
      .map((r) => findRole(r))
      .filter((d) => d?.type === 'outsider' && d.id !== 'recluse' && d.id !== 'zealot')
      .map((d) => d?.name);
    for (const told of suggestions(s, 'ann')) {
      const names = told.replace('Outsiders in play: ', '').split(', ');
      expect(names.length, told).toBe(2);
      expect(
        names.filter((x) => x === 'Recluse' || x === 'Zealot'),
        told,
      ).toHaveLength(1);
      expect(
        names.filter((x) => spare.includes(x)),
        told,
      ).toHaveLength(1);
    }
  });
  it('may hide the Recluse', () => {
    const s = scene(cast, opts).start().decide('godfather_recluse', 'hide');
    expect(s.truth('ann')).toEqual(['Outsiders in play: Zealot']);
  });
  it('kills after an Outsider died today', () => {
    const s = scene(cast, opts).start().dawn();
    s.execute('di')
      .dusk()
      .submit({ ann: ['ed'] })
      .review();
    // The Outsiders were the first night's: nothing more to learn.
    expect(s.truth('ann')).toEqual([]);
    s.dawn();
    expect(s.alive('ed')).toBe(false);
  });
  it('sleeps otherwise, unless the Storyteller says so; they can still submit, which records nothing', () => {
    const s = scene(cast, opts).start().nextNight();
    expect(s.specs('ann')).toEqual([]);
    s.g.as(s.ids[0] as never, { type: 'submit_night', actions: {} });
    expect(s.decision('godfather_trigger').default).toBe('no');
  });
  it("as Lil' Monsta's Minion, learns the Outsiders the night after becoming the Godfather", () => {
    const s = scene(
      { ann: 'lil_monsta', bo: 'damsel', cy: 'poisoner', di: 'recluse', ed: 't3', fi: 't4', gu: 't5' },
      { fields: { lil_monsta: { minion: 'godfather' } } },
    )
      .start()
      .dawn();
    expect(s.character('ann')).toBe('godfather');
    expect(s.inbox('ann')).toContain('A Damsel is in play.');
    expect(s.inbox('ann').join(' ')).not.toMatch(/Outsiders in play/);
    s.dusk().submit({ ann: ['ann'] });
    expect(s.truth('ann')).toEqual(['Outsiders in play: Damsel, Recluse']);
    s.decide('lil_monsta', 'none').dawn();
    expect(s.inbox('ann')).toContain('Outsiders in play: Damsel, Recluse');
    // Once only.
    s.dusk().submit({ ann: ['ann'] });
    expect(s.hasDecision('godfather_recluse')).toBe(false);
  });
  it('changes the Outsider count by the setup field', () => {
    const s = scene({ ...cast, bo: 't1', di: 't3' }, opts);
    expect(s.g.grimoire().setup.counts.target).toEqual([2, 1, 1, 1]);
  });
  it('may take an Outsider away only when there is one to take', () => {
    const s = scene({ ...cast, bo: 't1', di: 't3' });
    const field = {
      type: 'set_setup_field',
      abilityId: s.ability('godfather'),
      field: 'outsiders',
      value: '-1',
    } as const;
    // Five players have no Outsider: -1 is not offered.
    const offered = (x: typeof s) => x.g.grimoire().setup.fields.find((f) => f.field === 'outsiders')?.options;
    expect(offered(s)?.map((o) => o.id)).toEqual(['+1']);
    expect(s.g.rejected(pid('st'), field)).toBe('That choice is not legal.');
    // The choice's own check says why, should anything ask it directly.
    const run = new Run({ world: clone(s.state) as GameStateT, moment: { kind: 'night', n: 0 }, seed: 1, now: 0 });
    const check = findRole('godfather')?.setupFields?.find((f) => f.field === 'outsiders');
    expect(check?.validate?.(run.reader, '-1')).toBe(
      'There are no Outsiders to remove (after the other setup modifiers), so only +1 is possible.',
    );
    expect(check?.validate?.(run.reader, '+1')).toBeNull();
    const six = scene({ ...cast, bo: 't1', di: 't3', fi: 't4' });
    expect(offered(six)?.map((o) => o.id)).toEqual(['+1', '-1']);
    six.g.st({ ...field, abilityId: six.ability('godfather') });
    expect(six.g.grimoire().setup.counts.target).toEqual([4, 0, 1, 1]);
  });
  it('wakes only for an Outsider who died by day, that day', () => {
    const woken = (day: (s: ReturnType<typeof scene>) => void) => {
      const s = scene(cast, opts).start().dawn();
      day(s);
      s.dusk();
      return s.specs('ann').length > 0;
    };
    expect(woken((s) => s.kill('bo'))).toBe(true);
    expect(woken((s) => s.execute('ed'))).toBe(false);
    expect(woken(() => undefined)).toBe(false);
    // An Outsider who died the day before does not count tonight.
    const later = scene(cast, opts).start().dawn();
    later
      .execute('di')
      .dusk()
      .submit({ ann: ['ed'] })
      .dawn()
      .dusk();
    expect(later.specs('ann')).toEqual([]);
  });
  it('an Outsider killed at night does not wake them', () => {
    const s = scene(cast, opts)
      .start()
      .nextNight()
      .submit({ cy: ['di'] })
      .dawn()
      .dusk();
    expect(s.specs('ann')).toEqual([]);
    expect(s.decision('godfather_trigger')).toMatchObject({
      default: 'no',
      description: 'No Outsider died during the day.',
    });
  });
  it('poisoned, on a script whose every Outsider is in play, is suggested the truth: there is no other to name', () => {
    const s = scene({ ...cast, ed: 'poisoner' }, opts);
    const outsiders = new Set(['recluse', 'zealot']);
    const script = s.state.script.filter((r) => findRole(r)?.type !== 'outsider' || outsiders.has(r));
    s.g.st({ type: 'set_script', roleIds: script });
    s.start().submit({ ed: ['ann'] });
    expect(s.row('ann').suggested).toEqual(['Outsiders in play: Recluse, Zealot']);
  });
  it('the Storyteller rules on whether an Outsider died today, either way', () => {
    const s = scene(cast, opts).start().dawn();
    s.execute('di').dusk();
    expect(s.decision('godfather_trigger')).toMatchObject({
      default: 'yes',
      description: 'An Outsider died during the day.',
      options: [
        { id: 'yes', label: 'Yes, the Godfather kills' },
        { id: 'no', label: 'No' },
      ],
    });
    s.decide('godfather_trigger', 'no');
    s.g.st({ type: 'reopen_collecting' });
    expect(s.specs('ann')).toEqual([]);
    const t = scene(cast, opts).start().nextNight();
    t.decide('godfather_trigger', 'yes');
    t.g.st({ type: 'reopen_collecting' });
    expect(t.specs('ann')).toHaveLength(1);
  });
  it('dead, or woken but choosing nobody, kills nobody and is not asked', () => {
    const s = scene(cast, opts).start().dawn();
    s.execute('di').dusk().review();
    expect(s.res.deaths).toEqual([]);
    expect(s.res.actors.find((a) => a.roleId === 'godfather')?.outcome).toBe('');
    const dead = scene(cast, opts).start().dawn().kill('ann');
    dead.execute('di').dusk();
    expect(dead.hasDecision('godfather_trigger')).toBe(false);
  });
  it('drunk or poisoned, kills nobody', () => {
    const s = scene({ ...cast, ed: 'poisoner', fi: 't2' }, opts)
      .start()
      .dawn();
    s.execute('di')
      .dusk()
      .submit({ ed: ['ann'], ann: ['fi'] })
      .dawn();
    expect(s.alive('fi')).toBe(true);
  });
  it('with no Outsider in play, learns so; poisoned, is told one from the script instead', () => {
    const s = scene({ ...cast, bo: 't1', di: 't3' }, opts).start();
    expect(s.truth('ann')).toEqual(['No Outsiders in play.']);
    const p = scene({ ...cast, bo: 't1', di: 'poisoner' }, opts)
      .start()
      .submit({ di: ['ann'] });
    expect(p.final('ann')).toHaveLength(1);
    expect(p.final('ann')[0]).toMatch(/^Outsiders in play: [A-Za-z ]+$/);
  });
  it('hiding a sober Recluse counts as its ability working abnormally; hiding a drunk one does not', () => {
    const s = scene(cast, opts).start().decide('godfather_recluse', 'hide');
    expect(s.res.malfunctions.map((m) => m.playerId)).toEqual([pid('ann')]);
    const drunk = scene({ ...cast, ed: 'poisoner' }, opts)
      .start()
      .submit({ ed: ['bo'] })
      .decide('godfather_recluse', 'hide');
    expect(drunk.res.malfunctions.filter((m) => m.detail.includes('hidden'))).toEqual([]);
  });
  it('the setup checklist names the choice, and holds setup until it is made', () => {
    const item = (o?: Parameters<typeof scene>[1]) =>
      scene({ ...cast, bo: 't1', di: 't3' }, o)
        .g.grimoire()
        .setup.checklist.find((c) => c.id === 'godfather');
    expect(item()).toMatchObject({ label: 'Godfather: Outsiders -1 or +1', done: false, blocking: true });
    expect(item(opts)).toMatchObject({ label: 'Godfather: Outsiders -1 or +1 (chosen: +1)', done: true });
    // -1 chosen at six players; at five there is no Outsider to take away, so it counts as +1.
    const s = scene({ ...cast, bo: 't1', di: 't3', fi: 't4' }, { fields: { godfather: { outsiders: '-1' } } });
    const label = () => s.g.grimoire().setup.checklist.find((c) => c.id === 'godfather')?.label;
    expect(label()).toBe('Godfather: Outsiders -1 or +1 (chosen: -1)');
    s.g.st({ type: 'remove_player', playerId: pid('fi') });
    expect(label()).toBe('Godfather: Outsiders -1 or +1 (chosen: +1)');
    expect(s.g.grimoire().setup.fields.find((f) => f.field === 'outsiders')?.value).toBe('+1');
    expect(s.g.grimoire().setup.counts.target).toEqual([2, 1, 1, 1]);
  });
});
