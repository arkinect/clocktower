// Homebrew: the Marionette and Huntsman jinx, for the White Hart (docs/white-hart.md).
import { roleId } from '@ct/protocol';
import { defineJinx } from './define';
import { believes, WHITE_HART_SPEC } from './lib';

const MARIONETTE = roleId('marionette');
const HUNTSMAN = roleId('huntsman');
const WHITE_HART = roleId('white_hart');

export const marionetteWhiteHart = defineJinx({
  a: MARIONETTE,
  b: WHITE_HART,
  text: 'If the Marionette thinks they are the Huntsman, the White Hart was added during setup.',
  handling: 'engine',
  source: WHITE_HART_SPEC,
  hooks: {
    checklist: (r) =>
      r.onScript(WHITE_HART) && believes(r, MARIONETTE, HUNTSMAN)
        ? [
            {
              id: 'jinx:marionette:white_hart',
              label:
                'Jinx (Marionette & White Hart): the Marionette thinks they are the Huntsman, so the White Hart must be in play',
              done: r.inPlay.includes(WHITE_HART),
              blocking: true,
            },
          ]
        : [],
  },
});
