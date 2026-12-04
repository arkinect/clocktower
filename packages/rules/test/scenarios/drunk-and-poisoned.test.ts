// What every killing Demon has in common: drunk or poisoned, it kills nobody. Who each one kills is in its own tests.
import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';
import { pid } from '../helpers/game';

/** Each Demon's choice on its second night: who it kills, sober. */
const DEMONS = [
  { role: 'imp', picks: ['cy'] },
  { role: 'no_dashii', picks: ['cy'] },
  { role: 'shabaloth', picks: ['cy', 'di'] },
  { role: 'po', picks: ['cy'] },
  { role: 'vigormortis', picks: ['cy'] },
];

/** The Demon's second night, with the Poisoner choosing `poisoned`. */
const night = (role: string, picks: string[], poisoned: string) =>
  scene({ ann: role, bo: 'poisoner', cy: 't1', di: 't2', ed: 't3', fi: 't4', gu: 't5' })
    .start()
    .nextNight()
    .submit({ bo: [poisoned], ann: picks })
    .review();

describe('a drunk or poisoned Demon', () => {
  it.each(DEMONS)('$role kills nobody', ({ role, picks }) => {
    const sober = night(role, picks, 'fi');
    expect(sober.res.deaths, `${role} sober`).toEqual(picks.map(pid));
    const poisoned = night(role, picks, 'ann');
    expect(poisoned.res.deaths, `${role} poisoned`).toEqual([]);
    expect(poisoned.res.actors.find((a) => a.playerId === pid('ann'))?.impaired, role).toBe(true);
  });
});
