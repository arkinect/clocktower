// Homebrew: not an official character. The Damsel, still guessable once dead, and always with the Huntsman. The spec
// is docs/white-hart.md; how the Huntsman treats it is the jinx in jinxes/huntsman-white-hart.ts.
import { roleId, type PlayerId } from '@ct/protocol';
import { defineRole } from '../abilities/define';
import type { AbilityCtx } from '../night/context';

const WHITE_HART = roleId('white_hart');
const DAMSEL = roleId('damsel');
const HUNTSMAN = roleId('huntsman');

interface State {
  result: string | null;
  /** The day a guess was recorded: until it ends, a second Use takes it back. */
  day?: number | null;
  /** Whether that guess won. */
  won?: boolean;
  /** Who guessed whom, as recorded. */
  guess?: [PlayerId, PlayerId] | null;
}

/**
 * A Minion's public guess, alive or dead, at a White Hart alive or dead. Only the first counts: a wrong one, or a right
 * one while the White Hart is drunk or poisoned, spends it. Anyone else's guess is a bluff and spends nothing.
 */
function guess(ctx: AbilityCtx<State>, guesser: PlayerId, guessed: PlayerId) {
  ctx.markUsed();
  let summary: string;
  let won = false;
  if (ctx.character(guessed) !== WHITE_HART)
    summary = `${ctx.name(guessed)} is not the White Hart: the guess is used up.`;
  else if (ctx.isImpaired(guessed))
    summary = 'The White Hart is drunk or poisoned: the guess has no effect and is used up.';
  else {
    won = true;
    summary = `${ctx.name(guesser)} guessed the White Hart: the good team loses.`;
    ctx.suggestGameEnd('white_hart', 'evil', summary);
  }
  ctx.setState({ result: summary, day: ctx.n, won, guess: [guesser, guessed] });
  return { summary, effective: won };
}

const spent = (ctx: AbilityCtx<State>) => ctx.peers.some((a) => a.used);

export const whiteHart = defineRole<State>({
  id: WHITE_HART,
  name: 'White Hart',
  type: 'outsider',
  homebrew: true,
  autoplay: {
    claims: [
      {
        claim: 'guess',
        title: 'White Hart guess',
        fields: ['Guesser', 'Guessed'],
        says: '{0} guesses that {1} is the White Hart',
      },
    ],
  },
  abilityText:
    'All Minions know a White Hart is in play. If a Minion publicly guesses you (once), even if you are dead, your team loses. [+the Huntsman]',
  reminder: 'If a Minion publicly guesses, record it on the Day tab, right or wrong, even if the White Hart is dead.',
  flags: { oncePerGame: 'auto' },
  initialState: () => ({ result: null, day: null, won: false, guess: null }),
  night: { first: 120 },
  setupRules: { requires: [HUNTSMAN], believedMeets: true, standsIn: DAMSEL, excludes: [DAMSEL] },
  ability: {
    briefing(ctx) {
      if (ctx.believed || ctx.ability.holder.kind !== 'player') return;
      for (const id of ctx.minions) {
        if (ctx.role(ctx.character(id) as typeof WHITE_HART).believes) continue;
        ctx.notify(id, 'White Hart', ['A White Hart is in play.'], { starting: true });
      }
    },
    // A Minion made after the briefing, from the Demon whose token they keep, hears it too.
    observeCharacterChange(ctx, change) {
      if (ctx.believed || ctx.moment.kind !== 'day' || ctx.n !== 1 || !change.from) return;
      if (ctx.role(change.from).type === 'demon' && ctx.role(change.to).type === 'minion') {
        ctx.notify(change.playerId, 'White Hart', ['A White Hart is in play.'], { starting: true });
      }
    },
    // The Minions' one guess is the game's: a White Hart made later shares whether it is spent.
    onCharacterChange(ctx, change) {
      if (ctx.n >= 0 && change.to && ctx.isActive(ctx.ability))
        ctx.grantToGame(WHITE_HART, ctx.ability.used, ctx.state);
    },
    checklist(ctx) {
      if (!ctx.inPlay.includes(WHITE_HART) || !ctx.inPlay.includes(DAMSEL)) return [];
      return [
        {
          id: 'white_hart:damsel',
          label: 'The White Hart replaces the Damsel: they cannot both be in play',
          done: false,
          blocking: true,
        },
      ];
    },
    dayActions(ctx) {
      const today = ctx.ability.used && ctx.state.day === ctx.n;
      if (!ctx.firstPeer || (spent(ctx) && !today)) return [];
      // With nobody the White Hart (the Huntsman changed them, or only a Marionette thinks it), a guess does nothing.
      // A guess recorded today still shows, so it can be taken back.
      if (!today && !ctx.seated.some((id) => ctx.character(id) === WHITE_HART)) return [];
      return [
        {
          action: 'guess',
          title: ctx.ability.holder.kind === 'player' ? `White Hart (${ctx.name(ctx.holder)})` : 'White Hart',
          prompt: 'Did a Minion publicly guess who the White Hart is? Only a Minion, alive or dead, can.',
          order: 50,
          clearable: true,
          recorded: today ? (ctx.state.guess ?? null) : null,
          fields: [
            { kind: 'player', label: 'Guesser', options: ctx.minions },
            { kind: 'player', label: 'Guessed', options: ctx.seated },
          ],
        },
      ];
    },
    onClaim(ctx, { values: [guesser, guessed] }) {
      if (!guesser || !guessed || !ctx.firstPeer || spent(ctx)) return;
      if (ctx.typeOf(guesser) === 'minion') guess(ctx, guesser, guessed);
    },
    applyDayAction(ctx, _action, [guesser, guessed]) {
      if (!guesser || !guessed) {
        if (ctx.state.day !== ctx.n) return { summary: 'Nothing to take back.', effective: false };
        ctx.markUsed(false);
        if (ctx.state.won) ctx.suppressGameEnd('white_hart');
        ctx.setState({ result: null, day: null, won: false, guess: null });
        return { summary: 'Taken back: no Minion guessed.', effective: true };
      }
      return guess(ctx, guesser as PlayerId, guessed as PlayerId);
    },
    summary: (ctx) => (ctx.state.result ? [ctx.state.result] : []),
  },
});
