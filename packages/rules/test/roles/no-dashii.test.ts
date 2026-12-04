import { describe, expect, it } from 'vitest';
import { scene } from '../scenario';

const cast = { ann: 'clockmaker', bo: 'empath', cy: 'butler', di: 'no_dashii', ed: 'poisoner', fi: 'sailor' };
describe('No Dashii', () => {
  it('poisons the closest Townsfolk each way, alive or dead, past Outsiders and Minions', () => {
    const s = scene(cast).start();
    const poisoned = () => Object.keys(cast).filter((id) => s.impaired(id));
    expect(poisoned()).toEqual(['bo', 'fi']);
    s.dawn().kill('bo');
    expect(poisoned()).toEqual(['bo', 'fi']);
  });
  it("the night's record names the poison, on a neighbour who does not wake too", () => {
    const s = scene({ ...cast, fi: 'virgin' })
      .start()
      .dawn();
    const record = s.state.events.find((e) => e.kind === 'night_record');
    const row = record?.kind === 'night_record' ? record.rows.find((r) => r.name === 'fi') : undefined;
    expect(row).toMatchObject({ impaired: true, actions: [] });
    expect(row?.causes.join(' ')).toMatch(/No Dashii/);
  });
  it("a Scarlet Woman who becomes the No Dashii tonight poisons her neighbours in that night's record", () => {
    const s = scene({ ann: 'mayor', bo: 'scarlet_woman', cy: 'virgin', di: 'no_dashii', ed: 'empath', fi: 'sailor' })
      .start()
      .dawn()
      .dusk()
      .submit({ di: ['di'] })
      .dawn();
    expect(s.character('bo')).toBe('no_dashii');
    const record = s.state.events.findLast((e) => e.kind === 'night_record');
    const row = record?.kind === 'night_record' ? record.rows.find((r) => r.name === 'ann') : undefined;
    expect(row?.causes.join(' ')).toMatch(/No Dashii/);
  });
  it("a Scarlet Woman's new poison reaches only neighbours who act after her takeover that night", () => {
    const s = scene({ ann: 'sailor', bo: 'scarlet_woman', cy: 'empath', di: 'virgin', ed: 'no_dashii', fi: 'mayor' })
      .start()
      .dawn()
      .dusk()
      .submit({ ann: ['di'], ed: ['ed'] });
    const causes = (slot: string) => s.review().res.actors.find((a) => a.slot === slot)?.causes;
    // The Sailor acts before the No Dashii's kill, the Empath after.
    expect(causes('Sailor')).toEqual([]);
    expect(causes('Empath')).toEqual(['poisoned:No Dashii']);
  });
  it('the poison ends with the No Dashii', () => {
    const s = scene(cast).start().dawn();
    s.execute('di').dusk();
    expect(s.impaired('bo')).toBe(false);
  });
});
