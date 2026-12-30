// The app's own day under today is written into the request after masking, and neither masking nor the guard reads or
// changes it: a register alias that is a digit run inside the date never touches it. A name anywhere else is still
// masked or refused. The relay parser's side of this is apps/relay/src/routes/model.gf230.test.ts. Invented data only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { OutgoingBodies } from '@arzi/core/api';
import { buildOutgoing } from './outgoing';

const MATTER = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const TODAY = '2026-12-30';

describe('the app day under today (gf230)', () => {
  it.each(['30', '12', '2026', '2026-12-30'])('leaves the date untouched with alias %s in the register', (alias) => {
    const map = buildMaskMapFromParties([{
      id: 'p1', name: 'Zorvan Quillfeather', aliases: [alias], order: 0,
    }]);
    const r = buildOutgoing('model', {
      task: 'extract', matterId: MATTER, requestId: 'r-1', maskedText: 'The parcel reached the shop.', today: TODAY,
    } as OutgoingBodies['model'], map);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sent = JSON.parse(r.body.json) as Record<string, unknown>;
    expect(sent.today).toBe(TODAY);
    expect(sent.maskedText).toBe('The parcel reached the shop.');
  });

  it('still masks a name in the text and still refuses a name in a query', () => {
    const map = buildMaskMapFromParties([{
      id: 'p1', name: 'Zorvan Quillfeather', aliases: ['30'], order: 0,
    }]);
    const r = buildOutgoing('model', {
      task: 'extract', matterId: MATTER, requestId: 'r-2', maskedText: 'Zorvan Quillfeather sent the parcel.', today: TODAY,
    } as OutgoingBodies['model'], map);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sent = JSON.parse(r.body.json) as Record<string, unknown>;
    expect(sent.today).toBe(TODAY);
    expect(sent.maskedText).toBe('[[PARTY_1]] sent the parcel.');
    const query = buildOutgoing('search', { query: 'Zorvan Quillfeather order', page: 0 }, map);
    expect(query.ok).toBe(false);
    if (!query.ok) expect(query.code).toBe('unmasked_name');
  });
});
