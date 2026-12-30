// The request built for a notice names the sides the way a notice does: sender and addressee, never the court
// words of a petition. With an advocate the sender is my client, without one the sender is I; a section 138
// notice may name the addressee the drawer. The names and tokens of hidden parties stay byte for byte.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildDocRequest } from './useDrafting';
import { buildOutgoing } from '../drafting/outgoing';

const AT = '2026-12-13T10:00:00.000Z';
const NOTICES = ALL_DEFINITIONS.filter((definition) => definition.family === 'notice').map((definition) => definition.id);
const NOTICE_LANGS = ['en', 'hi'] as const;
const ADVOCATE = [true, false] as const;

const subjectDraft = (text: string): SectionDraft => ({ sectionId: 'notice_subject', status: 'drafted', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    paragraphs: [{ id: 's1', text, factIds: [], basis: null }], instruction: null, model: null, promptVersion: null }] });

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], paperLayout: 2, ...over,
});

const build = (m: MatterBodyV1, docType: string, sectionId = 'notice_body') =>
  buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId, instruction: null, requestId: 'r-1',
    passageText: () => null });

const senderWord = (lang: 'en' | 'hi', advocate: boolean): string => {
  if (lang === 'hi') return advocate ? 'मेरे मुवक्किल' : 'मैं';
  return advocate ? 'my client' : 'I';
};

describe('a notice drafting request names the sides sender and addressee', () => {
  it('lists every notice document type in the build', () => {
    expect(NOTICES).toEqual(expect.arrayContaining(['notice_ni_138', 'notice_tpa_106']));
  });

  for (const docType of NOTICES) {
    for (const lang of NOTICE_LANGS) {
      for (const advocate of ADVOCATE) {
        it(`says sender and addressee for ${docType} in ${lang} with advocate ${String(advocate)}`, () => {
          const m = matter({ docTypeId: docType, draftLanguage: lang,
            ...(advocate ? { caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' } } : {}),
            sections: { notice_subject: subjectDraft('The petitioner issued this notice to the respondent.') } });
          const request = build(m, docType, 'notice_body');
          const raw = JSON.stringify(request);
          expect(raw).not.toMatch(/petitioner|respondent|याची|प्रतिवादी/iu);
          expect(request.matter.parties.map((party) => party.role)).toEqual(['sender', 'addressee']);
          const s = senderWord(lang, advocate);
          const a = docType === 'notice_ni_138'
            ? (lang === 'hi' ? 'चेक जारी करने वाला' : 'the drawer')
            : (lang === 'hi' ? 'प्राप्तकर्ता' : 'the addressee');
          const line = request.matter.answers.find((entry) => entry.answer.includes(s) && entry.answer.includes(a));
          expect(line, `no wording line names ${s} and ${a}`).toBeDefined();
          // The context line of the earlier section carries the notice wording as well.
          const contextText = (request.context[0]?.paragraphs[0]?.text ?? '').toLowerCase();
          expect(contextText).toContain(s.toLowerCase());
          expect(contextText).toContain(a.toLowerCase());
          expect(contextText).not.toMatch(/petitioner|respondent|याची|प्रतिवादी/iu);
        });
      }
    }
  }

  it('keeps the court words in a request that is not a notice', () => {
    const other = ALL_DEFINITIONS.find((definition) => definition.family !== 'notice'
      && definition.parties.some((party) => party.role === 'petitioner'));
    expect(other).toBeDefined();
    const request = buildDocRequest({ matter: matter({ docTypeId: other!.id }), matterId: 'd1', docType: other!.id,
      sectionId: other!.sections[0]!.key, instruction: null, requestId: 'r-1', passageText: () => null });
    expect(request.matter.parties[0]?.role).toBe('petitioner');
  });

  it('rewrites facts, chronology, descriptions and answers of a notice request', () => {
    const m = matter({ docTypeId: 'notice_ni_138', draftLanguage: 'en',
      caseDetails: { advocateName: 'Invented Advocate' },
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
          description: 'Respondent no. 2 in the old case' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      facts: [{ id: 'f1', text: 'The petitioner issued a cheque to the respondent.', source: 'advocate',
        status: 'confirmed', quote: null, createdAt: AT }],
      chronology: [{ id: 'c1', dateText: '1 January 2031',
        event: 'The petitioner demanded payment from the respondent.', annexureId: null, status: 'confirmed',
        source: 'advocate', quote: null, createdAt: AT }],
      docAnswers: { cheque_amount: '1,25,000', sender_label: 'Respondent landlord' } });
    const request = build(m, 'notice_ni_138', 'notice_body');
    const raw = JSON.stringify(request);
    expect(raw).not.toMatch(/petitioner|respondent|याची|प्रतिवादी/iu);
    expect(request.matter.facts[0]?.text).toBe('My client issued a cheque to the drawer.');
    expect(request.matter.chronology[0]?.event).toBe('My client demanded payment from the drawer.');
    expect(request.matter.parties[0]?.description).not.toMatch(/respondent/iu);
    expect(request.matter.answers.every((entry) => !/respondent/iu.test(entry.answer))).toBe(true);
  });

  it('sends a hidden word with the same token and role as the mask map gives it', () => {
    const m = matter({ docTypeId: 'notice_ni_138',
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
        { id: 'h1', role: 'other_person', order: 3, name: 'Zentapur School', aliases: [], description: '',
          hidden: true },
      ] });
    const map = buildMaskMapFromParties(m.parties);
    const hidden = map.entries.find((entry) => entry.hidden === true);
    expect(hidden).toBeDefined();
    const request = build(m, 'notice_ni_138', 'notice_body');
    const hiddenRow = request.matter.parties.find((party) => party.name === 'Zentapur School');
    expect(hiddenRow).toEqual({ name: 'Zentapur School', role: 'other_person',
      description: 'A word or name the advocate chose to hide. It is not a party to the case.' });
    const built = buildOutgoing('model', request as unknown as ModelRequest, map);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    expect(built.body.json).not.toContain('Zentapur School');
    expect(built.body.json.split(hidden!.token).length - 1).toBe(1);
  });
});
