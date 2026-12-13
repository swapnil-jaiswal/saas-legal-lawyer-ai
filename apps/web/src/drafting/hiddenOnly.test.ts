// A register that holds only hidden words has no party in it, so no text is sent: the names in it are still unknown.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { runExtract } from './runExtract';

describe('a register with only hidden words', () => {
  it('sends nothing and says that no party is registered', async () => {
    const matter = { ...emptyMatter(), bareFacts: 'Zorvan Quillfeather left the Zentapur school.',
      parties: [{ id: 'h', role: 'other_person' as const, order: 1, name: 'Zentapur school', aliases: [], description: '', hidden: true as const }] };
    const never = (): never => { throw new Error('nothing may be built or sent'); };
    const deps = { build: never, client: { call: never }, core: { buildMaskMapFromParties, maskDeep: never } };
    const answer = await runExtract({ matterId: 'm', matter }, deps as unknown as Parameters<typeof runExtract>[1]);
    expect(answer).toMatchObject({ ok: false, code: 'unmasked_name' });
    expect(JSON.stringify(answer)).toContain('No party name is in the register yet');
  });
});
