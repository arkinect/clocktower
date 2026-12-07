// Homebrew: the White Hart's own jinx, which is how the Huntsman hunts it.
import { roleId } from '@ct/protocol';
import { hunt } from '../roles/huntsman';
import { hartLost } from '../roles/white-hart';
import { choosePlayers } from '../roles/lib';
import { defineJinx } from './define';
import { HOMEBREW } from './lib';

const HUNTSMAN = roleId('huntsman');
const WHITE_HART = roleId('white_hart');
const LABEL = 'Jinx (Huntsman & White Hart)';

export const huntsmanWhiteHart = defineJinx({
  a: HUNTSMAN,
  b: WHITE_HART,
  text: "The Huntsman's ability treats the White Hart as if it were the Damsel and may choose a dead player, but finds nothing in a White Hart an evil player killed. If the Huntsman is in play, the White Hart is in play, and vice versa.",
  handling: 'engine',
  source: HOMEBREW,
  hooks: {
    // On a White Hart script it replaces the Damsel, so the Huntsman hunts it, alive or dead.
    replacePicker: (ctx) =>
      ctx.onScript(WHITE_HART)
        ? choosePlayers(
            'Huntsman',
            `${LABEL}: Once per game: choose a player, living or dead. The White Hart, if chosen, becomes a not-in-play Townsfolk.`,
            1,
            ctx.seated,
            { decline: 'Not tonight' },
          )
        : null,
    replaceResolve(ctx) {
      if (ctx.ability.roleId !== HUNTSMAN || !ctx.onScript(WHITE_HART)) return false;
      hunt(ctx, WHITE_HART, (id) => hartLost(ctx, id));
      return true;
    },
  },
});
