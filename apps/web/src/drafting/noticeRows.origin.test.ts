// The name scan reads the notice rows by where they come from: every advocate text is scanned, in both languages,
// first draft and redraft 1 and 2, in a fact, an interview answer, the notice subject as context, an old notice and
// an application. The app's own notice line reaches the model whole.
import { describe, expect, it, vi, afterEach } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { noticeSideWordAnswer, noticeSideWordsFor } from '@arzi/core/noticeSideWords';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from './outgoing';
import { withRequestHidden } from './docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const WITNESS = 'Tolven Harkmere';
const LEAD = {
  en: 'First, where the material speaks of this matter, ',
  hi: 'पहले, जहाँ सामग्री इस मामले की बात करती है, ',
} as const;
const MODES = ['first', 'redraft-v1', 'redraft-v2'] as const;
type Mode = (typeof MODES)[number];
const sectionDraft = (sectionId: string, text: string) => ({ sectionId, status: 'drafted', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: null }], instruction: null, model: null,
    promptVersion: null }] });

const matter = (i: { docType: string; lang: 'en' | 'hi'; mode: Mode; old?: boolean;
  fact?: string; interview?: string; subject?: string; body?: string }): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, docTypeId: i.docType, draftLanguage: i.lang,
  caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    { id: 'pf', role: 'proforma_respondent', order: 3, name: 'Bhavan Textiles', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: i.fact ?? 'The cheque was issued against an invented debt.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [],
  interview: i.interview === undefined ? [] : [{ key: 'facts_story', answer: i.interview, notApplicable: false } as never],
  sections: {
    ...(i.subject === undefined ? {} : { notice_subject: sectionDraft('notice_subject', i.subject) }),
    ...(i.body === undefined ? {} : { notice_body: sectionDraft('notice_body', i.body) }),
  },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docAnswers: { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' },
  ...(i.old === true ? {} : { paperLayout: 2 }),
} as unknown as MatterBodyV1);

const modelSection = (docType: string): string => {
  const definition = ALL_DEFINITIONS.find((d) => d.id === docType);
  if (definition === undefined) throw new Error(`no definition ${docType}`);
  const section = definition.sections.find((entry) => entry.source === 'model' && !entry.sworn)
    ?? definition.sections.find((entry) => entry.source === 'model') ?? definition.sections[0];
  if (section === undefined) throw new Error(`no section ${docType}`);
  return section.key;
};

const outgoing = (m: MatterBodyV1, docType: string, mode: Mode, sectionId: string): { json: string; parsed: unknown } => {
  if (mode === 'redraft-v2') vi.stubEnv('VITE_SECTION_CHANGES', 'on');
  const definition = ALL_DEFINITIONS.find((d) => d.id === docType)!;
  const request = buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId,
    instruction: mode === 'first' ? null : 'Make it shorter.', requestId: 'r-1', passageText: () => null });
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as unknown as ModelRequest, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  return { json: built.body.json, parsed: JSON.parse(built.body.json) as unknown };
};
const stringsOf = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === 'string') { out.push(value); return out; }
  if (Array.isArray(value)) { value.forEach((v) => stringsOf(v, out)); return out; }
  if (value !== null && typeof value === 'object') Object.values(value).forEach((v) => stringsOf(v, out));
  return out;
};

afterEach(() => { vi.unstubAllEnvs(); });

describe('the name scan reads the notice rows by where they come from', () => {
  for (const lang of ['en', 'hi'] as const) {
    const opened = `${LEAD[lang]}the witness is ${WITNESS}.`;
    for (const mode of MODES) {
      it(`hides the witness in a fact and an interview answer of a notice in ${lang} ${mode}`, () => {
        for (const docType of ['notice_ni_138', 'notice_tpa_106']) {
          const m = matter({ docType, lang, mode, fact: opened, interview: opened,
            body: 'The drawer owes my client the cheque amount.' });
          const { json } = outgoing(m, docType, mode, 'notice_body');
          expect(json, docType).not.toContain(WITNESS);
        }
      });
      it(`hides the witness in the notice subject carried as context in ${lang} ${mode}`, () => {
        const m = matter({ docType: 'notice_ni_138', lang, mode, subject: opened });
        const { json } = outgoing(m, 'notice_ni_138', mode, 'notice_body');
        expect(json).not.toContain(WITNESS);
      });
      it(`hides the witness in a fact of an old notice in ${lang} ${mode}`, () => {
        const m = matter({ docType: 'notice_ni_138', lang, mode: mode === 'redraft-v2' ? 'redraft-v1' : mode,
          old: true, fact: opened, body: 'The drawer owes my client the cheque amount.' });
        const { json } = outgoing(m, 'notice_ni_138', mode === 'redraft-v2' ? 'redraft-v1' : mode, 'notice_body');
        expect(json).not.toContain(WITNESS);
      });
      it(`hides the witness in a fact of an application in ${lang} ${mode}`, () => {
        const docType = 'interim_order_application';
        const sectionId = modelSection(docType);
        const m = matter({ docType, lang, mode, fact: opened });
        const { json } = outgoing(m, docType, mode, sectionId);
        expect(json).not.toContain(WITNESS);
      });
    }
    it(`keeps the app's own notice line whole in ${lang}`, () => {
      for (const mode of MODES) {
        const docType = 'notice_ni_138';
        const m = matter({ docType, lang, mode, body: 'The drawer owes my client the cheque amount.' });
        const { parsed } = outgoing(m, docType, mode, 'notice_body');
        const words = noticeSideWordsFor(m, docType)!;
        const line = noticeSideWordAnswer(words, docType).answer;
        expect(stringsOf(parsed), mode).toContain(line);
      }
    });
  }
});
