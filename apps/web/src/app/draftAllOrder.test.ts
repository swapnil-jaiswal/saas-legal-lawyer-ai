import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { definitionFor } from '@arzi/core/buildDocument';
import { draftAllOrder } from './draftAllOrder';

const AT = '2026-12-13T10:00:00.000Z';
const matter = (sections: MatterBodyV1['sections'] = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});
const withWords = (sectionId: string, status: 'drafted' | 'stale' | 'approved' = 'drafted'): SectionDraft => ({
  sectionId, status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: 'p1', text: 'Words.', factIds: [], basis: null }],
    instruction: null, model: null, promptVersion: null }],
}) as SectionDraft;

describe('draftAllOrder', () => {
  it('puts the sections of a petition in dependency order, not layout order', () => {
    const def = definitionFor('petition');
    expect(def).not.toBeNull();
    expect(draftAllOrder(def!, matter()))
      .toEqual(['facts', 'grounds', 'prayer', 'affidavit', 'verification', 'synopsis']);
  });

  it('skips a section already drafted, edited, approved or stale', () => {
    const def = definitionFor('petition');
    const m = matter({
      facts: withWords('facts'),
      grounds: withWords('grounds', 'stale'),
      prayer: withWords('prayer', 'approved'),
      affidavit: withWords('affidavit'),
    });
    expect(draftAllOrder(def!, m)).toEqual(['verification', 'synopsis']);
  });

  it('follows the definitions of other types and applications', () => {
    const stay = definitionFor('stay');
    expect(stay).not.toBeNull();
    expect(draftAllOrder(stay!, matter())).toEqual(['stay_application', 'stay_affidavit']);
  });
});
