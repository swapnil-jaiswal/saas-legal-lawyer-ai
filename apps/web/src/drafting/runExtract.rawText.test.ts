// The name guard of a paper in a case reads the paste as it was typed, before any party token stands in it: a party's
// short name inside a longer name of the case must not cut that name in two. Invented names only.
import { describe, expect, it, vi } from 'vitest';
import type { ExtractRequest } from '@arzi/core/api';
import { matterOf, personOf } from '@arzi/core/caseFixtures';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildOutgoing } from './outgoing';
import { runExtract } from './runExtract';

const paperOf = (bareFacts: string): MatterBodyV1 => matterOf({ docTypeId: 'petition', bareFacts,
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Mirel'], description: '' }],
  caseRegister: { version: 1, state: 'in', links: [] } } as unknown as Partial<MatterBodyV1>);

describe('runExtract: the guard reads the paste as typed', () => {
  it('hides a whole name of the case that begins with a short name of a party', async () => {
    const call = vi.fn(async (_body: { json: string }) =>
      ({ ok: false as const, status: 0, code: 'network' as const, message: '', retryable: true }));
    let n = 0;
    await runExtract({ matterId: 'd1', matter: paperOf('Mirel Tandakar signed the receipt.'),
      people: [personOf('x1', 'Mirel Tandakar')] }, { build: buildOutgoing, client: { call }, core: { ...K, ...G },
      now: () => '2026-12-13T10:00:00.000Z', newId: () => `id-${(n += 1)}` } as unknown as Parameters<typeof runExtract>[1]);
    expect(call).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(call.mock.calls[0]![0].json) as ExtractRequest;
    expect(sent.maskedText).toMatch(/^\[\[PARTY_\d+\]\] signed the receipt\.$/);
  });
});
