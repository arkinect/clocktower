import { roleId } from '@ct/protocol';
import { requirements } from '../abilities/registry';
import { defineJinx } from './define';
import { believes, DJINN } from './lib';

const MARIONETTE = roleId('marionette');
const HUNTSMAN = roleId('huntsman');
const DAMSEL = roleId('damsel');

export const marionetteHuntsman = defineJinx({
  a: MARIONETTE,
  b: HUNTSMAN,
  text: 'If the Marionette thinks that they are the Huntsman, the Damsel was added during setup.',
  handling: 'engine',
  source: DJINN,
  hooks: {
    // The official jinx, but for a script where the White Hart stands in for an absent Damsel: only a real Huntsman
    // brings a White Hart, so nothing is added.
    checklist: (r) =>
      believes(r, MARIONETTE, HUNTSMAN) &&
      (r.onScript(DAMSEL) || requirements(r.w.script, HUNTSMAN).every((alts) => alts.length === 1))
        ? [
            {
              id: 'jinx:marionette:huntsman',
              label:
                'Jinx (Marionette & Huntsman): the Marionette thinks they are the Huntsman, so the Damsel must be in play',
              done: r.inPlay.includes(DAMSEL),
              blocking: true,
            },
          ]
        : [],
  },
});
