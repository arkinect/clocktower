// Homebrew: not an official character. The Damsel, still guessable once dead, and always with the Huntsman. How the
// Huntsman treats it is the jinx in jinxes/huntsman-white-hart.ts.
import { roleId } from '@ct/protocol';
import { defineRole } from '../abilities/define';

const WHITE_HART = roleId('white_hart');
const DAMSEL = roleId('damsel');
const HUNTSMAN = roleId('huntsman');

interface State {
  result: string | null;
  /** The day a right guess was confirmed: until it ends, a second Use takes it back. */
  day?: number | null;
}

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
  reminder:
    'If a Minion publicly guesses the White Hart correctly, even if it is dead, record it on the Day tab. A wrong guess needs nothing.',
  flags: { oncePerGame: 'auto' },
  initialState: () => ({ result: null, day: null }),
  night: { first: 120 },
  setupRules: { requires: [HUNTSMAN], standsIn: DAMSEL, excludes: [DAMSEL] },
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
      if (!ctx.firstPeer || (ctx.peers.some((a) => a.used) && !today)) return [];
      // With nobody the White Hart (the Huntsman changed them, or only a Marionette thinks it), a guess does nothing,
      // so there is nothing to ask. A guess recorded today still shows, so it can be taken back.
      if (!today && !ctx.seated.some((id) => ctx.character(id) === WHITE_HART)) return [];
      return [
        {
          action: 'guess',
          title: ctx.ability.holder.kind === 'player' ? `White Hart (${ctx.name(ctx.holder)})` : 'White Hart',
          prompt: 'Did a Minion publicly guess the White Hart correctly, alive or dead?',
          order: 50,
          emptyLabel: 'No',
          clearable: true,
          recorded: today ? ['yes'] : null,
          fields: [{ kind: 'option', label: 'Guessed', options: ['yes'], labels: { yes: 'Yes, correctly' } }],
        },
      ];
    },
    // Only the first guess by a Minion counts, so a wrong one spends it. Anyone else's is a bluff.
    onClaim(ctx, { values: [guesser, guessed] }) {
      if (!guesser || !guessed || !ctx.firstPeer || ctx.peers.some((a) => a.used)) return;
      if (ctx.typeOf(guesser) !== 'minion') return;
      if (ctx.character(guessed) === WHITE_HART)
        ctx.role(WHITE_HART).ability.applyDayAction?.(ctx, 'guess', ['yes'], 'none');
      else ctx.markUsed();
    },
    // Only a right guess is recorded. A wrong one changes nothing, so the Day tab has nothing to say about it. Unlike the
    // Damsel's, it wins whether the White Hart is alive or dead.
    applyDayAction(ctx, _action, values) {
      if (!values.length) {
        if (ctx.state.day !== ctx.n) return { summary: 'Nothing to take back.', effective: false };
        ctx.markUsed(false);
        ctx.setState({ result: null, day: null });
        ctx.suppressGameEnd('white_hart');
        return { summary: 'Taken back: no Minion guessed the White Hart.', effective: true };
      }
      ctx.markUsed();
      const harts = ctx.seated.filter((id) => ctx.character(id) === WHITE_HART);
      const win = harts.some((id) => !ctx.isImpaired(id));
      const summary = win
        ? 'The White Hart was guessed: the good team loses.'
        : 'The guess has no effect because the White Hart is drunk or poisoned.';
      if (win) ctx.suggestGameEnd('white_hart', 'evil', summary);
      ctx.setState({ result: summary, day: ctx.n });
      return { summary, effective: win };
    },
    summary: (ctx) => (ctx.state.result ? [ctx.state.result] : []),
  },
});
