// Whether a paper prints the deponent's age, parentage and address in its affidavit opening line. Invented data only.
import { describe, expect, it } from 'vitest';
import { printsDeponentParticulars } from './deponentParticulars';
import { COURT_TEMPLATE_DATA } from './templateData';
import { matterOf, sectionOf } from './caseFixtures';
import type { CourtTemplateV1 } from './courtFormat';
import type { MatterBodyV1 } from './matter';

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const draftWithOpening = (): MatterBodyV1 =>
  matterOf({ paperLayout: 2, sections: { affidavit: sectionOf('affidavit', 'I, Zorvan Quillfeather, aged 44, depose:') } });

describe('printsDeponentParticulars', () => {
  it('is true for a petition whose affidavit opening section has text, and whose opening line prints all three', () => {
    expect(printsDeponentParticulars(draftWithOpening(), 'petition', template())).toBe(true);
  });

  it('is false while the opening section has no text in this draft, as the gate and notes read it', () => {
    expect(printsDeponentParticulars(matterOf({ paperLayout: 2 }), 'petition', template())).toBe(false);
  });

  it('is false for a paper with no affidavit opening line', () => {
    expect(printsDeponentParticulars(draftWithOpening(), 'notice_ni_138', template())).toBe(false);
  });

  it('is false when the template opening line holds none of the three placeholders', () => {
    const bare = template();
    bare.parts = { ...bare.parts, affidavitOpening: { heading: null, lines: ['I, {{deponent}}, state:'], align: 'justify' } };
    expect(printsDeponentParticulars(draftWithOpening(), 'petition', bare)).toBe(false);
  });

  it('stays conservative when the template has no parts data or is absent', () => {
    const noParts = template();
    Reflect.deleteProperty(noParts, 'parts');
    expect(printsDeponentParticulars(draftWithOpening(), 'petition', noParts)).toBe(true);
    expect(printsDeponentParticulars(draftWithOpening(), 'petition', null)).toBe(true);
  });
});
