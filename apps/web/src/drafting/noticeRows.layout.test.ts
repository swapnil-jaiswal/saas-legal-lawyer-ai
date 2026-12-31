// An old notice request (no paperLayout 2) sends the wording and note rows of 8bb921a85 byte for byte; a new notice
// request keeps the new wording row and names what the app prints in the notice; the app's rows stay whole in both.
import { describe, expect, it, vi, afterEach } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { NOTICE_SECTION_NOTE } from '@arzi/core/doctypes/notices';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { noticeSideWordAnswer, noticeSideWordsFor } from '@arzi/core/noticeSideWords';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from '../drafting/outgoing';
import { withRequestHidden } from '../drafting/docAnswerNames';
import { OLD_NOTICE_REQUESTS } from '../drafting/noticeOldRequests.fixture';

const AT = '2026-12-13T10:00:00.000Z';
const TODAY = '2026-12-31';
const WITNESS = 'Tolven Harkmere';
const PRINTED_QUESTION = 'What the app prints in this notice';
const PRINTED_ANSWER = 'The app itself prints the way of sending, the date, the addressee with the address, the '
  + 'salutation, the opening sentence that says for whom this notice is sent, and the signature block. '
  + 'Do not write any of these again in this section.';
const draftOf = (sectionId: string, text: string) => ({ sectionId, status: 'drafted', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: null }], instruction: null, model: null,
    promptVersion: null }] });
const matter = (docType: string, lang: 'en' | 'hi', i: { newLayout?: boolean; fact?: string } = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: 'Release the amount.',
  stay: { sought: false, interimRelief: '' }, docTypeId: docType, draftLanguage: lang,
  caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: i.fact ?? 'The cheque was issued against an invented debt.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docAnswers: { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' },
  sections: { notice_subject: draftOf('notice_subject', 'Notice of demand.'),
    notice_body: draftOf('notice_body', 'The drawer owes my client.') },
  ...(i.newLayout === true ? { paperLayout: 2 } : {}),
} as unknown as MatterBodyV1);

const outgoing = (m: MatterBodyV1, docType: string, sectionId: string, mode: 'first' | 'redraft-v1' | 'redraft-v2') => {
  const definition = ALL_DEFINITIONS.find((d) => d.id === docType)!;
  if (mode === 'redraft-v2') vi.stubEnv('VITE_SECTION_CHANGES', 'on');
  const request = buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId: sectionId as never,
    instruction: mode === 'first' ? null : 'Make it shorter.', requestId: 'r-1', passageText: () => null,
    today: TODAY });
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as unknown as ModelRequest, map);
  vi.unstubAllEnvs();
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  return { request, json: built.body.json };
};
const answerOf = (m: MatterBodyV1, docType: string, sectionId: string, question: string): string | undefined =>
  buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId: sectionId as never, instruction: null,
    requestId: 'r-1', passageText: () => null, today: TODAY })
    .matter.answers.find((entry) => entry.question === question)?.answer;

afterEach(() => { vi.unstubAllEnvs(); });

describe('old notice requests keep the 8bb921a85 rows', () => {
  for (const docType of ['notice_ni_138', 'notice_tpa_106']) {
    for (const lang of ['en', 'hi'] as const) {
      for (const sectionId of ['notice_subject', 'notice_body']) {
        for (const mode of ['first', 'redraft-v1', 'redraft-v2'] as const) {
          it(`sends ${docType} ${lang} ${sectionId} ${mode} as the fixed copy`, () => {
            const m = matter(docType, lang);
            const { json } = outgoing(m, docType, sectionId, mode);
            expect(json).toBe(OLD_NOTICE_REQUESTS[`${docType}|${lang}|${sectionId}|${mode}`]);
          });
        }
      }
    }
  }
});

describe('the notice rows in both layouts', () => {
  const EN_LIVE = '"my client" and the side that receives it "the drawer"';
  const HI_LIVE = 'भेजने वाले पक्ष को "मेरे मुवक्किल"';
  for (const docType of ['notice_ni_138', 'notice_tpa_106']) {
    for (const lang of ['en', 'hi'] as const) {
      it(`keeps the live wording and note rows for an old ${docType} notice in ${lang}`, () => {
        const m = matter(docType, lang);
        const words = noticeSideWordsFor(m, docType)!;
        const live = noticeSideWordAnswer(words, docType, false);
        expect(answerOf(m, docType, 'notice_body', live.question)).toBe(live.answer);
        expect(live.answer).toContain(lang === 'hi' ? HI_LIVE
          : (docType === 'notice_ni_138' ? EN_LIVE : '"the addressee"'));
        expect(answerOf(m, docType, 'notice_body', 'Note for this section')).toBe(NOTICE_SECTION_NOTE);
        expect(answerOf(m, docType, 'notice_body', PRINTED_QUESTION)).toBeUndefined();
      });
      it(`sends the new wording row and the printed-lines row for a new ${docType} notice in ${lang}`, () => {
        const m = matter(docType, lang, { newLayout: true });
        const words = noticeSideWordsFor(m, docType)!;
        const fresh = noticeSideWordAnswer(words, docType);
        expect(fresh.answer).toContain(lang === 'hi' ? 'पहले, जहाँ सामग्री' : 'First, where the material speaks');
        expect(answerOf(m, docType, 'notice_body', 'How this notice names the two sides')).toBe(fresh.answer);
        expect(answerOf(m, docType, 'notice_body', PRINTED_QUESTION)).toBe(PRINTED_ANSWER);
        expect(answerOf(m, docType, 'notice_body', 'Note for this section')).toBeUndefined();
      });
    }
  }
  it("keeps the app's own rows whole and still hides a name in an advocate fact, in both layouts", () => {
    for (const newLayout of [false, true]) {
      for (const docType of ['notice_ni_138', 'notice_tpa_106']) {
        const m = matter(docType, 'en', { newLayout, fact: `The cheque was issued to ${WITNESS}.` });
        const { json } = outgoing(m, docType, 'notice_body', 'first');
        expect(json, `${docType} new=${String(newLayout)}`).not.toContain(WITNESS);
        expect(json, `${docType} new=${String(newLayout)}`)
          .toContain(newLayout ? PRINTED_ANSWER : NOTICE_SECTION_NOTE);
      }
    }
  });
});
