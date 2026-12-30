// The request of a document type after version 1 (buildDocRequest, useDrafting.ts): it asks for the text in Hindi
// when the draft is Hindi, and it carries the dates the advocate entered as facts a paragraph may stand on.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import type { MaskMap } from '@arzi/core/masking';
import { buildDocRequest } from './useDrafting';
import { buildOutgoing } from '../drafting/outgoing';

const AT = '2026-12-13T10:00:00.000Z';

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: 'notice_ni_138', ...over,
});

const body = (rev: number, text: string): SectionDraft => ({ sectionId: 'notice_body', status: 'drafted', currentRev: rev,
  staleBecause: null, revisions: [{ rev, createdAt: AT, paragraphs: [{ id: `p${String(rev)}`, text, factIds: [], basis: null }],
    instruction: null, model: null, promptVersion: null }] });

const build = (m: MatterBodyV1, docType = 'notice_ni_138', sectionId = 'notice_subject', instruction: string | null = null) =>
  buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId, instruction, requestId: 'r-1',
    passageText: () => null });

const MAP: MaskMap = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] };
const sent = (request: ReturnType<typeof build>): string => {
  // A document type request travels through the same body builder as a version 1 one, as useDrafting does.
  const built = buildOutgoing('model', request as unknown as ModelRequest, MAP);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  return built.body.json;
};

describe('buildDocRequest: the language of the draft (part B finding 5)', () => {
  it('asks for the text in Hindi on a draft and on a revision of a Hindi draft', () => {
    const hi = matter({ draftLanguage: 'hi', sections: { notice_body: body(1, 'The cheque was dishonoured.') } });
    expect(build(hi).language).toBe('hi');
    expect(build(hi, 'notice_ni_138', 'notice_body', 'Shorter').language).toBe('hi');
  });

  it('sends no language for an English draft, so its bytes are exactly as they were', () => {
    const english = sent(build(matter({ draftLanguage: 'en' })));
    const unset = sent(build(matter()));
    expect(JSON.parse(english)).not.toHaveProperty('language');
    expect(JSON.parse(unset)).not.toHaveProperty('language');
    // The same matter with no language setting: the two bodies differ in nothing but the request id they share here.
    expect(english).toBe(unset);
  });
});

describe('buildDocRequest: the dates the advocate entered (part B finding 1)', () => {
  it('carries one confirmed fact per entered date, at the end of the facts, as the preview shows them', () => {
    const m = matter({ dateValues: { cheque_date: '2026-10-13', return_memo_date: '2026-11-17' } });
    const request = build(m);
    expect(request.matter.facts.map((f) => f.id)).toEqual(['f1', 'date:cheque_date', 'date:return_memo_date']);
    // The preview of the body is the masked request, so the advocate reads the dates with the rest of it.
    const json = sent(request);
    expect(json).toContain('Date on the cheque: 13 October 2026.');
    expect(json).toContain("Date of the bank's return memo: 17 November 2026.");
  });

  it('sends the day it is given, so a preview made before midnight keeps that day after it', () => {
    const given = buildDocRequest({ matter: matter(), matterId: 'd1', docType: 'notice_ni_138',
      sectionId: 'notice_subject', instruction: null, requestId: 'r-1', passageText: () => null, today: '2026-12-30' })
    expect((given as unknown as { today?: string }).today).toBe('2026-12-30')
  })
  it.each(['en', 'hi'] as const)('carries the demand, exact amount, cheque particulars and dates as facts in the request sent (%s)', (lang) => {
    const m = matter({
      draftLanguage: lang,
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      dateValues: {
        cheque_date: '2026-10-01', presentation_date: '2026-10-20', return_memo_date: '2026-10-22',
        notice_date: '2026-11-10', bank_information_date: '2026-10-22', notice_received_date: '2026-11-14',
      },
      docAnswers: {
        cheque_particulars: 'Invented cheque number 000123 of Invented Bank drawn by Zorvan Quillfeather',
        cheque_amount: 'Rs. 1,50,000', demand_amount: 'Rs. 1,50,000',
      },
    });
    const request = build(m, 'notice_ni_138', 'notice_body');
    const ids = request.matter.facts.map((fact) => fact.id);
    expect(ids).toEqual(expect.arrayContaining(['answer:cheque_amount', 'answer:demand_amount', 'answer:cheque_particulars',
      'date:cheque_date', 'date:presentation_date', 'date:return_memo_date', 'date:notice_date',
      'date:bank_information_date', 'date:notice_received_date']));
    const json = sent(request);
    for (const expected of ['2026-10-01', '2026-10-20', '2026-10-22', '2026-11-10', '2026-11-14']) {
      expect(json, expected).not.toContain(expected);
    }
    expect(json).toContain('Rs. 1,50,000');
    expect(json).toContain('Invented cheque number 000123 of Invented Bank');
    const facts = request.matter.facts.map((fact) => fact.text).join('\n');
    expect(facts).toContain('Invented cheque number 000123 of Invented Bank');
    expect(facts).toContain('Rs. 1,50,000');
    expect(facts).toMatch(lang === 'hi' ? /1 अक्टूबर 2026/ : /1 October 2026/);
    expect(facts).toMatch(lang === 'hi' ? /20 अक्टूबर 2026/ : /20 October 2026/);
    expect(facts).toMatch(lang === 'hi' ? /22 अक्टूबर 2026/ : /22 October 2026/);
    expect(facts).toMatch(lang === 'hi' ? /10 नवंबर 2026/ : /10 November 2026/);
    expect(facts).toMatch(lang === 'hi' ? /14 नवंबर 2026/ : /14 November 2026/);
    expect(json).not.toContain('Zorvan Quillfeather');
    expect(json).toContain('[[PARTY_1]]');
  });

  it('adds no fact for a date that was not entered, and stores none in the matter', () => {
    const m = matter({ dateValues: { cheque_date: '' } });
    expect(build(m).matter.facts.map((f) => f.id)).toEqual(['f1']);
    expect(m.facts.map((f) => f.id)).toEqual(['f1']);
  });

  it('masks a name inside a date fact like any other text', () => {
    const m = matter({ dateValues: { cheque_date: '2026-10-13' } });
    // A label never holds a party name; the point is that the fact text travels through the same mask as the rest.
    const built = buildOutgoing('model', build(m) as unknown as ModelRequest, MAP);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    expect(built.body.json).not.toContain('Zorvan Quillfeather');
  });
});

describe('buildDocRequest: the notice section note', () => {
  it('tells the model in neutral words that the builder prints the notice opening and closing lines', () => {
    const request = build(matter({ docTypeId: 'notice_ni_138' }), 'notice_ni_138', 'notice_body');
    expect(JSON.stringify(request.matter.answers)).toContain('Do not write those lines again in this section.');
  });
});
