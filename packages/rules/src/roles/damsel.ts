import { roleId, type PlayerId } from '@ct/protocol';
import { defineRole } from '../abilities/define';

const DAMSEL = roleId('damsel');

interface State {
  result: string | null;
  /** The day a right guess was confirmed: until it ends, a second Use takes it back. */
  day?: number | null;
}

export const damsel = defineRole<State>({
  id: DAMSEL,
  name: 'Damsel',
  type: 'outsider',
  autoplay: {
    claims: [
      {
        claim: 'guess',
        title: 'Damsel guess',
        fields: ['Guesser', 'Guessed'],
        says: '{0} guesses that {1} is the Damsel',
      },
    ],
  },
  abilityText: 'All Minions know a Damsel is in play. If a Minion publicly guesses you (once), your team loses.',
  reminder: 'If a Minion publicly guesses the Damsel correctly, record it on the Day tab. A wrong guess needs nothing.',
  flags: { oncePerGame: 'auto' },
  initialState: () => ({ result: null, day: null }),
  night: { first: 120 },
  ability: {
    briefing(ctx) {
      if (ctx.believed || ctx.ability.holder.kind !== 'player') return;
      for (const id of ctx.minions) {
        if (ctx.role(ctx.character(id) as typeof DAMSEL).believes) continue;
        ctx.notify(id, 'Damsel', ['A Damsel is in play.'], { starting: true });
      }
    },
    // A Minion made after the briefing, from the Demon whose token they keep, hears it too.
    observeCharacterChange(ctx, change) {
      if (ctx.believed || ctx.moment.kind !== 'day' || ctx.n !== 1 || !change.from) return;
      if (ctx.role(change.from).type === 'demon' && ctx.role(change.to).type === 'minion') {
        ctx.notify(change.playerId, 'Damsel', ['A Damsel is in play.'], { starting: true });
      }
    },
    // The evil team can still guess once this character has gone.
    onCharacterChange(ctx, change) {
      if (ctx.n >= 0 && change.to && ctx.isActive(ctx.ability)) ctx.grantToGame(DAMSEL, ctx.ability.used, ctx.state);
    },
    dayActions(ctx) {
      const today = ctx.ability.used && ctx.state.day === ctx.n;
      if (!ctx.firstPeer || (ctx.peers.some((a) => a.used) && !today)) return [];
      // With nobody the Damsel (the Huntsman changed her, or only a Marionette or Philosopher thinks it), a guess does
      // nothing, so there is nothing to ask. A guess recorded today still shows, so it can be taken back.
      if (!today && !ctx.seated.some((id) => ctx.character(id) === DAMSEL)) return [];
      return [
        {
          action: 'guess',
          title: ctx.ability.holder.kind === 'player' ? `Damsel (${ctx.name(ctx.holder)})` : 'Damsel',
          prompt: 'Did a Minion publicly guess the Damsel correctly?',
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
      if (ctx.character(guessed) === DAMSEL) ctx.role(DAMSEL).ability.applyDayAction?.(ctx, 'guess', ['yes'], 'none');
      else ctx.markUsed();
    },
    // Only a right guess is recorded. A wrong one changes nothing, so the Day tab has nothing to say about it.
    applyDayAction(ctx, _action, values) {
      if (!values.length) {
        if (ctx.state.day !== ctx.n) return { summary: 'Nothing to take back.', effective: false };
        ctx.markUsed(false);
        ctx.setState({ result: null, day: null });
        ctx.suppressGameEnd('damsel');
        return { summary: 'Taken back: no Minion guessed the Damsel.', effective: true };
      }
      ctx.markUsed();
      const damsels = ctx.seated.filter((id) => ctx.character(id) === DAMSEL);
      let summary: string;
      let win = false;
      if (!damsels.length) summary = 'Nobody is the Damsel now: nothing happens.';
      else if (damsels.every((t: PlayerId) => !ctx.isAlive(t) || ctx.isImpaired(t)))
        summary = 'The guess has no effect because the Damsel is drunk, poisoned or dead.';
      else {
        win = true;
        summary = 'The Damsel was guessed: the good team loses.';
        ctx.suggestGameEnd('damsel', 'evil', summary);
      }
      ctx.setState({ result: summary, day: ctx.n });
      return { summary, effective: win };
    },
    summary: (ctx) => (ctx.state.result ? [ctx.state.result] : []),
  },
});
