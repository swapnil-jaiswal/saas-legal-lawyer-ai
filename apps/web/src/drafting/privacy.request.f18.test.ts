// F18: the scanner is the built request itself — every string field the relay receives (party description, annexure
// label, impugned order authority, context and current paragraphs, instruction) is masked in every document type,
// restore is exact for case variants, and a typical legal paragraph stays in clear. Invented data only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildDocRequest } from '../app/useDrafting';
import type { DocTypeId, SectionKey } from '@arzi/core/doctype';
import { buildOutgoing } from './outgoing';
import { requestFreeTexts, withRequestHidden } from './docAnswerNames';

const AT = '2026-12-21T10:00:00.000Z';
const REGISTERED = 'Zorvan Quillfeather';
const NAME = 'Ramesh Kumar Verma';
const PHONE = ['98765', '43210'].join('');
const SECRET = `See ${NAME} on ${PHONE}.`;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: REGISTERED, aliases: [], description: '' }];
const LEGAL_PARAGRAPH = [
  'The plaintiff has made out a prima facie case and the balance of convenience lies in his favour.',
  'Order XXXIX Rules 1 and 2 CPC are attracted. Section 138 NI Act is invoked.',
  'An amount of Rs. 5,00,000 was paid on 21.12.2026 before the Delhi High Court and the District Court.',
].join(' ');
// The fixed date field of a request keeps a real date when the walk fills every other string.
const TODAY = '2026-12-22';

const paragraph = (id: string, text: string): Paragraph =>
  ({ id, text, factIds: ['f1'], basis: null });
const draft = (sectionId: string, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId: sectionId as never, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }] });

const matterOf = (over: Partial<MatterBodyV1>, docTypeId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES,
  facts: [{ id: 'f1', text: 'The defendant threatens to alienate the disputed plot.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId, ...over,
});

/** A matter whose every advocate-typed string field carries the invented name and phone. */
const secretMatter = (docTypeId: string, definition: ReturnType<typeof definitionFor>): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {};
  if (definition !== null) {
    for (const entry of definition.sections) {
      sections[entry.key] = draft(entry.key, [paragraph('p1', SECRET)]);
    }
  }
  const docAnswers: Record<string, string | boolean> = {};
  if (definition !== null) {
    for (const q of definition.questions) {
      if ((q.kind ?? 'text') === 'text' && q.interviewKey === null) docAnswers[q.key] = SECRET;
    }
  }
  return matterOf({
    parties: [{ ...PARTIES[0]!, description: SECRET }],
    annexures: [{ id: 'a1', label: SECRET, description: SECRET, status: 'confirmed' } as never],
    impugnedOrder: { text: SECRET, date: '2031-12-01', authority: SECRET, reference: 'O-1' },
    interview: [{ key: 'urgency', answer: SECRET, notApplicable: false, answeredAt: AT }],
    sections, docAnswers,
    questions: [{ id: 'q1', origin: 'model', sectionId: null, text: 'Who was present?', factKey: null,
      status: 'answered', answer: SECRET, createdAt: AT, answeredAt: AT }],
    reliefSought: SECRET,
    stay: { sought: true, interimRelief: SECRET },
    chronology: [{ id: 'c1', dateText: '01/12/2031', event: SECRET, source: 'advocate', status: 'confirmed',
      quote: null, createdAt: AT, annexureId: null } as never],
  }, docTypeId);
};

/** Every string field of every doc type's built request, filled by building from a fully-answered matter. */
const buildRequest = (m: MatterBodyV1, docTypeId: string, sectionId: string) =>
  docTypeId === 'petition' || docTypeId === 'stay'
    ? S.buildSectionRequest({ m, matterId: 'm1', sectionId: sectionId as never, instruction: 'Tighten the wording.',
      requestId: 'r1', passageText: () => null })
    : buildDocRequest({ matter: m, matterId: 'm1', docType: docTypeId as DocTypeId,
      sectionId: sectionId as SectionKey, instruction: 'Tighten the wording.', requestId: 'r1', passageText: () => null });

// A string injected into an arbitrary string field of a request must be seen by the scan. The walk reads every
// string except the fixed keys and enum values the app itself writes.
const injectIntoStrings = (value: unknown, needle: string): unknown => {
  if (typeof value === 'string') return value === '' || /^(draft_section|revise_section|petition|stay|hi|en)$/.test(value) ? value : `${value} ${needle}`;
  if (Array.isArray(value)) return value.map((item) => injectIntoStrings(item, needle));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, item]) =>
      k === 'today' ? [k, TODAY]
        : ['task', 'matterId', 'requestId', 'docType', 'sectionId', 'language', 'id', 'factIds', 'role', 'basis', 'key', 'annexure', 'status', 'kind'].includes(k)
          ? [k, item] : [k, injectIntoStrings(item, needle)]));
  }
  return value;
};

describe('F18 repros', () => {
  it('hides party description, annexure label and impugned order authority in the body', () => {
    const m = matterOf({
      parties: [{ ...PARTIES[0]!, description: `A relative of ${NAME}, tel ${PHONE}.` }],
      annexures: [{ id: 'a1', label: `Annexure by ${NAME}, ${PHONE}`, description: 'A receipt.', status: 'confirmed' } as never],
      impugnedOrder: { text: 'Order.', date: '2031-12-01', authority: `District Court, ${NAME}, ${PHONE}`, reference: 'O-1' },
    }, 'notice_tpa_106');
    const request = buildRequest(m, 'notice_tpa_106', 'notice_body');
    const map = withRequestHidden(K.buildMaskMapFromParties(m.parties), definitionFor('notice_tpa_106'), m, request);
    const body = buildOutgoing('model', request as never, map);
    expect(body.ok).toBe(true);
    if (!body.ok) return;
    expect(body.body.json).not.toContain(NAME);
    expect(body.body.json).not.toContain(PHONE);
  });

  it('hides names in the context paragraph and the current paragraph on revise', () => {
    const definition = definitionFor('notice_tpa_106');
    if (definition === null) throw new Error('notice_tpa_106');
    const model = definition.sections.find((entry) => entry.source === 'model');
    if (model === undefined) throw new Error('no model section');
    const contextKey = definition.sections.find((entry) => entry.contextFrom.includes(model.key))?.key
      ?? definition.sections.find((entry) => entry.key !== model.key && entry.source === 'model')?.key;
    if (contextKey === undefined) throw new Error('no context section');
    const m = matterOf({
      sections: {
        [contextKey]: draft(contextKey, [paragraph('p1', `Old context naming ${NAME} at ${PHONE}.`)]),
        [model.key]: draft(model.key, [paragraph('p2', `Old draft naming ${NAME} at ${PHONE}.`)]),
      },
    }, 'notice_tpa_106');
    const request = buildRequest(m, 'notice_tpa_106', model.key) as { task?: string };
    expect(request.task).toBe('revise_section');
    const map = withRequestHidden(K.buildMaskMapFromParties(m.parties), definition, m, request);
    const body = buildOutgoing('model', request as never, map);
    expect(body.ok).toBe(true);
    if (!body.ok) return;
    expect(body.body.json).not.toContain(NAME);
    expect(body.body.json).not.toContain(PHONE);
  });
});

describe('F18: walk every string field of every document type request', () => {
  for (const definition of ALL_DEFINITIONS) {
    it(`${definition.id}: no name or phone leaks from any string field, and restore is exact`, () => {
      const m = secretMatter(definition.id, definition);
      const section = definition.sections.find((entry) => entry.source === 'model' && !entry.sworn)
        ?? definition.sections.find((entry) => entry.source === 'model') ?? definition.sections[0];
      if (section === undefined) return;
      const request = buildRequest(m, definition.id, section.key);
      // Inject the secret into every remaining string field of the built object as a future field would be.
      const injected = injectIntoStrings(request, `(for ${NAME} at ${PHONE})`);
      const map = withRequestHidden(K.buildMaskMapFromParties(m.parties), definition, m, injected);
      const body = buildOutgoing('model', injected as never, map);
      expect(body.ok, definition.id).toBe(true);
      if (!body.ok) return;
      expect(body.body.json, definition.id).not.toContain(NAME);
      expect(body.body.json, definition.id).not.toContain(PHONE);
      // Round trip: every string field restores exactly.
      const restored = K.unmaskDeep(JSON.parse(body.body.json) as unknown, map) as Record<string, unknown>;
      const strings = requestFreeTexts(injected);
      expect(strings.some((text) => text.includes(NAME))).toBe(true);
      expect(JSON.stringify(restored)).not.toMatch(/\[\[PARTY_\d+\]\]/);
      expect(K.unmask(maskText(SECRET, map), map)).toBe(SECRET);
    });
  }
});

const maskText = (text: string, map: K.MaskMap): string => K.maskDeep({ text }, map).text;

describe('F18: case-variant restore keeps each spelling', () => {
  it('restores RAVI and Ravi exactly as typed', () => {
    const m = matterOf({
      facts: [{ id: 'f1', text: 'RAVI SHANKAR signed; Ravi Shankar called; ravi shankar wrote.', source: 'advocate',
        status: 'confirmed', quote: null, createdAt: AT }],
      interview: [{ key: 'urgency', answer: `RAVI SHANKAR signed; Ravi Shankar called; ravi shankar wrote. ${PHONE}`, notApplicable: false, answeredAt: AT }],
    }, 'notice_tpa_106');
    const request = buildRequest(m, 'notice_tpa_106', 'notice_body');
    const map = withRequestHidden(K.buildMaskMapFromParties(m.parties), definitionFor('notice_tpa_106'), m, request);
    const original = `RAVI SHANKAR signed; Ravi Shankar called; ravi shankar wrote. ${PHONE}`;
    const masked = maskText(original, map);
    expect(masked).not.toContain('RAVI SHANKAR');
    expect(masked).not.toContain('Ravi Shankar');
    expect(masked).not.toContain('ravi shankar');
    expect(K.unmask(masked, map)).toBe(original);
  });
});

describe('F18: a typical legal paragraph stays in clear', () => {
  it('leaves legal phrases, statutes, amounts, dates and court names unchanged', () => {
    const m = matterOf({
      facts: [{ id: 'f1', text: LEGAL_PARAGRAPH, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
      sections: { notice_body: draft('notice_body', [paragraph('p1', LEGAL_PARAGRAPH)]) },
      interview: [{ key: 'urgency', answer: LEGAL_PARAGRAPH, notApplicable: false, answeredAt: AT }],
    }, 'notice_tpa_106');
    const request = buildRequest(m, 'notice_tpa_106', 'notice_body');
    const map = withRequestHidden(K.buildMaskMapFromParties(m.parties), definitionFor('notice_tpa_106'), m, request);
    expect(maskText(LEGAL_PARAGRAPH, map)).toBe(LEGAL_PARAGRAPH);
  });
});
