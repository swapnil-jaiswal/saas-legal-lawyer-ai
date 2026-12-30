// One test for every request builder: the advocate's typed facts, answers and quoted passages arrive in the request
// exactly as typed, in English and in Hindi, with name hiding off and with name hiding on (where the hidden names,
// and nothing else, become their tokens). Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildSectionRequest } from '@arzi/core/sections';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeId, SectionKey } from '@arzi/core/doctype';
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading';
import type { ReadDocument } from '@arzi/core/reading/contract';
import type { ModelRequest } from '@arzi/core/api';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from './outgoing';
import { withRequestHidden } from './docAnswerNames';
import { withLeaveSkip } from './caseGuardRequest';
import type { ReadingTransport } from '../contractReading';
import { runReading } from '../reading/readingClient';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';

// Every capitalised name below is invented; the hidden word is a place the advocate chose to hide.
const PARTY_NAME = 'Zorvan Quillfeather';
const HIDDEN_NAME = 'Zentapur School';

const FACT = `The petitioner paid Rs 47,500 in cash on 4 April 2031 at ${HIDDEN_NAME}.`;
const CHRON_DATE = '4 April 2031';
const CHRON_EVENT = `Payment of Rs 47,500 was made at ${HIDDEN_NAME} before the mediator.`;
const ANNEXURE_LABEL = 'Annexure 1';
const ANNEXURE_DESC = 'Receipt for Rs 47,500 dated 4 April 2031, signed in blue ink.';
const INTERVIEW_ANSWER = 'The notice was served on 12 May 2031 at the market gate.';
const ORDER_TEXT = 'The demand of Rs 92,300 was upheld by the rent tribunal.';
const RELIEF = 'Quash the demand of Rs 92,300 with costs of Rs 11,000.';
const INTERIM = 'Stay the demand of Rs 92,300 until the petition is decided.';
const QUESTION_TEXT = 'What was paid in cash?';
const QUESTION_ANSWER = 'The receipt was issued in two parts, Rs 20,000 and Rs 27,500.';
const DOC_ANSWER = 'Whether the demand of Rs 92,300 was served before the hearing on 4 April 2031.';
const INSTRUCTION = `Set out the payment of Rs 47,500 at ${HIDDEN_NAME} in two sentences.`;
const PASSAGE = `The rent tribunal held that the demand of Rs 92,300 was paid at ${HIDDEN_NAME} in cash.`;
const PAGE_TEXT = `${PARTY_NAME} filed the suit about the land at ${HIDDEN_NAME} in the year 2021.`;
const FOCUS = `Rent paid at ${HIDDEN_NAME} for the plot held by ${PARTY_NAME}`;

const party = (id: string, order: number, name: string, role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases: [], description: '' });

const baseMatter = (lang: 'en' | 'hi'): M.MatterBodyV1 => {
  const m = emptyMatter();
  m.draftLanguage = lang;
  m.parties = [party('pa', 1, PARTY_NAME, 'petitioner')];
  m.facts = [{ id: 'f1', text: FACT, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }];
  m.chronology = [{ id: 'c1', date: null, dateText: CHRON_DATE, event: CHRON_EVENT, factIds: [], annexureId: null,
    quote: null, status: 'confirmed' }];
  m.annexures = [{ id: 'a1', label: ANNEXURE_LABEL, description: ANNEXURE_DESC, date: null, attached: true, scanned: false }];
  m.interview = [{ key: 'delay', answer: INTERVIEW_ANSWER, notApplicable: false, answeredAt: AT }];
  m.impugnedOrder = { text: ORDER_TEXT, date: null, authority: 'the rent tribunal', reference: '' };
  m.reliefSought = RELIEF;
  m.stay = { sought: true, interimRelief: INTERIM };
  m.questions = [{ id: 'q1', origin: 'model', sectionId: 'facts', text: QUESTION_TEXT, factKey: null,
    status: 'answered', answer: QUESTION_ANSWER, createdAt: AT, answeredAt: AT }];
  m.authorities = [{ authority: { id: 'au1', title: 'Reported decision', citation: '2031 INVENT 17' },
    passages: [{ id: 'p1', quote: null }] } as never];
  return m;
};

const passageText = (authorityId: string, passageId: string): string | null =>
  authorityId === 'au1' && passageId === 'p1' ? PASSAGE : null;

const draftOf = (sectionId: string, text: string): M.SectionDraft => ({ sectionId: sectionId as never, status: 'drafted',
  currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null,
    promptVersion: null, paragraphs: [{ id: 'p1', text, factIds: ['f1'], basis: null }] }] });

type Built = ReturnType<typeof buildSectionRequest>;
type Case = { name: string; docTypeId: string; docRequest: boolean; sectionId: string; revise: boolean;
  build: (lang: 'en' | 'hi') => { m: M.MatterBodyV1; request: Built } };

const matterFor = (lang: 'en' | 'hi', withDrafts: (m: M.MatterBodyV1) => void): M.MatterBodyV1 => {
  const m = baseMatter(lang);
  m.parties = [...m.parties, { ...party('hw', 2, HIDDEN_NAME, 'other_person'), hidden: true }];
  withDrafts(m);
  return m;
};

const CASES: Case[] = [
  { name: 'section request (v1 petition, draft)', docTypeId: 'petition', docRequest: false, sectionId: 'facts',
    revise: false, build: (lang) => {
      const m = matterFor(lang, () => undefined);
      return { m, request: buildSectionRequest({ m, matterId: MATTER_ID, sectionId: 'facts', instruction: null,
        requestId: 'r-1', passageText, today: '2026-12-30' }) };
    } },
  { name: 'section request (v1 petition, revise)', docTypeId: 'petition', docRequest: false, sectionId: 'facts',
    revise: true, build: (lang) => {
      const m = matterFor(lang, (one) => {
        one.sections = { ...one.sections, facts: draftOf('facts', `The cheque was signed at ${HIDDEN_NAME}.`) };
      });
      return { m, request: buildSectionRequest({ m, matterId: MATTER_ID, sectionId: 'facts', instruction: INSTRUCTION,
        requestId: 'r-1', passageText, today: '2026-12-30' }) };
    } },
  { name: 'document-type request (notice_ni_138, draft)', docTypeId: 'notice_ni_138', docRequest: true,
    sectionId: 'notice_subject', revise: false, build: (lang) => {
      const m = matterFor(lang, (one) => { one.docAnswers = { cheque_particulars: DOC_ANSWER }; });
      return { m, request: buildDocRequest({ matter: m, matterId: MATTER_ID, docType: 'notice_ni_138' as DocTypeId,
        sectionId: 'notice_subject' as SectionKey, instruction: null, requestId: 'r-1', passageText,
        today: '2026-12-30' }) as Built };
    } },
  { name: 'document-type request (notice_ni_138, revise)', docTypeId: 'notice_ni_138', docRequest: true,
    sectionId: 'notice_body', revise: true, build: (lang) => {
      const m = matterFor(lang, (one) => {
        one.docAnswers = { cheque_particulars: DOC_ANSWER };
        one.sections = { ...one.sections, notice_body: draftOf('notice_body', `The cheque was signed at ${HIDDEN_NAME}.`) };
      });
      return { m, request: buildDocRequest({ matter: m, matterId: MATTER_ID, docType: 'notice_ni_138' as DocTypeId,
        sectionId: 'notice_body' as SectionKey, instruction: INSTRUCTION, requestId: 'r-1', passageText,
        today: '2026-12-30' }) as Built };
    } },
];

/** The typed strings the builder carries for this matter, read from the built request. */
const typedInRequest = (request: Built, c: Case): Record<string, unknown> => {
  const matter = request.matter;
  const definition = c.docRequest ? definitionFor(c.docTypeId) : null;
  const docQuestion = definition?.questions.find((q) => q.key === 'cheque_particulars')?.label;
  return {
    fact: matter.facts.find((f) => f.id === 'f1')?.text,
    chronologyDate: matter.chronology[0]?.dateText,
    chronologyEvent: matter.chronology[0]?.event,
    annexureLabel: matter.annexures[0]?.label,
    annexureDescription: matter.annexures[0]?.description,
    interview: matter.interview[0]?.answer,
    order: matter.impugnedOrder?.text,
    relief: matter.reliefSought,
    interim: matter.stay.interimRelief,
    answer: matter.answers.find((a) => a.question === QUESTION_TEXT)?.answer,
    docAnswer: c.docRequest ? matter.answers.find((a) => a.question === docQuestion)?.answer : undefined,
    passage: request.authorities[0]?.passages[0]?.text,
    instruction: c.revise ? (request as { instruction?: string }).instruction : undefined,
    current: c.revise ? (request as { current?: { paragraphs: { text: string }[] } }).current?.paragraphs[0]?.text : undefined,
  };
};

const expectedTyped = (c: Case): Record<string, unknown> => ({
  fact: FACT,
  chronologyDate: CHRON_DATE,
  chronologyEvent: CHRON_EVENT,
  annexureLabel: ANNEXURE_LABEL,
  annexureDescription: ANNEXURE_DESC,
  interview: INTERVIEW_ANSWER,
  order: ORDER_TEXT,
  relief: RELIEF,
  interim: INTERIM,
  answer: QUESTION_ANSWER,
  docAnswer: c.docRequest ? DOC_ANSWER : undefined,
  passage: PASSAGE,
  instruction: c.revise ? INSTRUCTION : undefined,
  current: c.revise ? `The cheque was signed at ${HIDDEN_NAME}.` : undefined,
});

const tokenOf = (map: MaskMap, original: string): string => {
  const entry = map.entries.find((e) => e.original === original);
  if (entry === undefined) throw new Error(`no entry for ${original}`);
  return entry.token;
};

describe('every request builder carries the typed facts, answers and quoted passages as typed', () => {
  for (const c of CASES) {
    for (const lang of ['en', 'hi'] as const) {
      for (const hiding of [false, true]) {
        it(`${c.name} | ${lang} | hiding ${hiding ? 'on' : 'off'}`, () => {
          const { m, request } = c.build(lang);
          // The builder's own output, before any masking, keeps every typed string as typed.
          expect(typedInRequest(request, c)).toEqual(expectedTyped(c));
          // Hindi asks for Hindi; English carries no language field.
          if (lang === 'hi') expect((request as { language?: string }).language).toBe('hi');
          else expect((request as { language?: string }).language).toBeUndefined();

          const definition = c.docRequest ? definitionFor(c.docTypeId) : null;
          const full = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
          // Hiding off is the advocate leaving both names open for this paper; hiding on is the map with nothing left open.
          const map = hiding ? full : withLeaveSkip(full, [HIDDEN_NAME, PARTY_NAME]);
          const sent = buildOutgoing('model', request as unknown as ModelRequest, map);
          expect(sent.ok).toBe(true);
          if (!sent.ok) return;
          const body = JSON.parse(sent.body.json) as Built;

          if (!hiding) {
            // With name hiding off the body carries every typed string byte for byte as typed.
            expect(typedInRequest(body, c)).toEqual(expectedTyped(c));
            expect(sent.body.json).toContain(FACT);
            expect(sent.body.json).toContain(PASSAGE);
            if (c.revise) expect(sent.body.json).toContain(INSTRUCTION);
          } else {
            // With name hiding on only the hidden names change: each becomes its token, nothing else moves.
            const hiddenToken = tokenOf(map, HIDDEN_NAME);
            const swapped = Object.fromEntries(Object.entries(expectedTyped(c)).map(([key, value]) =>
              [key, typeof value === 'string' ? value.split(HIDDEN_NAME).join(hiddenToken) : value]));
            expect(typedInRequest(body, c)).toEqual(swapped);
            expect(sent.body.json).not.toContain(HIDDEN_NAME);
            // Putting the tokens back gives the builder's request exactly: no word was lost or rewritten.
            expect(unmaskDeep(body, map)).toEqual(request);
          }
        });
      }
    }
  }
});

describe('the summary request (reading a document) carries the typed focus and page text as typed', () => {
  const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId,
    output, truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 },
    followUps: { used: 0, limit: 15, remaining: 15 } });

  const run = async (lang: 'en' | 'hi', hiding: boolean) => {
    const doc: ReadDocument = { name: 'paper.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_TEXT }] };
    const parties: M.Party[] = [party('pa', 1, PARTY_NAME, 'petitioner'),
      { ...party('hw', 2, HIDDEN_NAME, 'other_person'), hidden: true as const }];
    const full = buildMaskMapFromParties(parties);
    // With hiding off the register holds no name for this document, so nothing is replaced.
    const map = hiding ? full : { entries: [] };
    const sent: ReadingRequest[] = [];
    const transport: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => {
      sent.push(b);
      return { ok: true as const, body: reply(b, { points: [] }) };
    }) };
    let n = 0;
    const out = await runReading({ docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: [],
      newRequestId: () => `r${++n}`, task: 'summary', focus: FOCUS, ...(lang === 'hi' ? { language: 'hi' as const } : {}) },
      { transport, approve: async () => true });
    expect(out).toMatchObject({ ok: true });
    expect(sent).toHaveLength(1);
    return { request: sent[0] as ReadingRequest, map };
  };

  for (const lang of ['en', 'hi'] as const) {
    for (const hiding of [false, true]) {
      it(`summary | ${lang} | hiding ${hiding ? 'on' : 'off'}`, async () => {
        const { request, map } = await run(lang, hiding);
        if (lang === 'hi') expect(request.language).toBe('hi');
        else expect(request.language).toBeUndefined();
        const page = request.pages[0]?.text ?? '';
        const focus = request.focus ?? '';
        if (!hiding) {
          // Both names left open: the page text and the typed focus arrive byte for byte as typed.
          expect(page).toBe(PAGE_TEXT);
          expect(focus).toBe(FOCUS);
          return;
        }
        const hiddenToken = tokenOf(map, HIDDEN_NAME);
        expect(page).toBe(PAGE_TEXT.split(HIDDEN_NAME).join(hiddenToken).split(PARTY_NAME).join(tokenOf(map, PARTY_NAME)));
        expect(focus).toBe(FOCUS.split(HIDDEN_NAME).join(hiddenToken).split(PARTY_NAME).join(tokenOf(map, PARTY_NAME)));
        expect(JSON.stringify(request)).not.toContain(HIDDEN_NAME);
        expect(unmaskDeep({ page, focus }, map)).toEqual({ page: PAGE_TEXT, focus: FOCUS });
      });
    }
  }
});
