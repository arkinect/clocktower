// The Storyteller's story: each night a table of rows, each day a few labelled lines.
import { describe, expect, it } from 'vitest';
import type { StoryDay, StoryNight } from '@ct/protocol';
import { scene } from '../scenario';
import { pid } from '../helpers/game';
import { TRAVELLER } from '../helpers/plain';

const cast = { ann: 'imp', bo: 'poisoner', cy: 'empath', di: 't1', ed: 't2' };

describe('the story', () => {
  const played = () => {
    const s = scene(cast)
      .start()
      .submit({ bo: ['cy'] })
      .dawn()
      .execute('di')
      .dusk()
      .submit({ ann: ['ed'], bo: ['cy'] })
      .dawn();
    return s;
  };
  const night = (s: ReturnType<typeof scene>, n: number) =>
    s.g.grimoire().story.find((e): e is StoryNight => e.kind === 'night' && e.n === n);
  const day = (s: ReturnType<typeof scene>, n: number) =>
    s.g.grimoire().story.find((e): e is StoryDay => e.kind === 'day' && e.n === n);

  it('reads Night 0, Day 1, Night 1, Day 2', () => {
    expect(
      played()
        .g.grimoire()
        .story.map((e) => `${e.kind} ${e.n}`),
    ).toEqual(['night 0', 'day 1', 'night 1', 'day 2']);
  });

  it("a poisoned Empath's row has the cause, the false information with its truth, and who was alive", () => {
    const s = played();
    const rows = night(s, 1)?.rows ?? [];
    expect(rows.map((r) => r.seat)).toEqual([0, 1, 2, 3, 4]);
    const empath = rows.find((r) => r.playerId === pid('cy'));
    expect(empath).toMatchObject({ character: 'empath', aliveAtStart: true, aliveAtEnd: true });
    expect(empath?.causes).toContain('poisoned:Poisoner');
    expect(empath?.received[0]?.truth).not.toBeNull();
    expect(rows.find((r) => r.playerId === pid('di'))).toMatchObject({ aliveAtStart: false, aliveAtEnd: false });
    expect(rows.find((r) => r.playerId === pid('ed'))).toMatchObject({ aliveAtStart: true, aliveAtEnd: false });
    expect(night(s, 1)?.deaths).toEqual([pid('ed')]);
  });

  it('a night row in full: who they are, what they did and were told, and the truth beside a false answer', () => {
    const rows = night(played(), 1)?.rows ?? [];
    const base = { believed: null, aliveAtStart: true, aliveAtEnd: true, causes: [], actions: [], received: [] };
    expect(rows).toEqual([
      {
        ...base,
        playerId: pid('ann'),
        seat: 0,
        name: 'ann',
        character: 'imp',
        alignment: 'evil',
        actions: [{ roleId: null, slot: 'Imp', input: 'ed', outcome: 'ed dies (demon attack)' }],
      },
      {
        ...base,
        playerId: pid('bo'),
        seat: 1,
        name: 'bo',
        character: 'poisoner',
        alignment: 'evil',
        actions: [{ roleId: null, slot: 'Poisoner', input: 'cy', outcome: 'cy is poisoned' }],
      },
      {
        ...base,
        playerId: pid('cy'),
        seat: 2,
        name: 'cy',
        character: 'empath',
        alignment: 'good',
        causes: ['poisoned:Poisoner'],
        actions: [{ roleId: null, slot: 'Empath', input: '(no input)', outcome: '' }],
        received: [
          {
            title: 'Empath',
            lines: ['0 of your alive neighbours are evil.'],
            truth: ['2 of your alive neighbours are evil.'],
          },
        ],
      },
      {
        ...base,
        playerId: pid('di'),
        seat: 3,
        name: 'di',
        character: 't-town-1',
        alignment: 'good',
        aliveAtStart: false,
        aliveAtEnd: false,
      },
      {
        ...base,
        playerId: pid('ed'),
        seat: 4,
        name: 'ed',
        character: 't-town-2',
        alignment: 'good',
        aliveAtEnd: false,
      },
    ]);
  });

  it('a true answer has no truth beside it; a notice is listed with what was received; a Drunk shows what they believe', () => {
    const s = scene(
      { ann: 'imp', bo: 'poisoner', cy: 'drunk', di: 'empath', ed: 't2' },
      { believed: { cy: 'clockmaker' } },
    )
      .start()
      .dawn()
      .dusk()
      .submit({ ann: ['ann'] })
      .dawn();
    const rows = night(s, 1)?.rows ?? [];
    const row = (id: string) => rows.find((r) => r.playerId === pid(id));
    expect(row('cy')).toMatchObject({ character: 'drunk', believed: 'clockmaker' });
    expect(row('di')?.received).toEqual([{ title: 'Empath', lines: [expect.any(String)], truth: null }]);
    expect(row('bo')?.received.some((x) => x.truth === null && x.lines.length > 0)).toBe(true);
    expect(row('bo')?.received.map((x) => x.title)).toContain('You are now the Imp');
  });

  it('a player impaired tonight who did nothing still shows why; a Traveller who left has no row', () => {
    const s = scene({ ...cast, vi: TRAVELLER[0] as string })
      .start()
      .dawn();
    s.g.st({ type: 'remove_traveller', playerId: pid('vi') });
    s.dusk()
      .submit({ bo: ['di'] })
      .dawn();
    const rows = night(s, 1)?.rows ?? [];
    expect(rows.find((r) => r.playerId === pid('di'))).toMatchObject({ actions: [], causes: ['poisoned:Poisoner'] });
    expect(rows.map((r) => r.playerId)).not.toContain(pid('vi'));
  });

  it('the review shows tonight exactly as the story will once dawn is published', () => {
    const s = scene(cast)
      .start()
      .submit({ bo: ['cy'] })
      .dawn()
      .execute('di')
      .dusk();
    s.submit({ ann: ['ed'], bo: ['cy'] }).review();
    const live = s.g.grimoire().review?.story;
    expect(live).toMatchObject({ kind: 'night', n: 1, deaths: [pid('ed')] });
    s.dawn();
    expect(live).toEqual(night(s, 1));
  });

  it('a day has its final execution, its deaths and its notes', () => {
    const s = scene(cast).start().dawn().execute('di');
    s.g.st({ type: 'set_notes', text: 'Loud day' });
    s.dusk();
    expect(day(s, 1)).toMatchObject({
      execution: { playerId: pid('di'), died: true },
      deaths: [{ playerId: pid('di'), cause: 'execution' }],
      notes: 'Loud day',
    });
  });

  it('a day with nothing recorded still has its card', () => {
    const s = scene(cast).start().dawn();
    expect(day(s, 1)).toMatchObject({ execution: null, deaths: [], other: [], notes: '' });
  });
});
