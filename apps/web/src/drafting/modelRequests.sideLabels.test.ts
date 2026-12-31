// Requests that go to the model for a paper whose cause title prints its own side words. The fact-suggesting request
// (extract) and the support check send no party row or party label at all; the draft and revise requests keep the
// register role values and the app's side-words row names the printed words, so neither sends the register word as a
// party's name or label without the paper's own words beside it.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from './outgoing';
import { extractMaskMap, extractText } from './runExtract';
import { withRequestHidden } from './docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const APPEAL = ALL_DEFINITIONS.find((entry) => entry.id === 'first_appeal')!;
const SECTION = APPEAL.sections.find((section) => section.source === 'model')!.key;

const appeal = (lang: 'en' | 'hi'): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, docTypeId: 'first_appeal', draftLanguage: lang,
  impugnedOrder: { date: '2026-12-01', authority: 'Invented Court', text: 'The order was passed against Zorvan Quillfeather.' },
  bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' },
  caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The order was passed against an invented party.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
} as unknown as MatterBodyV1);

const jsonOf = (request: unknown, m: MatterBodyV1): string => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === 'first_appeal')!;
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as ModelRequest, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  return built.body.json;
};

describe('no model request for an appeal sends the register words as a party name or label without the title words', () => {
  for (const lang of ['en', 'hi'] as const) {
    it(`the fact-suggesting extract request carries no party row or label (${lang})`, () => {
      const m = appeal(lang);
      const registerMap = buildMaskMapFromParties(m.parties);
      const map = extractMaskMap(m, registerMap, maskDeep);
      const maskedText = maskDeep(extractText(m), map);
      const request = { task: 'extract', matterId: 'd1', requestId: 'r-1', maskedText, today: '2026-12-31' };
      const json = jsonOf(request, m);
      expect(json).not.toContain('petitioner');
      expect(json).not.toContain('respondent');
      expect(json).toContain('[[PARTY_1]]');
    });

    it(`the draft request keeps the register role values and the side-words row gives the printed words (${lang})`, () => {
      const m = appeal(lang);
      const request = buildDocRequest({ matter: m, matterId: 'd1', docType: 'first_appeal', sectionId: SECTION,
        instruction: null, requestId: 'r-1', passageText: () => null, today: '2026-12-31' });
      expect(request.matter.parties.map((party) => party.role)).toEqual(['petitioner', 'respondent']);
      const row = request.matter.answers.find((entry) => entry.question === 'How this paper names the two sides');
      expect(row).toBeDefined();
      expect(row!.answer).toContain(lang === 'hi' ? 'अपीलार्थी(गण)' : 'Appellant(s)');
      expect(row!.answer).toContain(lang === 'hi' ? 'प्रतिवादी(गण)' : 'Respondent(s)');
      // A party's name is the advocate's own party name, never a role word.
      expect(request.matter.parties.map((party) => party.name)).toEqual(['Zorvan Quillfeather', 'Mirel Tandakar']);
    });
  }

  it('the support check request carries only the claim and the passage, no party row or label', () => {
    const m = appeal('en');
    const request = { task: 'support_check', matterId: 'd1', requestId: 'r-1',
      proposition: 'The order was passed against the appellant.', passage: 'Invented passage text.' };
    const json = jsonOf(request, m);
    expect(json).not.toContain('"role"');
    expect(json).not.toContain('petitioner');
    expect(json).not.toContain('respondent');
    expect(Object.keys(request).sort()).toEqual(['matterId', 'passage', 'proposition', 'requestId', 'task']);
  });
});
