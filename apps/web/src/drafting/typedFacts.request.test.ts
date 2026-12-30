// One test for every request builder: the advocate's typed facts, answers and quoted passages arrive in the request
// exactly as typed, in English and in Hindi, with name hiding off and with name hiding on (where the hidden names,
// and nothing else, become their tokens). Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import { buildSectionRequest, toPromptMatter } from '@arzi/core/sections';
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
import fixturesJson from '../app/oldDrafts.fixtures.json';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';

// Every capitalised name below is invented; the hidden word is a place the advocate chose to hide.
type Typed = {
  PARTY_NAME: string; HIDDEN_NAME: string; FACT: string; CHRON_DATE: string; CHRON_EVENT: string;
  ANNEXURE_LABEL: string; ANNEXURE_DESC: string; INTERVIEW_ANSWER: string; ORDER_TEXT: string; RELIEF: string;
  INTERIM: string; QUESTION_TEXT: string; QUESTION_ANSWER: string; DOC_ANSWER: string; INSTRUCTION: string;
  PASSAGE: string; PAGE_TEXT: string; FOCUS: string; DRAFT: string;
};

const EN: Typed = {
  PARTY_NAME: 'Zorvan Quillfeather',
  HIDDEN_NAME: 'Zentapur School',
  FACT: 'The petitioner paid Rs 47,500 in cash on 4 April 2031 at Zentapur School.',
  CHRON_DATE: '4 April 2031',
  CHRON_EVENT: 'Payment of Rs 47,500 was made at Zentapur School before the mediator.',
  ANNEXURE_LABEL: 'Annexure 1',
  ANNEXURE_DESC: 'Receipt for Rs 47,500 dated 4 April 2031, signed in blue ink.',
  INTERVIEW_ANSWER: 'The notice was served on 12 May 2031 at the market gate.',
  ORDER_TEXT: 'The demand of Rs 92,300 was upheld by the rent tribunal.',
  RELIEF: 'Quash the demand of Rs 92,300 with costs of Rs 11,000.',
  INTERIM: 'Stay the demand of Rs 92,300 until the petition is decided.',
  QUESTION_TEXT: 'What was paid in cash?',
  QUESTION_ANSWER: 'The receipt was issued in two parts, Rs 20,000 and Rs 27,500.',
  DOC_ANSWER: 'Whether the demand of Rs 92,300 was served before the hearing on 4 April 2031.',
  INSTRUCTION: 'Set out the payment of Rs 47,500 at Zentapur School in two sentences.',
  PASSAGE: 'The rent tribunal held that the demand of Rs 92,300 was paid at Zentapur School in cash.',
  PAGE_TEXT: 'Zorvan Quillfeather filed the suit about the land at Zentapur School in the year 2021.',
  FOCUS: 'Rent paid at Zentapur School for the plot held by Zorvan Quillfeather',
  DRAFT: 'The cheque was signed at Zentapur School.',
};

const HI: Typed = {
  PARTY_NAME: 'झोरवन क्विलफेदर',
  HIDDEN_NAME: 'ज़ेंटापुर स्कूल',
  FACT: 'याची ने ४ अप्रैल २०३१ को ज़ेंटापुर स्कूल में रु. ४७,५०० नकद दिए।',
  CHRON_DATE: '४ अप्रैल २०३१',
  CHRON_EVENT: 'मध्यस्थ के सामने ज़ेंटापुर स्कूल में रु. ४७,५०० का भुगतान किया गया।',
  ANNEXURE_LABEL: 'अनुलग्नक १',
  ANNEXURE_DESC: '४ अप्रैल २०३१ की रु. ४७,५०० की रसीद पर हस्ताक्षर हैं।',
  INTERVIEW_ANSWER: '१२ मई २०३१ को बाजार के फाटक पर नोटिस तामील किया गया।',
  ORDER_TEXT: 'रु. ९२,३०० की माँग किराया अधिकरण ने बरकरार रखी।',
  RELIEF: 'रु. ९२,३०० की माँग और रु. ११,००० के खर्च को रद्द किया जाए।',
  INTERIM: 'याचिका के निर्णय तक रु. ९२,३०० की माँग पर रोक रहे।',
  QUESTION_TEXT: 'नकद में कितना भुगतान किया गया था?',
  QUESTION_ANSWER: 'रसीद दो भागों में जारी की गई, रु. २०,००० और रु. २७,५००।',
  DOC_ANSWER: 'क्या रु. ९२,३०० की माँग ४ अप्रैल २०३१ को सुनवाई से पहले तामील की गई थी?',
  INSTRUCTION: 'ज़ेंटापुर स्कूल में रु. ४७,५०० के भुगतान को दो वाक्यों में लिखें।',
  PASSAGE: 'किराया अधिकरण ने कहा कि रु. ९२,३०० की माँग ज़ेंटापुर स्कूल में नकद चुकाई गई।',
  PAGE_TEXT: 'झोरवन क्विलफेदर ने २०२१ में ज़ेंटापुर स्कूल की भूमि के बारे में वाद दायर किया।',
  FOCUS: 'झोरवन क्विलफेदर की भूमि का ज़ेंटापुर स्कूल पर दिया गया किराया',
  DRAFT: 'चेक पर ज़ेंटापुर स्कूल में हस्ताक्षर किए गए।',
};
const typedFor = (lang: 'en' | 'hi'): Typed => (lang === 'hi' ? HI : EN);

const party = (id: string, order: number, name: string, role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases: [], description: '' });

const baseMatter = (lang: 'en' | 'hi'): M.MatterBodyV1 => {
  const t = typedFor(lang);
  const m = emptyMatter();
  m.draftLanguage = lang;
  m.parties = [party('pa', 1, t.PARTY_NAME, 'petitioner')];
  m.facts = [{ id: 'f1', text: t.FACT, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }];
  m.chronology = [{ id: 'c1', date: null, dateText: t.CHRON_DATE, event: t.CHRON_EVENT, factIds: [], annexureId: null,
    quote: null, status: 'confirmed' }];
  m.annexures = [{ id: 'a1', label: t.ANNEXURE_LABEL, description: t.ANNEXURE_DESC, date: null, attached: true, scanned: false }];
  m.interview = [{ key: 'delay', answer: t.INTERVIEW_ANSWER, notApplicable: false, answeredAt: AT }];
  m.impugnedOrder = { text: t.ORDER_TEXT, date: null, authority: 'the rent tribunal', reference: '' };
  m.reliefSought = t.RELIEF;
  m.stay = { sought: true, interimRelief: t.INTERIM };
  m.questions = [{ id: 'q1', origin: 'model', sectionId: 'facts', text: t.QUESTION_TEXT, factKey: null,
    status: 'answered', answer: t.QUESTION_ANSWER, createdAt: AT, answeredAt: AT }];
  m.authorities = [{ authority: { id: 'au1', title: 'Reported decision', citation: '2031 INVENT 17' },
    passages: [{ id: 'p1', quote: null }] } as never];
  return m;
};

const passageTextFor = (lang: 'en' | 'hi') =>
  (authorityId: string, passageId: string): string | null =>
    (authorityId === 'au1' && passageId === 'p1' ? typedFor(lang).PASSAGE : null);

const draftOf = (sectionId: string, text: string): M.SectionDraft => ({ sectionId: sectionId as never, status: 'drafted',
  currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null,
    promptVersion: null, paragraphs: [{ id: 'p1', text, factIds: ['f1'], basis: null }] }] });

type Built = ReturnType<typeof buildSectionRequest>;
type Case = { name: string; docTypeId: string; docRequest: boolean; sectionId: string; revise: boolean;
  docQuestionKey?: string; build: (lang: 'en' | 'hi') => { m: M.MatterBodyV1; request: Built } };

const matterFor = (lang: 'en' | 'hi', withDrafts: (m: M.MatterBodyV1) => void): M.MatterBodyV1 => {
  const t = typedFor(lang);
  const m = baseMatter(lang);
  m.parties = [...m.parties, { ...party('hw', 2, t.HIDDEN_NAME, 'other_person'), hidden: true }];
  withDrafts(m);
  return m;
};

// Every model section of the version 1 petition and stay definitions: drafting a section, one section request each.
const MODEL_SECTIONS = ['synopsis', 'facts', 'grounds', 'prayer', 'affidavit', 'verification',
  'stay_application', 'stay_affidavit'];

const sectionCase = (sectionId: string, revise: boolean): Case => ({
  name: `section request (${sectionId}, ${revise ? 'revise' : 'draft'})`, docTypeId: 'petition',
  docRequest: false, sectionId, revise,
  build: (lang) => {
    const t = typedFor(lang);
    const passageText = passageTextFor(lang);
    const m = matterFor(lang, (one) => {
      if (revise) one.sections = { ...one.sections, [sectionId]: draftOf(sectionId, t.DRAFT) };
    });
    return { m, request: buildSectionRequest({ m, matterId: MATTER_ID, sectionId: sectionId as never,
      instruction: revise ? t.INSTRUCTION : null, requestId: 'r-1', passageText, today: '2026-12-30' }) };
  },
});

const CASES: Case[] = [
  ...MODEL_SECTIONS.flatMap((sectionId) => [sectionCase(sectionId, false), sectionCase(sectionId, true)]),
  { name: 'document-type request (notice_ni_138, notice_subject, draft)', docTypeId: 'notice_ni_138', docRequest: true,
    sectionId: 'notice_subject', revise: false, docQuestionKey: 'cheque_particulars', build: (lang) => {
      const t = typedFor(lang);
      const m = matterFor(lang, (one) => { one.docAnswers = { cheque_particulars: t.DOC_ANSWER }; });
      return { m, request: buildDocRequest({ matter: m, matterId: MATTER_ID, docType: 'notice_ni_138' as DocTypeId,
        sectionId: 'notice_subject' as SectionKey, instruction: null, requestId: 'r-1', passageText: passageTextFor(lang),
        today: '2026-12-30' }) as Built };
    } },
  { name: 'document-type request (notice_ni_138, notice_body, revise)', docTypeId: 'notice_ni_138', docRequest: true,
    sectionId: 'notice_body', revise: true, docQuestionKey: 'cheque_particulars', build: (lang) => {
      const t = typedFor(lang);
      const m = matterFor(lang, (one) => {
        one.docAnswers = { cheque_particulars: t.DOC_ANSWER };
        one.sections = { ...one.sections, notice_body: draftOf('notice_body', t.DRAFT) };
      });
      return { m, request: buildDocRequest({ matter: m, matterId: MATTER_ID, docType: 'notice_ni_138' as DocTypeId,
        sectionId: 'notice_body' as SectionKey, instruction: t.INSTRUCTION, requestId: 'r-1',
        passageText: passageTextFor(lang), today: '2026-12-30' }) as Built };
    } },
  { name: 'document-type request (injunction_application, brief_facts, draft)', docTypeId: 'injunction_application',
    docRequest: true, sectionId: 'brief_facts', revise: false, docQuestionKey: 'subject_matter', build: (lang) => {
      const t = typedFor(lang);
      const m = matterFor(lang, (one) => { one.docAnswers = { subject_matter: t.DOC_ANSWER }; });
      return { m, request: buildDocRequest({ matter: m, matterId: MATTER_ID, docType: 'injunction_application' as DocTypeId,
        sectionId: 'brief_facts' as SectionKey, instruction: null, requestId: 'r-1', passageText: passageTextFor(lang),
        today: '2026-12-30' }) as Built };
    } },
  { name: 'document-type request (injunction_application, brief_facts, revise)', docTypeId: 'injunction_application',
    docRequest: true, sectionId: 'brief_facts', revise: true, docQuestionKey: 'subject_matter', build: (lang) => {
      const t = typedFor(lang);
      const m = matterFor(lang, (one) => {
        one.docAnswers = { subject_matter: t.DOC_ANSWER };
        one.sections = { ...one.sections, brief_facts: draftOf('brief_facts', t.DRAFT) };
      });
      return { m, request: buildDocRequest({ matter: m, matterId: MATTER_ID, docType: 'injunction_application' as DocTypeId,
        sectionId: 'brief_facts' as SectionKey, instruction: t.INSTRUCTION, requestId: 'r-1',
        passageText: passageTextFor(lang), today: '2026-12-30' }) as Built };
    } },
];

/** The typed strings the builder carries for this matter, read from the built request. */
const typedInRequest = (request: Built, c: Case, lang: 'en' | 'hi'): Record<string, unknown> => {
  const t = typedFor(lang);
  const matter = request.matter;
  const definition = c.docRequest ? definitionFor(c.docTypeId) : null;
  const docQuestion = definition?.questions.find((q) => q.key === c.docQuestionKey)?.label;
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
    answer: matter.answers.find((a) => a.question === t.QUESTION_TEXT)?.answer,
    docAnswer: c.docRequest ? matter.answers.find((a) => a.question === docQuestion)?.answer : undefined,
    passage: request.authorities[0]?.passages[0]?.text,
    instruction: c.revise ? (request as { instruction?: string }).instruction : undefined,
    current: c.revise ? (request as { current?: { paragraphs: { text: string }[] } }).current?.paragraphs[0]?.text : undefined,
  };
};

const expectedTyped = (c: Case, lang: 'en' | 'hi'): Record<string, unknown> => {
  const t = typedFor(lang);
  return {
    fact: t.FACT,
    chronologyDate: t.CHRON_DATE,
    chronologyEvent: t.CHRON_EVENT,
    annexureLabel: t.ANNEXURE_LABEL,
    annexureDescription: t.ANNEXURE_DESC,
    interview: t.INTERVIEW_ANSWER,
    order: t.ORDER_TEXT,
    relief: t.RELIEF,
    interim: t.INTERIM,
    answer: t.QUESTION_ANSWER,
    docAnswer: c.docRequest ? t.DOC_ANSWER : undefined,
    passage: t.PASSAGE,
    instruction: c.revise ? t.INSTRUCTION : undefined,
    current: c.revise ? t.DRAFT : undefined,
  };
};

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
          const t = typedFor(lang);
          const { m, request } = c.build(lang);
          // The builder's own output, before any masking, keeps every typed string as typed.
          expect(typedInRequest(request, c, lang)).toEqual(expectedTyped(c, lang));
          // Hindi asks for Hindi; English carries no language field.
          if (lang === 'hi') expect((request as { language?: string }).language).toBe('hi');
          else expect((request as { language?: string }).language).toBeUndefined();

          const definition = c.docRequest ? definitionFor(c.docTypeId) : null;
          const full = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
          // Hiding off is the advocate leaving both names open for this paper; hiding on is the map with nothing left open.
          const map = hiding ? full : withLeaveSkip(full, [t.HIDDEN_NAME, t.PARTY_NAME]);
          const sent = buildOutgoing('model', request as unknown as ModelRequest, map);
          expect(sent.ok).toBe(true);
          if (!sent.ok) return;
          const body = JSON.parse(sent.body.json) as Built;

          if (!hiding) {
            // With name hiding off the body carries every typed string byte for byte as typed.
            expect(typedInRequest(body, c, lang)).toEqual(expectedTyped(c, lang));
            expect(sent.body.json).toContain(t.FACT);
            expect(sent.body.json).toContain(t.PASSAGE);
            if (c.revise) expect(sent.body.json).toContain(t.INSTRUCTION);
          } else {
            // With name hiding on only the hidden names change: each becomes its token, nothing else moves.
            const hiddenToken = tokenOf(map, t.HIDDEN_NAME);
            const partyToken = tokenOf(map, t.PARTY_NAME);
            const swapped = Object.fromEntries(Object.entries(expectedTyped(c, lang)).map(([key, value]) =>
              [key, typeof value === 'string'
                ? value.split(t.HIDDEN_NAME).join(hiddenToken).split(t.PARTY_NAME).join(partyToken) : value]));
            expect(typedInRequest(body, c, lang)).toEqual(swapped);
            expect(sent.body.json).not.toContain(t.HIDDEN_NAME);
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

  const run = async (lang: 'en' | 'hi', hiding: boolean, task: 'summary' | 'followup' = 'summary') => {
    const t = typedFor(lang);
    const pageText = t.PAGE_TEXT;
    const text = `${t.FOCUS}  `;
    const doc: ReadDocument = { name: 'paper.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: pageText }] };
    const parties: M.Party[] = [party('pa', 1, t.PARTY_NAME, 'petitioner'),
      { ...party('hw', 2, t.HIDDEN_NAME, 'other_person'), hidden: true as const }];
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
      newRequestId: () => `r${++n}`, task, ...(task === 'summary' ? { focus: text } : { question: text }),
      ...(lang === 'hi' ? { language: 'hi' as const } : {}) },
      { transport, approve: async () => true });
    expect(out).toMatchObject({ ok: true });
    expect(sent).toHaveLength(1);
    return { request: sent[0] as ReadingRequest, map, pageText, text, t };
  };

  for (const lang of ['en', 'hi'] as const) {
    for (const hiding of [false, true]) {
      it(`summary | ${lang} | hiding ${hiding ? 'on' : 'off'}`, async () => {
        const { request, map, pageText, text, t } = await run(lang, hiding);
        if (lang === 'hi') expect(request.language).toBe('hi');
        else expect(request.language).toBeUndefined();
        const page = request.pages[0]?.text ?? '';
        const focus = request.focus ?? '';
        if (!hiding) {
          // Both names left open: the page text and the typed focus arrive byte for byte as typed.
          expect(page).toBe(pageText);
          // The typed focus is padded in this fixture and keeps its spaces.
          expect(focus).toBe(text);
          return;
        }
        const hiddenToken = tokenOf(map, t.HIDDEN_NAME);
        const partyToken = tokenOf(map, t.PARTY_NAME);
        expect(page).toBe(pageText.split(t.HIDDEN_NAME).join(hiddenToken).split(t.PARTY_NAME).join(partyToken));
        expect(focus).toBe(text.split(t.HIDDEN_NAME).join(hiddenToken).split(t.PARTY_NAME).join(partyToken));
        expect(JSON.stringify(request)).not.toContain(t.HIDDEN_NAME);
        expect(unmaskDeep({ page, focus }, map)).toEqual({ page: pageText, focus: text });
      });

      it(`follow-up question | ${lang} | hiding ${hiding ? 'on' : 'off'}`, async () => {
        const { request, map, text, t } = await run(lang, hiding, 'followup');
        if (lang === 'hi') expect(request.language).toBe('hi');
        else expect(request.language).toBeUndefined();
        const question = request.question ?? '';
        if (!hiding) {
          expect(question).toBe(text);
          return;
        }
        const hiddenToken = tokenOf(map, t.HIDDEN_NAME);
        const partyToken = tokenOf(map, t.PARTY_NAME);
        expect(question).toBe(text.split(t.HIDDEN_NAME).join(hiddenToken).split(t.PARTY_NAME).join(partyToken));
        expect(JSON.stringify(request)).not.toContain(t.HIDDEN_NAME);
        expect(unmaskDeep({ question }, map)).toEqual({ question: text });
      });
    }
  }
});

describe('odd typed strings reach the request builders byte for byte', () => {
  const ODD = '  Line one\nLine two\ttab  ';
  const ODD_HI = '  चेक संख्या १२३४\tपंक्ति २\nपंक्ति ३  ';

  it('a padded, tabbed and newline fact, answer and passage reach a section request and a document request unchanged', () => {
    const m = baseMatter('en');
    m.facts[0]!.text = ODD;
    m.chronology[0]!.event = ODD;
    m.annexures[0]!.description = ODD;
    m.interview[0]!.answer = ODD;
    m.impugnedOrder!.text = ODD;
    m.reliefSought = ODD;
    m.stay.interimRelief = ODD;
    m.questions[0]!.answer = ODD;
    m.sections = { ...m.sections, facts: draftOf('facts', ODD) };
    m.parties = [...m.parties, { ...party('hw', 2, EN.HIDDEN_NAME, 'other_person'), hidden: true }];
    const sectionRequest = buildSectionRequest({ m, matterId: MATTER_ID, sectionId: 'facts',
      instruction: ODD, requestId: 'r-1', passageText: passageTextFor('en'), today: '2026-12-30' });
    expect(sectionRequest.matter.facts[0]?.text).toBe(ODD);
    expect(sectionRequest.matter.chronology[0]?.event).toBe(ODD);
    expect(sectionRequest.matter.annexures[0]?.description).toBe(ODD);
    expect(sectionRequest.matter.interview[0]?.answer).toBe(ODD);
    expect(sectionRequest.matter.impugnedOrder?.text).toBe(ODD);
    expect(sectionRequest.matter.reliefSought).toBe(ODD);
    expect(sectionRequest.matter.stay.interimRelief).toBe(ODD);
    expect(sectionRequest.matter.answers.find((a) => a.question === EN.QUESTION_TEXT)?.answer).toBe(ODD);
    expect(sectionRequest.authorities[0]?.passages[0]?.text).toBe(EN.PASSAGE);
    expect((sectionRequest as { instruction?: string }).instruction).toBe(ODD);
    expect((sectionRequest as { current?: { paragraphs: { text: string }[] } }).current?.paragraphs[0]?.text).toBe(ODD);

    for (const docAnswer of [ODD_HI, '   ']) {
      const docMatter = baseMatter('hi');
      docMatter.docAnswers = { cheque_particulars: docAnswer };
      const docRequest = buildDocRequest({ matter: docMatter, matterId: MATTER_ID, docType: 'notice_ni_138' as DocTypeId,
        sectionId: 'notice_subject' as SectionKey, instruction: null, requestId: 'r-1',
        passageText: passageTextFor('hi'), today: '2026-12-30' }) as Built;
      const label = definitionFor('notice_ni_138')?.questions.find((q) => q.key === 'cheque_particulars')?.label;
      expect(docRequest.matter.answers.find((a) => a.question === label)?.answer).toBe(docAnswer);
    }
    const emptyMatterBody = baseMatter('en');
    emptyMatterBody.docAnswers = { cheque_particulars: '' };
    const emptyDoc = buildDocRequest({ matter: emptyMatterBody, matterId: MATTER_ID, docType: 'notice_ni_138' as DocTypeId,
      sectionId: 'notice_subject' as SectionKey, instruction: null, requestId: 'r-1',
      passageText: passageTextFor('en'), today: '2026-12-30' }) as Built;
    const emptyLabel = definitionFor('notice_ni_138')?.questions.find((q) => q.key === 'cheque_particulars')?.label;
    expect(emptyDoc.matter.answers.some((a) => a.question === emptyLabel)).toBe(false);
  });

  it('a padded focus and a page text with tabs and newlines reach the summary request unchanged', async () => {
    const pageText = `  ${EN.PAGE_TEXT}\tLine two\nLine three  `;
    const focus = `  ${EN.FOCUS}  `;
    const doc: ReadDocument = { name: 'paper.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: pageText }] };
    const sent: ReadingRequest[] = [];
    const transport: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => {
      sent.push(b);
      return { ok: true as const, body: { task: b.task, requestId: b.requestId, output: { points: [] },
        truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 },
        followUps: { used: 0, limit: 15, remaining: 15 } } };
    }) };
    const out = await runReading({ docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map: { entries: [] },
      docHidden: [], newRequestId: () => 'r1', task: 'summary', focus }, { transport, approve: async () => true });
    expect(out).toMatchObject({ ok: true });
    expect(sent[0]?.pages[0]?.text).toBe(pageText);
    expect(sent[0]?.focus).toBe(focus);
  });

  it('old saved drafts keep their typed facts, chronology and answers when their facts section is built', () => {
    const fixtures = fixturesJson as unknown as { body: Record<string, unknown> }[];
    expect(fixtures.length).toBeGreaterThan(0);
    for (const fixture of fixtures) {
      const parsed = parseMatterBody(fixture.body);
      if (!parsed.ok) throw new Error('an old draft did not parse');
      const body = parsed.matter;
      const prompt = toPromptMatter(body);
      const request = buildSectionRequest({ m: body, matterId: MATTER_ID, sectionId: 'facts', instruction: null,
        requestId: 'r-1', passageText: () => null, today: '2026-12-30' });
      expect(request.matter.facts).toEqual(prompt.facts);
      expect(request.matter.chronology).toEqual(prompt.chronology);
      expect(request.matter.answers).toEqual(prompt.answers);
    }
  });
});
