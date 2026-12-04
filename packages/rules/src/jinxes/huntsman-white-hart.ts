// Homebrew: the White Hart's own jinx, which is how the Huntsman hunts it.
import { roleId, type PlayerId } from '@ct/protocol';
import { hunt } from '../roles/huntsman';
import { choosePlayers } from '../roles/lib';
import { defineJinx } from './define';
import { HOMEBREW } from './lib';

const HUNTSMAN = roleId('huntsman');
const WHITE_HART = roleId('white_hart');
const DAMSEL = roleId('damsel');
const LABEL = 'Jinx (Huntsman & White Hart)';

export const huntsmanWhiteHart = defineJinx({
  a: HUNTSMAN,
  b: WHITE_HART,
  text: "The Huntsman's ability treats the White Hart as if it were the Damsel and may choose a dead player. If the White Hart is in play, the Huntsman is in play.",
  handling: 'engine',
  source: HOMEBREW,
  hooks: {
    // On a White Hart script the Huntsman comes with the White Hart or the Damsel, and hunts either, alive or dead.
    replacePicker: (ctx) =>
      ctx.onScript(WHITE_HART)
        ? choosePlayers(
            'Huntsman',
            `${LABEL}: Once per game: choose a player, living or dead. The Damsel or White Hart, if chosen, becomes a not-in-play Townsfolk.`,
            1,
            ctx.seated,
            { decline: 'Not tonight' },
          )
        : null,
    replaceResolve(ctx) {
      if (ctx.ability.roleId !== HUNTSMAN || !ctx.onScript(WHITE_HART)) return false;
      const [t] = ctx.choice as PlayerId[];
      hunt(ctx, t && ctx.character(t) === DAMSEL ? DAMSEL : WHITE_HART);
      return true;
    },
  },
});
