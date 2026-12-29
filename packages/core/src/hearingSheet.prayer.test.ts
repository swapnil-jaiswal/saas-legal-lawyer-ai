import { describe, expect, it } from 'vitest';
import { hearingSheet } from './hearingSheet';
import type { HearingSheetInput } from './hearingSheetTypes';
import { emptyMatter } from './matterOps';
import type { MatterBodyV1, SectionDraft, SectionId } from './matter';

const sec = (sectionId: SectionId, texts: string[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at) => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: null })) }],
});

const input = (matter: Partial<MatterBodyV1> & Record<string, unknown> = {}, over: Partial<HearingSheetInput> = {}): HearingSheetInput => ({
  matter: { ...emptyMatter(), ...matter } as MatterBodyV1, title: 'Invented petition', nextDate: null, orderNote: '',
  courtName: '', labelOf: (n) => `Annexure ${n}`, chosen: null, ...over,
});

describe('hearingSheet: the relief of an application paper is its own prayer', () => {
  it('uses the stay application prayer for a petition opened at its stay application, never the petition prayer', () => {
    const sections = {
      prayer: sec('prayer', ['Quash the impugned order.']),
      stay_application: sec('stay_application', ['Stay the operation of the order.']),
    };
    const sheet = hearingSheet(input({ docTypeId: 'petition', sections }, { document: 'stay' }));
    expect(sheet.relief).toBe('Stay the operation of the order.');
    expect(sheet.missing).not.toContain('relief');
  });

  it.each(['misc_application', 'condonation_application', 'early_hearing_application', 'amendment_application',
    'substitution_application'] as const)('reads the %s prayer from its application section, never the petition prayer',
    (id) => {
      const sections = {
        prayer: sec('prayer', ['Petition prayer.']),
        application: sec('application', ['Application prayer.']),
      };
      const sheet = hearingSheet(input({ docTypeId: id, sections }));
      expect(sheet.relief).toBe('Application prayer.');
      expect(sheet.missing).not.toContain('relief');
    });

  it('names relief missing only when the application section itself is empty', () => {
    const sheet = hearingSheet(input({ docTypeId: 'misc_application', sections: {
      prayer: sec('prayer', ['Petition prayer.']),
      application: sec('application', ['   ']),
    } }));
    expect(sheet.relief).not.toBe('Petition prayer.');
    expect(sheet.missing).toContain('relief');
  });
});
