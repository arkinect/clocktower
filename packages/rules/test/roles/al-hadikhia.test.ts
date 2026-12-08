// The Al-Hadikhia in depth: who is asked, what a forced dawn does, and how the answers meet the rest of the night.
import { describe, expect, it } from 'vitest';
import { as, expected, open, row, titles } from '../helpers/scene';
import { scene, type Scene } from '../scenario';
import { pid, ST } from '../helpers/game';
import { roleId } from '@ct/protocol';
import { roleDef } from '../../src/abilities/registry';
import { answerAtRandom } from '../../src/night/wake';
import { makeRng } from '../../src/util/rng';

const cast = {
  ann: 'al_hadikhia',
  bo: 'm1',
  cy: 'empath',
  di: 'gambler',
  ed: 'butler',
  fi: 'seamstress',
  gus: 'virgin',
};
const THREE = ['cy', 'di', 'ed'];
const night = (over: Record<string, string> = {}, before?: (s: Scene) => void) => {
  const s = scene({ ...cast, ...over }).start();
  s.dawn();
  before?.(s);
  return s.dusk();
};
const pick = (s: Scene, ts = THREE, who = 'ann') => s.submit({ [who]: ts }).review();
const ah = (s: Scene, id = 'ann') => row(s, id, 'al_hadikhia');
/** The Live or Die questions, without the questions to whoever wakes later. */
const lod = (s: Scene) => s.res.questions.filter((q) => q.roleId === roleId('al_hadikhia'));
const called = (...ids: string[]) => ids.map((id) => `The Al-Hadikhia has chosen ${id}.`);
/** Everyone asked again after the names keeps their choice, or makes one. */
const keepAll = (s: Scene) => {
  for (const q of open(s)) {
    const choice = q.spec.initial ?? answerAtRandom(q.spec, makeRng(1));
    s.g.as(q.playerId, { type: 'answer_question', key: q.key, choice });
  }
};

describe('the Al-Hadikhia at night', () => {
  it('nothing on night 0, then three distinct fields of any seated player, dead and self included, or "No one"', () => {
    const s = scene(cast).start();
    expect(s.specs('ann')).toEqual([]);
    s.dawn().execute('gus').dusk();
    const [spec] = s.specs('ann');
    expect(spec).toMatchObject({ title: 'Al-Hadikhia', distinct: true, allowDecline: true, declineLabel: 'No one' });
    expect(spec?.fields).toHaveLength(3);
    for (const f of spec?.fields ?? []) expect(f.options).toEqual(s.ids);
    const key = spec?.key as string;
    const submit = (values: string[]) =>
      s.g.tryAs(as('ann'), { type: 'submit_night', actions: { [key]: { values: values.map(as) } } });
    expect(submit(['cy', 'cy', 'ed']).ok).toBe(false);
    expect(submit(['ann', 'gus', 'ed']).ok).toBe(true);
  });

  it('declining: nothing happens and nothing is announced', () => {
    const s = night();
    s.submit({ ann: [] }).review();
    expect(s.res.questions).toEqual([]);
    expect(s.res.notices.filter((n) => n.title === 'Al-Hadikhia')).toEqual([]);
    expect(ah(s)?.outcome).toContain('chose no one: nothing happens');
  });

  it('asks each chosen player in order, Live or Die, and the row keeps the three names', () => {
    const s = pick(night());
    expect(lod(s).map((q) => q.playerId)).toEqual(THREE.map(as));
    expect(s.res.questions[0]?.spec.fields).toEqual([
      { kind: 'option', label: 'Your choice', options: ['live', 'die'], labels: { live: 'Live', die: 'Die' } },
    ]);
    expect(s.res.questions[0]?.spec.allowDecline).toBeFalsy();
    const before = ah(s)?.input;
    s.answer('cy', ['live']);
    expect(ah(s)?.input).toEqual(before);
    expect(JSON.stringify(before)).toContain('cy');
  });

  it('the dawn notice names all three in pick order, to every seat, and not before publishing', () => {
    const s = pick(night(), ['ed', 'cy', 'di']);
    expect(titles(s, 'fi')).not.toContain('Al-Hadikhia');
    s.dawn();
    for (const id of s.ids) expect(s.inbox(id)).toContain('The Al-Hadikhia chose ed, cy and di.');
  });

  it('die: they die as a Demon attack', () => {
    const s = pick(night());
    s.answer('cy', ['die']).answer('di', ['live']).answer('ed', ['live']);
    expect(s.res.deaths).toEqual([pid('cy')]);
    s.dawn();
    expect(s.g.player(as('cy')).life.alive).toBe(false);
    expect(JSON.stringify(s.g.player(as('cy')).life)).toContain('demon_attack');
  });

  it('live revives a dead Empath, who gets information that night and is told', () => {
    const s = pick(night({}, (x) => x.execute('cy')));
    s.answer('cy', ['live']).answer('di', ['die']).answer('ed', ['live']);
    expect(s.res.revived).toEqual([pid('cy')]);
    expect(s.truth('cy').length).toBe(1);
    s.dawn();
    expect(s.alive('cy')).toBe(true);
    expect(titles(s, 'cy')).toContain('You are alive again');
  });

  it('a Ravenkeeper revived by live and killed again is asked nothing', () => {
    const s = pick(night({ cy: 'ravenkeeper' }, (x) => x.execute('cy')));
    for (const id of THREE) s.answer(id, ['live']);
    expect(s.res.deaths).toContain(pid('cy'));
    expect(s.res.questions.filter((q) => q.playerId === pid('cy')).map((q) => q.roleId)).toEqual(['al_hadikhia']);
  });

  it('all three alive: all three die, a revived player too, who is not told they are alive', () => {
    const s = pick(night({}, (x) => x.execute('cy')));
    for (const id of THREE) s.answer(id, ['live']);
    expect(s.res.deaths).toEqual(THREE.map(as));
    expect(ah(s)?.outcome).toContain('all three are alive: all three die');
    expect(ah(s)?.outcome).not.toContain('the answers have no effect');
    s.dawn();
    expect(s.dead(...THREE)).toBe(true);
    expect(titles(s, 'cy')).not.toContain('You are alive again');
  });

  it('a Tea Lady-protected "die" counts as alive: the others die, and she still protects them', () => {
    const s = pick(night({ di: 'tea_lady', ed: 't1' }), ['cy', 'fi', 'gus']);
    s.answer('cy', ['die']).answer('fi', ['live']).answer('gus', ['live']);
    expect(s.res.deaths).toEqual([pid('fi'), pid('gus')]);
    expect(ah(s)?.outcome).toContain('all three are alive: all three die');
    s.dawn();
    expect(s.alive('cy')).toBe(true);
  });

  it('impaired: questions still asked, no effect, the notice still goes, and the review says so', () => {
    const s = night({ bo: 'poisoner' }, (x) => x.execute('gus'));
    s.submit({ bo: ['ann'] });
    pick(s, ['cy', 'di', 'gus']);
    expect(lod(s).filter((q) => !q.answered)).toHaveLength(3);
    s.answer('cy', ['die']).answer('di', ['live']).answer('gus', ['live']);
    expect(s.res.deaths).toEqual([]);
    expect(s.res.revived).toEqual([]);
    expect(ah(s)?.impaired).toBe(true);
    expect(ah(s)?.outcome).toContain('impaired: questions asked, the answers have no effect');
    expect(s.res.notices.filter((n) => n.title === 'Al-Hadikhia')).toHaveLength(7);
    // Nor do all three die when all three are alive.
    const all = night({ bo: 'poisoner' });
    all.submit({ bo: ['ann'] });
    pick(all).answer('cy', ['live']).answer('di', ['live']).answer('ed', ['live']);
    expect(ah(all)?.impaired).toBe(true);
    expect(all.res.deaths).toEqual([]);
  });

  it('a forced publish with a missing answer: no effect for them, and no "if all live, all die"', () => {
    const s = pick(night());
    s.answer('cy', ['live']).answer('di', ['live']);
    expect(ah(s)?.outcome).toContain('ed has not answered: no effect for them');
    expect(ah(s)?.outcome).toContain('the "if all live, all die" rule needs all three answers');
    s.dawn();
    for (const id of THREE) expect(s.alive(id)).toBe(true);
  });

  it('dead players are asked and answer, and the Storyteller can answer for them', () => {
    const s = pick(night({}, (x) => x.execute('cy')));
    expect(s.g.view(as('cy')).me.questions).toHaveLength(1);
    s.answer('cy', ['die']);
    const q = s.res.questions.find((x) => x.playerId === pid('di'));
    s.g.st({ type: 'answer_question_for', key: q?.key as string, choice: { values: ['live'] } });
    expect(
      open(s)
        .filter((x) => x.roleId === roleId('al_hadikhia'))
        .map((x) => x.playerId),
    ).toEqual([pid('ed')]);
  });

  it('Live/Die reaches only the asked player, and nobody else can answer or see an answer', () => {
    const s = pick(night());
    const view = (id: string) => s.g.view(as(id));
    const asked = (id: string) => view(id).me.questions.filter((q) => q.roleId === roleId('al_hadikhia'));
    const key = s.res.questions[0]?.key as string;
    expect(asked('cy').map((q) => q.key)).toEqual([key]);
    expect(asked('fi')).toEqual([]);
    expect(asked('ann')).toEqual([]);
    expect(s.g.tryAs(as('di'), { type: 'answer_question', key, choice: { values: ['die'] } }).ok).toBe(false);
    s.answer('cy', ['die']);
    for (const id of ['ann', 'fi']) expect(JSON.stringify(view(id))).not.toMatch(/"die"/);
    expect(s.g.tryAs(as('cy'), { type: 'answer_question', key, choice: { values: ['live'] } }).ok).toBe(false);
  });
});

describe('what the table hears: each name called out as it is asked', () => {
  const later = (s: Scene, id: string) =>
    s.res.questions.find((q) => q.playerId === pid(id) && q.key.endsWith(':heard'));

  it("each chosen player has heard the names up to theirs, on their phone too, and isn't told the answers", () => {
    const s = pick(night());
    expect(lod(s).map((q) => q.spec.heard)).toEqual([called('cy'), called('cy', 'di'), called('cy', 'di', 'ed')]);
    s.answer('cy', ['die']);
    const [phone] = s.g.view(as('di')).me.questions;
    expect(phone).toMatchObject({ prompt: 'Do you choose to live or die?', heard: called('cy', 'di') });
    expect(phone?.heard?.join(' ')).not.toMatch(/live|die/);
  });

  it('whoever wakes later has heard all three, and may change their choice: it is filled in, and stands until then', () => {
    const s = night();
    s.submit({ ann: ['cy', 'di', 'gus'], ed: ['fi'] }).review();
    const q = later(s, 'ed');
    expect(q?.roleId).toBe('butler');
    expect(q?.spec.heard).toEqual(called('cy', 'di', 'gus'));
    expect(q?.spec.initial).toEqual({ values: [pid('fi')] });
    expect(q?.spec.prompt).toMatch(/^Knowing this, you may change your choice\. /);
    expect(s.g.view(as('ed')).me.questions.map((x) => x.key)).toEqual([q?.key]);
    expect(row(s, 'ed', 'butler')?.input).toBe('fi');
    expect(row(s, 'ed', 'butler')?.outcome).toContain('ed may change their choice now they have heard');
    s.answer('ed', ['cy']);
    expect(row(s, 'ed', 'butler')?.input).toBe('cy');
    expect(later(s, 'ed')?.answered).toBe(true);
  });

  it('unanswered at a forced dawn: their choice stands', () => {
    const s = night();
    s.submit({ ann: ['cy', 'di', 'gus'], ed: ['fi'] }).review();
    for (const id of ['cy', 'di', 'gus']) s.answer(id, ['live']);
    expect(new Set(open(s).map((q) => q.playerId))).toEqual(new Set([pid('ed'), pid('fi')]));
    expect(row(s, 'ed', 'butler')?.input).toBe('fi');
    expect(s.g.tryAs(ST, { type: 'publish_dawn', force: false }).ok).toBe(false);
    s.dawn();
    expect(s.state.phase.kind).toBe('day');
  });

  it('who woke before the Al-Hadikhia is not asked again, nor anyone when no one is chosen', () => {
    const s = night({ bo: 'poisoner' });
    s.submit({ bo: ['gus'] });
    pick(s, ['cy', 'di', 'gus']);
    expect(later(s, 'bo')).toBeUndefined();
    const none = night();
    none.submit({ ann: [], ed: ['fi'] }).review();
    expect(none.res.questions).toEqual([]);
  });

  it('a chosen player who dies first does not wake later to be asked', () => {
    const s = pick(night());
    expect(later(s, 'ed')).toBeDefined();
    s.answer('cy', ['live']).answer('di', ['live']).answer('ed', ['die']);
    expect(later(s, 'ed')).toBeUndefined();
  });
});

describe('Jinx (Scarlet Woman & Al-Hadikhia)', () => {
  const sw = { ...cast, bo: 'scarlet_woman' };
  const takeOver = (s: Scene) => {
    s.execute('ann').dusk();
    expect(s.character('bo')).toBe('al_hadikhia');
  };
  const TITLE = 'Jinx (Scarlet Woman & Al-Hadikhia): You are the Scarlet Woman again';

  it('the old Al-Hadikhia chooses to live: she is the Scarlet Woman again, told, with a review line', () => {
    const s = scene(sw).start();
    s.dawn();
    takeOver(s);
    pick(s, ['ann', 'cy', 'di'], 'bo');
    s.answer('ann', ['live']);
    expect(ah(s, 'bo')?.outcome).toContain('Jinx (Scarlet Woman & Al-Hadikhia): bo is the Scarlet Woman again');
    s.dawn();
    expect(s.character('bo')).toBe('scarlet_woman');
    expect(s.alignment('bo')).toBe('evil');
    expect(s.g.player(pid('bo')).history.at(-1)).toMatchObject({
      to: 'scarlet_woman',
      reason: 'a second Demon came back',
    });
    expect(s.character('ann')).toBe('al_hadikhia');
    expect(titles(s, 'bo')).toContain(TITLE);
  });

  it('reviving someone else changes nothing', () => {
    const s = scene(sw).start();
    s.dawn().kill('cy');
    takeOver(s);
    pick(s, ['cy', 'di', 'ed'], 'bo');
    s.answer('cy', ['live']);
    expect(s.res.revived).toEqual([pid('cy')]);
    s.dawn();
    expect(s.alive('cy')).toBe(true);
    expect(s.character('bo')).toBe('al_hadikhia');
  });

  it('the Storyteller marking the old Al-Hadikhia alive by day does it too', () => {
    const s = scene(sw).start();
    s.dawn();
    takeOver(s);
    s.dawn();
    s.g.st({ type: 'mark_alive', playerId: as('ann'), alive: true });
    expect(s.character('bo')).toBe('scarlet_woman');
    const told = s.g.view(as('bo')).me.messages.find((m) => m.title === TITLE);
    expect(told?.lines).toEqual([roleDef(roleId('scarlet_woman')).abilityText]);
  });
});

describe('Jinx (Al-Hadikhia & Mastermind)', () => {
  const mm = {
    ann: 'al_hadikhia',
    bo: 'mastermind',
    cy: 'poisoner',
    di: 'empath',
    ed: 'gambler',
    fi: 'butler',
    gus: 'seamstress',
  };
  const GOOD = ['di', 'ed', 'fi'];
  const executed = () => scene(mm).start().dawn().execute('ann').dusk();

  it('the dead Al-Hadikhia wakes with a picker of good players only, and is waited for', () => {
    const s = executed();
    expect(expected(s)).toContain(pid('ann'));
    const [spec] = s.specs('ann');
    expect(spec?.prompt).toMatch(/^Jinx \(Al-Hadikhia & Mastermind\): /);
    expect(spec?.allowDecline).toBeFalsy();
    expect(spec?.fields).toHaveLength(3);
    for (const f of spec?.fields ?? []) expect(f.options).toEqual([pid('di'), pid('ed'), pid('fi'), pid('gus')]);
    const actions = { [spec?.key as string]: { values: ['cy', 'di', 'ed'].map(as) } };
    expect(s.g.tryAs(as('ann'), { type: 'submit_night', actions }).ok).toBe(false);
  });

  it('each chosen player has heard only the names called out up to and including theirs', () => {
    const s = pick(executed(), GOOD);
    expect(lod(s).map((q) => q.spec.heard)).toEqual([called('di'), called('di', 'ed'), called('di', 'ed', 'fi')]);
    expect(lod(s).map((q) => q.spec.prompt)).toEqual(GOOD.map(() => 'Do you choose to live or die?'));
  });

  it('all three live: "evil wins", nothing dies, the game goes on', () => {
    const s = pick(executed(), GOOD);
    expect(ah(s)?.outcome).toContain('waiting for all three answers');
    for (const id of GOOD) s.answer(id, ['live']);
    expect(ah(s)?.outcome).toContain('Jinx (Al-Hadikhia & Mastermind): evil wins');
    expect(s.res.gameEnd.find((g) => g.key === 'al_hadikhia_mastermind')?.winner).toBe('evil');
    expect(s.res.deaths).toEqual([]);
    keepAll(s);
    s.g.st({ type: 'publish_dawn', force: false });
    expect(s.state.phase.kind).toBe('day');
  });

  it('anyone choosing to die: "good wins", and they do not die', () => {
    const s = pick(executed(), GOOD);
    s.answer('di', ['live']).answer('ed', ['die']).answer('fi', ['live']);
    expect(ah(s)?.outcome).toContain('Jinx (Al-Hadikhia & Mastermind): good wins');
    expect(s.res.gameEnd.find((g) => g.key === 'al_hadikhia_mastermind')?.winner).toBe('good');
    expect(s.res.deaths).toEqual([]);
  });

  it('3 good players not chosen: "good wins"', () => {
    const s = executed().review();
    expect(ah(s)?.outcome).toContain('Jinx (Al-Hadikhia & Mastermind): 3 good players were not chosen, good wins');
    expect(s.res.questions).toEqual([]);
    expect(s.res.gameEnd.find((g) => g.key === 'al_hadikhia_mastermind')?.winner).toBe('good');
  });

  it('fewer than 3 good players to choose: they may choose no one, and good wins', () => {
    const s = scene(mm).start().dawn();
    for (const id of ['di', 'ed']) s.g.st({ type: 'set_alignment', playerId: as(id), alignment: 'evil' });
    s.execute('ann').dusk();
    expect(s.specs('ann')[0]).toMatchObject({ allowDecline: true, declineLabel: 'No one' });
    s.submit({ ann: [] }).review();
    expect(s.res.gameEnd.find((g) => g.key === 'al_hadikhia_mastermind')?.winner).toBe('good');
  });

  it('exactly 3 good players: all 3 must be chosen', () => {
    const s = scene(mm).start().dawn();
    s.g.st({ type: 'set_alignment', playerId: as('gus'), alignment: 'evil' });
    s.execute('ann').dusk();
    expect(s.specs('ann')[0]?.allowDecline).toBeFalsy();
  });

  it('while answers are missing: says who chose what and who has not answered, and nobody wins yet', () => {
    const s = pick(executed(), GOOD);
    s.answer('di', ['live']).answer('ed', ['die']);
    expect(ah(s)?.outcome).toContain('di chose to live');
    expect(ah(s)?.outcome).toContain('ed chose to die');
    expect(ah(s)?.outcome).toContain('fi has not answered');
    expect(s.res.gameEnd.find((g) => g.key === 'al_hadikhia_mastermind')).toBeUndefined();
  });

  it('a Mastermind impaired at the execution: no jinx that night, even if healthy by then, and good wins', () => {
    const s = scene(mm)
      .start()
      .submit({ cy: ['bo'] })
      .dawn();
    s.execute('ann').dusk();
    expect(s.impaired('bo')).toBe(false);
    expect(s.specs('ann')).toEqual([]);
    expect(expected(s)).not.toContain(pid('ann'));
    expect(s.winners()).toEqual(['good']);
    s.dawn();
    expect(s.winners()).toEqual(['good']);
  });

  it('a Mastermind impaired or killed only that night: the jinx still applies', () => {
    const poisoned = executed().submit({ cy: ['bo'] });
    pick(poisoned, GOOD);
    expect(row(poisoned, 'cy', 'poisoner')?.outcome).toContain('bo is poisoned');
    for (const id of GOOD) poisoned.answer(id, ['live']);
    expect(ah(poisoned)?.outcome).toContain('Jinx (Al-Hadikhia & Mastermind): evil wins');

    const dead = executed();
    dead.kill('bo');
    pick(dead, GOOD);
    for (const id of GOOD) dead.answer(id, ['live']);
    expect(ah(dead)?.outcome).toContain('Jinx (Al-Hadikhia & Mastermind): evil wins');
    expect(dead.res.deaths).toEqual([]);
  });

  it('a Scarlet Woman took over, so the dead Al-Hadikhia sleeps and the new Demon acts normally', () => {
    const s = scene({ ...mm, cy: 'scarlet_woman' }).start();
    s.dawn().execute('ann').dusk();
    expect(s.specs('ann')).toEqual([]);
    expect(expected(s)).not.toContain(pid('ann'));
    const [spec] = s.specs('cy');
    expect(spec).toMatchObject({ roleId: 'al_hadikhia', allowDecline: true, declineLabel: 'No one' });
    expect(spec?.prompt).not.toMatch(/^Jinx/);
    expect(spec?.fields[0]?.options).toEqual(s.ids);
    pick(s, GOOD, 'cy');
    s.answer('di', ['die']);
    expect(s.res.deaths).toEqual([pid('di')]);
    expect(ah(s, 'cy')?.outcome).not.toContain('Jinx');
  });

  it('not without a living Mastermind, and only the night after the execution', () => {
    const none = scene(cast).start().dawn().execute('ann').dusk();
    expect(none.specs('ann')).toEqual([]);
    const dead = scene(mm).start().dawn();
    dead.g.st({ type: 'mark_alive', playerId: as('bo'), alive: false });
    dead.execute('ann').dusk();
    expect(dead.specs('ann')).toEqual([]);
    const later = executed().dawn().dusk();
    expect(later.specs('ann')).toEqual([]);
  });
});
