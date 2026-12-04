// The autoplay deal and a character whose setup choice has nothing to choose from (no shipped one is like that).
import { describe, expect, it } from 'vitest';
import { roleId } from '@ct/protocol';
import { deal, defineRole, registerRole } from '../../src';
import { autoScript, table } from '../helpers/autoplay';

const EMPTY = roleId('x-empty-choice');
registerRole(
  defineRole({
    id: EMPTY,
    name: 'Empty Choice',
    type: 'townsfolk',
    autoplay: true,
    abilityText: 'Has a setup choice with no options.',
    setupFields: [{ field: 'pick', title: 'Empty Choice: pick', kind: 'option', options: () => [] }],
  }),
);

describe('the deal and a setup choice with no options', () => {
  it('never deals that character, and deals the rest', () => {
    const g = table(7, [...autoScript(), EMPTY]);
    const dealt = Array.from({ length: 60 }, (_, i) => deal(g.state, i * 7919 + 5)).filter((s) => s !== null);
    expect(dealt.length).toBeGreaterThan(0);
    for (const s of dealt) expect([...s.players.values()].map((p) => p.character)).not.toContain(EMPTY);
  });
});
