import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

const cast = { ann: 'goon', bo: 'poisoner', cy: 'imp', di: 'empath', ed: 'butler' };
describe('Goon', () => {
  it('the first chooser is drunk and the Goon takes their alignment', () => {
    const s = scene(cast)
      .start()
      .submit({ bo: ['ann'], ed: ['ann'] })
      .dawn();
    expect(s.alignment('ann')).toBe('evil');
    expect(s.g.player(pid('ann')).history.at(-1)).toMatchObject({
      kind: 'alignment',
      from: 'good',
      to: 'evil',
      reason: 'the Goon was chosen',
    });
    expect(s.impaired('bo')).toBe(true);
    expect(s.impaired('ed')).toBe(false);
    // The drunk Poisoner's choice does nothing.
    expect(s.impaired('ann')).toBe(false);
  });
  it('a Fortune Teller who chose them hears the opposite', () => {
    const s = scene({ ...cast, di: 'fortune_teller' })
      .start()
      .submit({ di: ['ann', 'cy'] })
      .review();
    expect(s.row('di').causes.join(' ')).toMatch(/Goon/);
    expect(s.row('di').truth[0]).toMatch(/Yes/);
    expect(s.row('di').suggested[0]).toMatch(/No/);
  });
  it('is told at dawn that they changed sides, each time they do', () => {
    const s = scene(cast)
      .start()
      .submit({ bo: ['ann'] })
      .review();
    expect(s.inbox('ann')).not.toContain('You are now evil.');
    s.dawn();
    expect(s.inbox('ann')).toContain('You are now evil.');
    s.dusk()
      .submit({ bo: ['di'], ed: ['ann'] })
      .dawn();
    expect(s.alignment('ann')).toBe('good');
    expect(s.inbox('ann')).toContain('You are now good.');
  });
  it('is told nothing when chosen by a player on their own side', () => {
    const s = scene(cast)
      .start()
      .submit({ ed: ['ann'] })
      .dawn();
    expect(s.alignment('ann')).toBe('good');
    expect(s.inbox('ann')).not.toContain('You are now');
  });
  it('is told nothing while drunk or poisoned, as they do not change sides', () => {
    const s = scene(cast).start();
    s.g.st({ type: 'add_condition', target: pid('ann'), condition: 'drunk' });
    s.submit({ bo: ['ann'] }).dawn();
    expect(s.alignment('ann')).toBe('good');
    expect(s.inbox('ann')).not.toContain('You are now');
  });

  it("drunk from another player's ability: no effect, logged as a malfunction; a chooser made drunk is sober at dusk", () => {
    // The Philosopher who takes the Goon's ability makes the Goon drunk, before the Butler chooses them.
    const s = scene({ ann: 'philosopher', bo: 'goon', cy: 'imp', di: 'butler', ed: 'poisoner' })
      .start()
      .submit({ ann: ['goon'], di: ['bo'] })
      .review();
    expect(s.res.malfunctions).toContainEqual(
      expect.objectContaining({ playerId: pid('bo'), detail: 'Goon had no effect' }),
    );
    const sober = scene(cast)
      .start()
      .submit({ bo: ['ann'] })
      .dawn();
    expect(sober.impaired('bo')).toBe(true);
    sober.dusk();
    expect(sober.impaired('bo')).toBe(false);
  });

  it("a Philosopher who gains the Goon's ability: the first to choose them is drunk, and they take that side", () => {
    const s = scene({ ann: 'philosopher', bo: 'poisoner', cy: 'imp', di: 'empath', ed: 'butler' }, { extra: ['goon'] })
      .start()
      .submit({ ann: ['goon'] })
      .dawn()
      .dusk()
      .submit({ bo: ['ann'] })
      .dawn();
    expect(s.alignment('ann')).toBe('evil');
    expect(s.impaired('bo')).toBe(true);
    expect(s.impaired('ann')).toBe(false);
  });

  it('a Cannibal who ate the Goon has its ability; one shown the Goon for an evil meal does not', () => {
    const cast = { ann: 'cannibal', bo: 'imp', cy: 'poisoner', di: 'goon', ed: 'empath', fi: 'sailor' };
    const real = scene(cast).start().dawn();
    real
      .execute('di')
      .dusk()
      .submit({ cy: ['ann'] })
      .dawn();
    expect(real.alignment('ann')).toBe('evil');
    expect(real.impaired('cy')).toBe(true);
    expect(real.impaired('ann')).toBe(false);

    const fake = scene(cast).start().dawn();
    fake.execute('cy');
    fake.act('cannibal', 'fake_eat', ['goon']);
    fake
      .dusk()
      .submit({ bo: ['ann'] })
      .dawn();
    expect(fake.alignment('ann')).toBe('good');
    expect(fake.impaired('bo')).toBe(false);
  });

  it('a Marionette who thinks they are the Goon changes nothing when chosen', () => {
    const s = scene(
      { ann: 'marionette', bo: 'poisoner', cy: 'imp', di: 'empath', ed: 'butler' },
      { believed: { ann: 'goon' } },
    )
      .start()
      .submit({ bo: ['ann'] })
      .review();
    // The review does not speak of a Goon who is not there, nor count one as failing.
    expect(JSON.stringify(s.res)).not.toMatch(/chose the Goon|Goon had no effect/);
    s.dawn();
    expect(s.impaired('bo')).toBe(false);
    expect(s.impaired('ann')).toBe(true);
  });
});
