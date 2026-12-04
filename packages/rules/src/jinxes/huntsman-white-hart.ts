// Homebrew: the White Hart's own jinx, which is how the Huntsman hunts it (docs/white-hart.md).
import { roleId, type PlayerId } from '@ct/protocol';
import type { Reader } from '../derive/reader';
import { hunt } from '../roles/huntsman';
import { choosePlayers } from '../roles/lib';
import { defineJinx } from './define';
import { WHITE_HART_SPEC } from './lib';

const HUNTSMAN = roleId('huntsman');
const WHITE_HART = roleId('white_hart');
const MARIONETTE = roleId('marionette');
const LABEL = 'Jinx (Huntsman & White Hart)';

/** Players told they are the Huntsman who are not: the Drunk. The Marionette has a jinx of their own. */
const falseHuntsmen = (r: Reader): PlayerId[] =>
  r.seated.filter(
    (id) => r.w.setup.bag.get(id) === HUNTSMAN && ![HUNTSMAN, MARIONETTE].includes(r.character(id) as never),
  );

export const huntsmanWhiteHart = defineJinx({
  a: HUNTSMAN,
  b: WHITE_HART,
  text: "The Huntsman's ability treats the White Hart as if it were the Damsel and may choose a dead player. If the Huntsman is in play, the White Hart is in play, and vice versa.",
  handling: 'engine',
  source: WHITE_HART_SPEC,
  hooks: {
    // On a White Hart script it stands in for the Damsel, so the Huntsman hunts it all game, alive or dead.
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
      hunt(ctx, WHITE_HART);
      return true;
    },
    // Whoever thinks they are the Huntsman brings the White Hart, as the real one does (the setup rules see to that).
    checklist: (r) =>
      r.onScript(WHITE_HART) && falseHuntsmen(r).length
        ? [
            {
              id: 'jinx:huntsman:white_hart',
              label: `${LABEL}: ${r.name(falseHuntsmen(r)[0] as PlayerId)} thinks they are the Huntsman, so the White Hart must be in play`,
              done: r.inPlay.includes(WHITE_HART),
              blocking: true,
            },
          ]
        : [],
  },
});
