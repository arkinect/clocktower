// Setup's commands: what each refuses, and what it leaves.
import { describe, expect, it } from 'vitest';
import { pid, seated, ST } from '../helpers/game';
import { findRole } from '../../src';
import { scene } from '../scenario';

const cast = { ann: 'imp', bo: 'poisoner', cy: 'empath', di: 't1', ed: 't2' };
const names = Object.keys(cast);
const zz = pid('zz');

describe('the script and the seats', () => {
  it('a script with any unknown role is refused', () => {
    const g = seated(names);
    expect(g.rejected(ST, { type: 'set_script', roleIds: ['empath', 'nobody'] as never })).toBe('Unknown role.');
  });

  it('seating leaves out who is not in the game and the Storyteller, and refuses a player twice', () => {
    const g = seated(names);
    g.st({ type: 'set_seating', order: [pid('bo'), zz, ST, pid('ann')] });
    expect(g.state.seats.map((x) => x.playerId)).toEqual([pid('bo'), pid('ann')]);
    expect(g.rejected(ST, { type: 'set_seating', order: [pid('bo'), pid('bo')] })).toBe(
      'Duplicate players in seating.',
    );
  });

  it('a shuffle seats everyone but the Storyteller', () => {
    const g = seated(names);
    g.st({ type: 'set_seating', order: [pid('bo')] });
    g.st({ type: 'randomise_seating' });
    expect(g.state.seats.map((x) => x.playerId).sort()).toEqual(names.map(pid).sort());
  });
});

describe('settings', () => {
  it('changes only what it names; a new countdown restarts one running, not one that has ended', () => {
    const s = scene(cast);
    const before = s.state.settings;
    s.g.st({ type: 'set_settings', followUpExtensionSeconds: 70 });
    expect(s.state.settings).toEqual({ ...before, followUpExtensionSeconds: 70 });
    s.start();
    s.g.st({ type: 'set_settings', countdownSeconds: 20 });
    expect(s.night.deadline).toBe(s.g.now + 20_000);
    s.review();
    const closed = s.night.deadline;
    s.g.st({ type: 'set_settings', countdownSeconds: 40 });
    expect(s.night.deadline).toBe(closed);
  });
});

describe('characters', () => {
  it('the first night has nobody having seen their character yet', () => {
    const s = scene(cast);
    s.g.as(pid('cy'), { type: 'seen_role' });
    s.start();
    expect(s.state.players.get(pid('cy'))?.hasSeenRole).toBe(false);
  });

  it('during the game, a character held by someone alive is refused; held by the dead, allowed, and the player told', () => {
    const s = scene(cast).start().dawn();
    expect(s.g.rejected(ST, { type: 'assign_character', playerId: pid('di'), roleId: 'empath' as never })).toBe(
      'That character is already assigned.',
    );
    s.kill('cy');
    s.g.st({ type: 'set_settings', notifyOnRoleChange: true });
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: 'empath' as never });
    expect(s.character('di')).toBe('empath');
    expect(s.g.view(pid('di')).me.messages.at(-1)).toMatchObject({
      title: 'Your role has changed',
      lines: ['You are now the Empath.', expect.stringMatching(/neighbours/)],
    });
    // Given again what they have: nothing changes, nothing is said.
    const told = s.g.view(pid('di')).me.messages.length;
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: 'empath' as never });
    expect(s.g.view(pid('di')).me.messages).toHaveLength(told);
  });

  it('many at once: no character twice, only seated players and script characters; whoever held one given away loses it', () => {
    const s = scene(cast);
    const many = (assignments: Record<string, string>) =>
      s.g.tryAs(ST, {
        type: 'assign_many',
        assignments: Object.fromEntries(Object.entries(assignments).map(([p, r]) => [pid(p), r])) as never,
      });
    expect(many({ di: 'empath', ed: 'empath' })).toMatchObject({ ok: false, error: 'Duplicate characters.' });
    expect(many({ zz: 'empath' })).toMatchObject({ ok: false, error: 'Invalid assignment.' });
    expect(many({ di: 'nobody' })).toMatchObject({ ok: false, error: 'Invalid assignment.' });
    expect(many({ di: 'empath', ed: 'nobody' })).toMatchObject({ ok: false, error: 'Invalid assignment.' });
    expect(many({ di: 'empath' }).ok).toBe(true);
    expect([s.character('cy'), s.character('di')]).toEqual([null, 'empath']);
    // Those not named keep theirs.
    expect(s.character('ann')).toBe('imp');
  });

  it('an alignment set by hand goes in the history during the game only, and only when it changes', () => {
    const s = scene(cast);
    expect(s.g.rejected(ST, { type: 'set_alignment', playerId: zz, alignment: 'evil' })).toBe(
      'Assign a character first.',
    );
    s.g.st({ type: 'set_alignment', playerId: pid('cy'), alignment: 'evil' });
    const history = () => s.state.players.get(pid('cy'))?.history.filter((h) => h.kind === 'alignment') ?? [];
    expect(history()).toEqual([]);
    s.start().dawn();
    s.g.st({ type: 'set_alignment', playerId: pid('cy'), alignment: 'evil' });
    expect(history()).toEqual([]);
    s.g.st({ type: 'set_alignment', playerId: pid('cy'), alignment: 'good' });
    expect(history()).toMatchObject([{ from: 'evil', to: 'good', reason: 'Storyteller' }]);
    // At night too.
    s.dusk();
    s.g.st({ type: 'set_alignment', playerId: pid('cy'), alignment: 'evil' });
    expect(history()).toHaveLength(2);
  });
});

describe('bluffs and setup choices', () => {
  it('bluffs: no role twice, every one out of play', () => {
    const s = scene(cast);
    s.g.st({ type: 'suggest_bluffs' });
    const [a, b] = s.state.setup.bluffs as unknown as [string, string];
    expect(s.g.rejected(ST, { type: 'set_bluffs', roleIds: [a, a] as never })).toBe('Choose up to 3 different roles.');
    expect(s.g.rejected(ST, { type: 'set_bluffs', roleIds: [a, 'empath'] as never })).toBe(
      'Bluffs must be enabled good roles that are not in play.',
    );
    s.g.st({ type: 'set_bluffs', roleIds: [b, a] as never });
    expect(s.state.setup.bluffs).toEqual([b, a]);
  });

  it('a character for a player not yet seated, or a believed one for a character that has none', () => {
    const s = scene(cast);
    s.g.as(null, { type: 'join', id: pid('vi'), name: 'vi', rolePreference: 'none', wantsStoryteller: false });
    s.g.st({ type: 'set_seating', order: s.state.seats.map((x) => x.playerId).filter((x) => x !== pid('vi')) });
    expect(s.g.rejected(ST, { type: 'assign_character', playerId: pid('vi'), roleId: 'empath' as never })).toBe(
      'Seat the player first.',
    );
    // Nor does the game start without them, even forced.
    expect(s.g.rejected(ST, { type: 'begin_first_night', force: true })).toBe('Seat everyone first.');
    expect(s.g.rejected(ST, { type: 'set_believed', playerId: pid('cy'), roleId: null })).toBe(
      'That character has no believed character.',
    );
  });

  it('a deal suggested for nobody, and a first night with nobody, or with every missing choice named', () => {
    const g = seated(names);
    g.st({ type: 'set_seating', order: [] });
    expect(g.rejected(ST, { type: 'suggest_distribution' })).toBe('Seat players first.');
    expect(g.rejected(ST, { type: 'begin_first_night', force: true })).toBe('Nobody is seated.');
    const s = scene(
      { ...cast, cy: 'fortune_teller', di: 'balloonist' },
      { fields: { fortune_teller: { herring: null } } as never },
    );
    expect(s.g.rejected(ST, { type: 'begin_first_night', force: false })).toMatch(/^Setup is incomplete: .+; .+$/);
  });

  it('a first night with no Demon on the script', () => {
    const s = scene(cast);
    s.g.st({ type: 'set_script', roleIds: s.state.script.filter((r) => findRole(r)?.type !== 'demon') });
    s.g.st({ type: 'suggest_bluffs' });
    expect(s.g.rejected(ST, { type: 'begin_first_night', force: false })).toBe('No Demon is enabled.');
  });

  it('too few good roles out of play for three bluffs', () => {
    const s = scene(cast);
    s.g.st({ type: 'set_script', roleIds: ['imp', 'poisoner', 'empath', 'mayor', 'slayer'] as never });
    expect(s.g.rejected(ST, { type: 'suggest_bluffs' })).toBe('Not enough good roles out of play for 3 bluffs.');
  });

  it('a written choice is kept trimmed; a choice the role does not have cannot be suggested', () => {
    const s = scene(
      { ...cast, cy: 'mezepheles', fi: 'fortune_teller' },
      { fields: { fortune_teller: { herring: 'di' } } },
    );
    s.g.st({ type: 'set_setup_field', abilityId: s.ability('mezepheles'), field: 'word', value: '  apple  ' });
    expect((s.state.abilities.get(s.ability('mezepheles'))?.state as { setup: object }).setup).toMatchObject({
      word: 'apple',
    });
    expect(
      s.g.rejected(ST, { type: 'suggest_setup_field', abilityId: s.ability('fortune_teller'), field: 'nothing' }),
    ).toBe('That choice has no suggestion.');
    // A role with no setup choices at all.
    expect(s.g.rejected(ST, { type: 'suggest_setup_field', abilityId: s.ability('imp'), field: 'word' })).toBe(
      'That choice has no suggestion.',
    );
    expect(s.g.rejected(ST, { type: 'set_setup_field', abilityId: s.ability('imp'), field: 'word', value: 'x' })).toBe(
      'That role has no such setup choice.',
    );
    // An ability that is not in the game.
    const zzAbility = 'a999' as never;
    expect(s.g.rejected(ST, { type: 'set_setup_field', abilityId: zzAbility, field: 'word', value: 'x' })).toBe(
      'No such ability.',
    );
    expect(s.g.rejected(ST, { type: 'suggest_setup_field', abilityId: zzAbility, field: 'word' })).toBe(
      'No such ability.',
    );
  });

  it("the grimoire says which choices can be suggested, and which are shown on a player's row", () => {
    const s = scene({ ...cast, ann: 'lil_monsta', cy: 'fortune_teller' });
    const field = (name: string) => s.g.grimoire().setup.fields.find((f) => f.field === name);
    expect(field('herring')).toMatchObject({ suggestible: true });
    expect(field('herring')).not.toHaveProperty('row');
    expect(field('minion')).toMatchObject({ suggestible: false, row: { playerId: pid('ann'), label: 'plays as' } });
  });
});

describe('what an unassigned character leaves behind', () => {
  const live = (s: ReturnType<typeof scene>) => [...s.state.abilities.values()].length;

  it('in setup, nothing: a character taken away or no longer believed is gone', () => {
    const s = scene({ ...cast, di: 'drunk' }, { believed: { di: 'mayor' } });
    const before = live(s);
    const gone = () => [...s.state.abilities.values()].every((a) => a.activeUntil !== 'removed');
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'mayor' as never });
    expect(gone()).toBe(true);
    s.g.st({ type: 'set_believed', playerId: pid('di'), roleId: 'slayer' as never });
    expect(gone()).toBe(true);
    expect(live(s)).toBe(before);
  });

  it("during the game, the change is in the player's history, as the Storyteller's, and the old character is kept", () => {
    const s = scene(cast).start().dawn();
    s.g.st({ type: 'assign_character', playerId: pid('di'), roleId: 'mayor' as never });
    expect(s.state.players.get(pid('di'))?.history.at(-1)).toMatchObject({ reason: 'Storyteller reassignment' });
    // The character they had is kept, as no longer theirs: the night's record may still name it.
    expect(s.state.abilities.get(s.ability('t1'))?.activeUntil).toBe('removed');
    // At night too.
    s.dusk();
    s.g.st({ type: 'assign_character', playerId: pid('ed'), roleId: 'virgin' as never });
    expect(s.state.players.get(pid('ed'))?.history.at(-1)).toMatchObject({ reason: 'Storyteller reassignment' });
    expect(s.state.abilities.get(s.ability('t2'))?.activeUntil).toBe('removed');
  });

  it('an ability their old character gave them goes with it', () => {
    const s = scene({ ...cast, cy: 'philosopher' })
      .start()
      .submit({ cy: ['empath'] })
      .dawn();
    const gained = () =>
      [...s.state.abilities.values()].filter((a) => a.roleId === 'empath' && a.activeUntil !== 'removed');
    expect(gained()).toHaveLength(1);
    s.g.st({ type: 'assign_character', playerId: pid('cy'), roleId: 'mayor' as never });
    expect(gained()).toEqual([]);
  });

  it('a suggested deal leaves whoever keeps their character as they were', () => {
    const s = scene(cast);
    const ids = () => new Map([...s.state.abilities.values()].map((a) => [a.id, a.roleId]));
    // Five characters for five players: some will keep theirs.
    s.g.st({ type: 'set_script', roleIds: ['imp', 'poisoner', 'empath', 'mayor', 'slayer'] as never });
    s.g.st({ type: 'suggest_distribution' });
    let checked = 0;
    for (let i = 0; i < 20 && checked < 3; i++) {
      const first = ids();
      const holders = new Map(names.map((n) => [n, s.character(n)]));
      s.g.st({ type: 'suggest_distribution' });
      for (const n of names.filter((x) => s.character(x) === holders.get(x))) {
        expect(first.get(s.ability(s.character(n) as string))).toBe(s.character(n));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
