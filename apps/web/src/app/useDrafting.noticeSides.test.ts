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
import { withRequestHidden } from '../drafting/docAnswerNames';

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
          expect(request.matter.parties.map((party) => party.role)).toEqual(['sender', 'addressee']);
          const s = senderWord(lang, advocate);
          const a = docType === 'notice_ni_138'
            ? (lang === 'hi' ? 'चेक जारी करने वाला' : 'the drawer')
            : (lang === 'hi' ? 'प्राप्तकर्ता' : 'the addressee');
          const line = request.matter.answers.find((entry) => entry.answer.includes(s) && entry.answer.includes(a));
          expect(line, `no wording line names ${s} and ${a}`).toBeDefined();
          // The wording line says the court words in the material mean these sides only where it speaks of this matter.
          expect(line?.answer).toMatch(lang === 'hi' ? /इस मामले/ : /this matter/);
          // The context and the earlier section's own words go as they are, never rewritten.
          expect(request.context[0]?.paragraphs[0]?.text).toBe('The petitioner issued this notice to the respondent.');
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

  it('leaves facts, chronology, descriptions, answers and party roles as they are, naming only the sides', () => {
    const m = matter({ docTypeId: 'notice_ni_138', draftLanguage: 'en',
      caseDetails: { advocateName: 'Invented Advocate' },
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
          description: 'The petitioner bank in that case' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
        { id: 'pf', role: 'proforma_respondent', order: 3, name: 'Bhavan Textiles', aliases: [],
          description: 'Proforma respondent bank' },
      ],
      facts: [{ id: 'f1', text: 'The petitioner issued a cheque to the respondent.', source: 'advocate',
        status: 'confirmed', quote: null, createdAt: AT }],
      chronology: [{ id: 'c1', date: null, dateText: '1 January 2031',
        event: 'The petitioner demanded payment from the respondent.', factIds: [], annexureId: null, quote: null,
        status: 'confirmed' }],
      reliefSought: 'In that case the respondent paid the petitioner.',
      docAnswers: { cheque_amount: '1,25,000', sender_label: 'Respondent landlord' } });
    const request = build(m, 'notice_ni_138', 'notice_body');
    expect(request.matter.parties.map((party) => party.role)).toEqual(['sender', 'addressee', 'proforma_respondent']);
    expect(request.matter.parties.map((party) => party.description))
      .toEqual(['The petitioner bank in that case', '', 'Proforma respondent bank']);
    expect(request.matter.facts[0]?.text).toBe('The petitioner issued a cheque to the respondent.');
    expect(request.matter.chronology[0]?.event).toBe('The petitioner demanded payment from the respondent.');
    expect(request.matter.reliefSought).toBe('In that case the respondent paid the petitioner.');
    expect(request.matter.answers.some((entry) => entry.answer === 'Respondent landlord')).toBe(true);
  });

  it('keeps the wording line and the side words unhidden in a Hindi notice request, and still hides a name made of them', () => {
    const m = matter({ docTypeId: 'notice_ni_138', draftLanguage: 'hi',
      caseDetails: { advocateName: 'Invented Advocate' },
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
        { id: 'h1', role: 'other_person', order: 3, name: 'Zentapur Vidyalaya', aliases: [], description: '',
          hidden: true },
      ],
      sections: { notice_subject: subjectDraft('याची ने यह नोटिस दिया।') } });
    const definition = ALL_DEFINITIONS.find((entry) => entry.id === 'notice_ni_138')!;
    const request = build(m, 'notice_ni_138', 'notice_body');
    const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
    const built = buildOutgoing('model', request as unknown as ModelRequest, map);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    // The wording line's own words reach the model unhidden.
    expect(request.matter.answers.some((entry) => entry.answer.includes('मेरे मुवक्किल'))).toBe(true);
    for (const word of ['मेरे मुवक्किल', 'चेक जारी करने वाला', 'प्राप्तकर्ता']) {
      expect(built.body.json).toContain(word);
    }
    expect(built.body.json).not.toContain('Zentapur Vidyalaya');
  });

  it('keeps a hidden name made of a side word hidden', () => {
    const m = matter({ docTypeId: 'notice_ni_138', draftLanguage: 'hi',
      caseDetails: { advocateName: 'Invented Advocate' },
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
        { id: 'h2', role: 'other_person', order: 4, name: 'मेरे मुवक्किल', aliases: [], description: '', hidden: true },
      ] });
    const definition = ALL_DEFINITIONS.find((entry) => entry.id === 'notice_ni_138')!;
    const request = build(m, 'notice_ni_138', 'notice_body');
    const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
    const built = buildOutgoing('model', request as unknown as ModelRequest, map);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    expect(built.body.json).not.toContain('मेरे मुवक्किल');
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

describe('the wording line goes with a first draft and with a redraft', () => {
  const bodyDraft = (text: string): SectionDraft => ({ sectionId: 'notice_body', status: 'drafted', currentRev: 1,
    staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
      paragraphs: [{ id: 'b1', text, factIds: [], basis: null }], instruction: null, model: null, promptVersion: null }] });
  for (const docType of ['notice_ni_138', 'notice_tpa_106']) {
    for (const lang of NOTICE_LANGS) {
      it(`is decisive in a first draft and a redraft of ${docType} in ${lang}`, () => {
        const m = matter({ docTypeId: docType, draftLanguage: lang,
          caseDetails: { advocateName: 'Invented Advocate' },
          sections: { notice_body: bodyDraft('The drawer owes my client the cheque amount.') } });
        const first = build(m, docType, 'notice_body');
        const redraft = buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId: 'notice_body',
          instruction: 'Make it shorter.', requestId: 'r-2', passageText: () => null });
        expect(redraft.task).toBe('revise_section');
        for (const request of [first, redraft]) {
          const line = request.matter.answers.find((entry) => entry.question === 'How this notice names the two sides');
          expect(line).toBeDefined();
          const answer = line?.answer ?? '';
          if (lang === 'hi') {
            expect(answer).toContain('पहले, जहाँ सामग्री इस मामले की बात करती है');
            expect(answer).toContain('"याची" का अर्थ');
            expect(answer).toContain('कभी न लिखें');
            expect(answer).toContain('[[PARTY_n]] के साथ भी नहीं');
          } else {
            expect(answer).toContain('First, where the material speaks of this matter');
            expect(answer).toContain('never write "petitioner" or "respondent"');
            expect(answer).toContain('[[PARTY_n]]');
            expect(answer).toContain('"my client"');
          }
          // The meaning comes first and the ban last.
          expect(answer.search(lang === 'hi' ? /कभी न लिखें/u : /never write/u))
            .toBeGreaterThan(answer.search(lang === 'hi' ? /"याची" का अर्थ/u : /"petitioner" means/u));
        }
      });
    }
  }
});
