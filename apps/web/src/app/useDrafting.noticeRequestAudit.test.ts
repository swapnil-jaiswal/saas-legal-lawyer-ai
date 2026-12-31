// The full reading of a notice request as it leaves the browser, after the names are hidden. A rich invented matter
// (two senders, two addressees, a proforma party, a deponent, facts with sides, interview answers, answered
// questions, the subject as context, an earlier draft for the redraft) for both notice types, English and Hindi,
// first draft and redraft (version 1 and version 2). Every string the APP writes uses sender and addressee; only the
// one wording line names petitioner and respondent, to forbid them. The advocate's own words are never changed.
import { describe, expect, it, vi, afterEach } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildDocRequest } from './useDrafting';
import { buildOutgoing } from '../drafting/outgoing';
import { withRequestHidden } from '../drafting/docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const draftOf = (sectionId: string, text: string) => ({ sectionId, status: 'drafted', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: null }], instruction: null, model: null,
    promptVersion: null }] });

// The advocate's own invented words, each holding a side word on purpose: they must reach the model unchanged.
const ADVOCATE = {
  partyDescriptions: ['The petitioner landowner', '', 'The respondent tenant', '', 'Proforma respondent', ''],
  fact: 'The petitioner issued a cheque to the respondent.',
  chronology: 'The petitioner demanded payment from the respondent.',
  annexure: 'The respondent letter',
  interview: 'The petitioner and the respondent met.',
  relief: 'The petitioner relieved.',
  answer: 'The respondent named in the lease.',
  senderLabel: 'Respondent landlord',
  subject: 'Notice by the petitioner to the respondent.',
  body: 'The drawer owes my client.',
};
const matter = (docType: string, lang: 'en' | 'hi'): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '',
  reliefSought: ADVOCATE.relief, stay: { sought: false, interimRelief: '' }, docTypeId: docType,
  draftLanguage: lang, caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: ADVOCATE.partyDescriptions[0] },
    { id: 'pb', role: 'petitioner', order: 2, name: 'Peregrine Ashdown', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 3, name: 'Mirel Tandakar', aliases: [], description: ADVOCATE.partyDescriptions[2] },
    { id: 'rb', role: 'respondent', order: 4, name: 'Ottilie Vaz', aliases: [], description: '' },
    { id: 'pf', role: 'proforma_respondent', order: 5, name: 'Bhavan Textiles', aliases: [], description: ADVOCATE.partyDescriptions[4] },
    { id: 'dp', role: 'deponent', order: 6, name: 'Dunstan Rao', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: ADVOCATE.fact, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [{ id: 'c1', date: null, dateText: '1 January 2031', event: ADVOCATE.chronology,
    factIds: [], annexureId: null, quote: null, status: 'confirmed' }],
  annexures: [{ id: 'a1', label: 'Annexure A', description: ADVOCATE.annexure, kind: 'other' } as never],
  interview: [{ key: 'facts_story', answer: ADVOCATE.interview, notApplicable: false } as never],
  sections: { notice_subject: draftOf('notice_subject', ADVOCATE.subject),
    notice_body: draftOf('notice_body', ADVOCATE.body) },
  questions: [{ id: 'q1', origin: 'extract', sectionId: null, text: 'Who is the addressee here?', factKey: null,
    status: 'answered', answer: ADVOCATE.answer, createdAt: AT, answeredAt: AT } as never],
  earlierProceedingRefs: [], authorities: [], confirmations: [], paperLayout: 2,
  docAnswers: { cheque_amount: '1,25,000', sender_label: ADVOCATE.senderLabel, filed_under: 'Section 138 of the Negotiable Instruments Act' },
} as unknown as MatterBodyV1);

/** The advocate's own strings, as they stand in the matter. */
const advocateTexts = (m: MatterBodyV1): string[] => [
  ...m.parties.map((p) => p.description), ADVOCATE.fact, ADVOCATE.chronology, ADVOCATE.annexure,
  ADVOCATE.interview, m.reliefSought, ADVOCATE.answer, ADVOCATE.senderLabel, ADVOCATE.subject,
];
const stringsOf = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === 'string') { out.push(value); return out; }
  if (Array.isArray(value)) { value.forEach((v) => stringsOf(v, out)); return out; }
  if (value !== null && typeof value === 'object') Object.values(value).forEach((v) => stringsOf(v, out));
  return out;
};
const ROLE = /petitioner|respondent|proforma|याची|प्रतिवादी|प्रत्यर्थी|औपचारिक/iu;
const WORDING_EN = 'First, where the material speaks of this matter';
const WORDING_HI = 'पहले, जहाँ सामग्री इस मामले की बात करती है';

afterEach(() => { vi.unstubAllEnvs(); });

describe('every app-written string of a notice request names the sides sender and addressee', () => {
  const definitions = ALL_DEFINITIONS.filter((d) => d.family === 'notice');
  it('covers both notice types', () => {
    expect(definitions.map((d) => d.id)).toEqual(expect.arrayContaining(['notice_ni_138', 'notice_tpa_106']));
  });
  for (const docType of ['notice_ni_138', 'notice_tpa_106']) {
    for (const lang of ['en', 'hi'] as const) {
      for (const mode of ['first', 'redraft-v1', 'redraft-v2'] as const) {
        it(`is clean for ${docType} ${lang} ${mode}`, () => {
          const m = matter(docType, lang);
          const definition = definitions.find((d) => d.id === docType)!;
          if (mode === 'redraft-v2') vi.stubEnv('VITE_SECTION_CHANGES', 'on');
          const request = buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId: 'notice_body',
            instruction: mode === 'first' ? null : 'Make it shorter.', requestId: 'r-1', passageText: () => null });
          if (mode === 'first') expect(request.task).toBe('draft_section');
          else expect(request.task).toBe('revise_section');
          if (mode === 'redraft-v2') expect((request as { reviseVersion?: number }).reviseVersion).toBe(2);
          else expect((request as { reviseVersion?: number }).reviseVersion).toBeUndefined();
          // The parties as the request carries them: each sender, each addressee, the proforma party keeps its role.
          expect(request.matter.parties.map((p) => p.role))
            .toEqual(['sender', 'sender', 'addressee', 'addressee', 'proforma_respondent', 'deponent']);
          // As it leaves the browser, after the names are hidden.
          const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
          const built = buildOutgoing('model', request as unknown as ModelRequest, map);
          if (!built.ok) throw new Error(`refused: ${built.code}`);
          expect(built.body.json).not.toContain('Zorvan Quillfeather');
          const parsed = JSON.parse(built.body.json) as unknown;
          const owned = new Set(advocateTexts(m));
          const wordingPrefix = lang === 'hi' ? WORDING_HI : WORDING_EN;
          const appHits = stringsOf(parsed).filter((s) => ROLE.test(s) && !owned.has(s)
            && s !== 'proforma_respondent'
            && !(s.includes(ADVOCATE.fact) || s.includes(ADVOCATE.chronology) || s.includes(ADVOCATE.subject)));
          // A proforma party keeps its own role value; no other app-written role value is sent.
          expect(stringsOf(parsed).filter((s) => s.includes('proforma_respondent')))
            .toEqual(['proforma_respondent']);
          const wording = appHits.filter((s) => s.includes(wordingPrefix));
          expect(wording, `appHits: ${appHits.join(' | ')}`).toHaveLength(1);
          // Only the wording line names the two forbidden words; every other app string is clean of them.
          const others = appHits.filter((s) => !s.includes(wordingPrefix) && !s.includes('[[PARTY_n]]'));
          expect(others, `app strings still naming a role: ${others.join(' | ')}`).toEqual([]);
          // The advocate's own words reached the model unchanged.
          for (const own of [ADVOCATE.fact, ADVOCATE.chronology, ADVOCATE.interview, ADVOCATE.relief]) {
            expect(built.body.json).toContain(own.replace(/"/g, '\\"'));
          }
        });
      }
    }
  }
});
