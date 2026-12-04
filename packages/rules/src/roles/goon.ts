import { roleId } from '@ct/protocol';
import { defineRole } from '../abilities/define';
import { tellAlignment } from './lib';

export const goon = defineRole({
  id: roleId('goon'),
  name: 'Goon',
  type: 'outsider',
  autoplay: true,
  abilityText:
    'Each night, the 1st player to choose you with their ability is drunk until dusk. You become their alignment.',
  flags: { passive: true },
  ability: {
    onChosen(ctx, chooser) {
      // Gained abilities count too (a Philosopher's, a Cannibal's real meal); one only believed in does nothing.
      if (ctx.believed) return;
      const me = ctx.holder;
      if (!ctx.run.markChosen(`goon:${me}`)) return;
      if (ctx.impaired) {
        ctx.malfunctionIfExternal('Goon had no effect');
        ctx.outcome(`${ctx.name(chooser.player)} chose the Goon (${ctx.name(me)}), but the Goon is impaired`);
        return;
      }
      ctx.addCondition(chooser.player, 'drunk', { until: 'dusk' });
      const alignment = ctx.alignmentOf(chooser.player);
      const turned = ctx.alignmentOf(me) !== alignment;
      if (ctx.changeAlignment(me, alignment, 'the Goon was chosen') && turned) tellAlignment(ctx, me, alignment);
      ctx.outcome(`${ctx.name(chooser.player)} chose the Goon first: drunk until dusk, Goon becomes ${alignment}`);
    },
  },
});
