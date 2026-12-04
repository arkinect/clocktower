import { roleId } from '@ct/protocol';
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
    // Only when the Damsel is on the script. Never the White Hart in her place: only a real Huntsman brings that one.
    checklist: (r) =>
      believes(r, MARIONETTE, HUNTSMAN) && r.onScript(DAMSEL)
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
