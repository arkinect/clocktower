// The night's commands, each at the wrong moment and at the right one.
import { describe, expect, it } from 'vitest';
import type { Command } from '@ct/protocol';
import { pid, ST } from '../helpers/game';
import { scene } from '../scenario';

const cast = { ann: 'imp', bo: 'poisoner', cy: 'empath', di: 't1', ed: 't2' };
const night = () => scene(cast).start();
const phase = (s: ReturnType<typeof scene>) => s.night;

describe('each command at its own stage', () => {
  it('while collecting, the review commands are refused, and collecting cannot be opened again', () => {
    const s = night();
    const reviewOnly: Command[] = [
      { type: 'reopen_collecting' },
      { type: 'accept_all_defaults' },
      { type: 'override_result', resultKey: 'k', lines: null },
      { type: 'record_fact', abilityId: s.ability('empath'), action: 'x', values: [] },
      { type: 'adjust_malfunctions', add: [], remove: [] },
      { type: 'answer_question_for', key: 'k', choice: { values: [] } },
      { type: 'publish_dawn', force: true },
    ];
    for (const c of reviewOnly) expect([c.type, s.g.rejected(ST, c)]).toEqual([c.type, 'Not in review.']);
    expect(s.g.rejected(pid('cy'), { type: 'answer_question', key: 'k', choice: { values: [] } })).toBe(
      'You cannot do that now.',
    );
    expect(s.g.rejected(ST, { type: 'open_collecting' })).toBe('Collecting is already open.');
  });

  it('in review, choices are no longer taken and collecting cannot be closed again', () => {
    const s = night().review();
    expect(s.g.rejected(pid('bo'), { type: 'submit_night', actions: {} })).toBe(
      'The night is not collecting choices right now.',
    );
    expect(s.g.rejected(ST, { type: 'close_collecting', force: true })).toBe('Collecting is already closed.');
  });

  it('before collecting opens, it cannot be closed unless forced, but a player can be marked as doing nothing', () => {
    const s = scene(cast);
    s.g.st({ type: 'begin_first_night', force: true });
    expect(s.g.rejected(ST, { type: 'close_collecting', force: false })).toBe('Collecting has not started.');
    // A player can be marked as doing nothing before then.
    s.g.st({ type: 'mark_no_action', playerId: pid('bo') });
    expect(phase(s).submissions.has(pid('bo'))).toBe(true);
  });

  it('collecting closes on its own terms once the countdown reaches its end, not a moment before', () => {
    const s = night();
    const deadline = phase(s).deadline as number;
    s.g.now = deadline - 2000;
    expect(s.g.rejected(ST, { type: 'close_collecting', force: false })).toMatch(/^Waiting for 1 player/);
    s.g.now = deadline - 1000;
    s.g.st({ type: 'close_collecting', force: false });
    expect(phase(s).stage).toBe('review');
  });
});

describe('refused for a player who is not seated', () => {
  it('their own choices, and choices entered for them', () => {
    const s = night();
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    expect(s.g.rejected(pid('vi'), { type: 'submit_night', actions: {} })).toBe('You are not seated in this game.');
    expect(s.g.rejected(ST, { type: 'submit_for', playerId: pid('vi'), actions: {} })).toBe('Not a seated player.');
  });
});

describe('what the commands record', () => {
  it("whether a choice was the player's own or entered for them", () => {
    const s = night();
    const spec = s.specs('bo')[0];
    s.g.as(pid('bo'), { type: 'submit_night', actions: { [spec?.key as string]: { values: [pid('cy')] } } });
    expect(phase(s).submissions.get(pid('bo'))?.byStoryteller).toBe(false);
    s.submit({ bo: ['di'] });
    expect(phase(s).submissions.get(pid('bo'))?.byStoryteller).toBe(true);
  });

  it('an override taken back with null', () => {
    const s = night()
      .submit({ bo: ['cy'] })
      .review();
    const r = s.row('cy');
    s.g.st({ type: 'override_result', resultKey: r.key, lines: ['Something else.'] });
    expect(s.final('cy')).toEqual(['Something else.']);
    s.g.st({ type: 'override_result', resultKey: r.key, lines: null });
    expect(s.final('cy')).toEqual(r.suggested);
    expect(s.row('cy').overridden).toBe(false);
    expect(s.g.rejected(ST, { type: 'override_result', resultKey: 'nope', lines: ['x'] })).toBe('No such result.');
  });

  it('a decision taken back with null', () => {
    const s = scene({ ann: 'imp', bo: 'empath', cy: 'recluse', di: 't1', ed: 't2' }).start().review();
    const d = s.res.decisions.find((x) => x.key.kind === 'registration');
    const lie = d?.options.find((o) => o.id !== d.default)?.id as string;
    s.g.st({ type: 'decide', key: d?.key as never, option: lie });
    expect(phase(s).decisions.get(d?.hash as string)?.option).toBe(lie);
    s.g.st({ type: 'decide', key: d?.key as never, option: null });
    expect(phase(s).decisions.has(d?.hash as string)).toBe(false);
  });

  it('extending the countdown leaves the night as resolved; a choice does not', () => {
    const s = night();
    const ext = s.g.tryAs(ST, { type: 'extend_countdown', seconds: 60 });
    expect(ext.ok && ext.resolutionChanged).toBe(false);
    const sub = s.g.tryAs(ST, { type: 'mark_no_action', playerId: pid('bo') });
    expect(sub.ok && sub.resolutionChanged).toBe(true);
  });

  it('only seated players are counted as malfunctioning', () => {
    const s = night().review();
    s.g.st({ type: 'adjust_malfunctions', add: [pid('di'), pid('zz')], remove: [pid('zz')] });
    expect(phase(s).malfunctionAdjust).toEqual({ add: [pid('di')], remove: [] });
  });
});

describe('dawn', () => {
  it('tells who died tonight, but not who was dead already', () => {
    const s = night()
      .dawn()
      .kill('di')
      .dusk()
      .submit({ ann: ['ed'] })
      .dawn();
    const died = (id: string) => s.g.view(pid(id)).me.messages.filter((m) => m.title === 'You have died').length;
    expect(died('ed')).toBe(1);
    expect(s.g.view(pid('ed')).me.messages.find((m) => m.title === 'You have died')?.lines).toEqual([
      'You died in the night.',
    ]);
    // Told once, when it happened by day.
    expect(died('di')).toBe(1);
  });
});
