import { roleId } from '@ct/protocol';
import { defineJinx } from './define';
import { requirements } from '../abilities/registry';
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
    // On a script where another character stands in for the Damsel (the White Hart), that one's jinx asks instead.
    checklist: (r) =>
      believes(r, MARIONETTE, HUNTSMAN) && requirements(r.w.script, HUNTSMAN).includes(DAMSEL)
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
