// The guard's input matter for a paper linked to a case: only a paper with no caseRegister state gets the empty
// default; a stored register that cannot be read is kept as it is, links and all.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { personOf, stampOf } from '@arzi/core/caseFixtures';
import { buildMaskMapFromParties, mask } from '@arzi/core/masking';
import { guardLinkedRequest, guardMatterOf } from './caseGuardRequest';

const AT = '2026-12-13T10:00:00.000Z';

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

describe('guardLinkedRequest', () => {
  it('keeps the stored links of a linked paper whose caseRegister is unreadable', () => {
    const link = { itemKind: 'fact' as const, itemId: 'f1', entryId: 'e1', versionId: 'v1',
      words: { kind: 'fact' as const, text: 'Mirel Tandakar signed.' }, direction: 'given' as const, at: AT,
      decision: null, declined: null };
    const matter = base({
      caseLink: { root: 'c1', sourceDraftId: 'c1' },
      caseRegister: { version: 2, state: 'in', links: [link] },
    } as unknown as Partial<MatterBodyV1>);

    const guarded = guardLinkedRequest({
      matter, people: [personOf('p2', 'Mirel Tandakar')],
      build: () => ({ text: 'Mirel Tandakar signed.' }), newId: stampOf('g').newId,
    });
    const state = (guarded.matter as unknown as { caseRegister?: { links?: unknown[] } }).caseRegister;

    expect(state?.links).toEqual([link]);
  });

  it('leaves a linked paper with an unreadable caseRegister as it is', () => {
    const matter = base({
      caseLink: { root: 'c1', sourceDraftId: 'c1' },
      caseRegister: { version: 2, state: 'in', links: [] },
    } as unknown as Partial<MatterBodyV1>);

    expect(guardMatterOf(matter)).toBe(matter);
  });

  it('still hides a hidden case person while keeping an unreadable register as stored', () => {
    const link = { itemKind: 'fact' as const, itemId: 'f1', entryId: 'e1', versionId: 'v1',
      words: { kind: 'fact' as const, text: 'Mirel Tandakar signed.' }, direction: 'given' as const, at: AT,
      decision: null, declined: null };
    const registers = [
      { version: 2, state: 'in', links: [link] },
      'damaged',
      { version: 1, state: 'weird', links: [link] },
    ];
    for (const register of registers) {
      const matter = base({
        caseLink: { root: 'c1', sourceDraftId: 'c1' },
        caseRegister: register,
      } as unknown as Partial<MatterBodyV1>);
      const guarded = guardLinkedRequest({
        matter, people: [personOf('p2', 'Mirel Tandakar')],
        build: () => ({ text: 'Mirel Tandakar signed.' }), newId: stampOf('g').newId,
      });
      expect(guarded.added, JSON.stringify(register)).toContain('Mirel Tandakar');
      const masked = mask(guarded.request.text, buildMaskMapFromParties(guarded.matter.parties));
      expect(masked, JSON.stringify(register)).not.toContain('Mirel Tandakar');
      expect(masked, JSON.stringify(register)).toMatch(/^\[\[PARTY_\d+\]\] signed\.$/);
      expect((guarded.matter as unknown as { caseRegister?: unknown }).caseRegister, JSON.stringify(register))
        .toEqual(register);
    }
  });

  it('gives an empty default to a linked paper that holds no caseRegister state', () => {
    const matter = base({ caseLink: { root: 'c1', sourceDraftId: 'c1' } } as unknown as Partial<MatterBodyV1>);
    const guarded = guardMatterOf(matter);
    expect(guarded).not.toBe(matter);
    expect((guarded as unknown as { caseRegister?: unknown }).caseRegister)
      .toEqual({ version: 1, state: 'in', links: [] });
  });
});
