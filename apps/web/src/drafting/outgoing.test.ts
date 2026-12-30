// Expects apps/web/src/drafting/outgoing.ts to export buildOutgoing: BuildOutgoing (contract.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MaskMap } from '@arzi/core/masking';
import * as masking from '@arzi/core/masking';
import type { DraftSectionRequest, ReviseSectionRequest, OutgoingBodies } from '@arzi/core/api';
import type { PromptMatter } from '@arzi/core/matter';
import { buildSectionRequest } from '@arzi/core/sections';
import { indiaDay } from '@arzi/core/indiaTime';
import type { BuildOutgoing } from '../contract';
import * as outgoing from './outgoing';

// The core masker is replaced by a small faithful fake (whole-word, case-insensitive, whitespace-tolerant), so these
// tests judge the builder alone; single tests break it on purpose to prove the last guard.
const fake = vi.hoisted(() => {
  type Map_ = { entries: { original: string; token: string }[] };
  const re = (s: string, flags: string) =>
    new RegExp(`(?<![\\w])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\w])`, flags);
  const longest = (m: Map_) => [...m.entries].sort((a, b) => b.original.length - a.original.length);
  const mask = (t: string, m: Map_) => longest(m).reduce((s, e) => s.replace(re(e.original, 'gi'), e.token), t);
  const deep = (v: unknown, f: (s: string) => string): unknown =>
    typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f))
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
  return {
    mask,
    maskDeep: <T,>(v: T, m: Map_): T => deep(v, (s) => mask(s, m)) as T,
    findUnmasked: (t: string, m: Map_) => m.entries.filter((e) => re(e.original, 'i').test(t)).map((e) => e.original),
  };
});
vi.mock('@arzi/core/masking', async (original) => ({
  ...await original<typeof masking>(),
  maskDeep: vi.fn(fake.maskDeep), findUnmasked: vi.fn(fake.findUnmasked), mask: vi.fn(fake.mask),
}));

const buildOutgoing: BuildOutgoing = outgoing.buildOutgoing;
const PARTS = ['zorvan', 'quillfeather', 'mirel', 'tandakar'];
const leaks = (s: string) => PARTS.filter((p) => s.toLowerCase().includes(p));
const MAP: MaskMap = { entries: [
  { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }, { original: 'Quillfeather', token: '[[PARTY_1]]' },
  { original: 'Mirel Tandakar', token: '[[PARTY_2]]' }] };
const EMPTY: MaskMap = { entries: [] };
const ids = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', requestId: 'r-1' };

const matter: PromptMatter = {
  parties: [{ name: 'Zorvan Quillfeather', role: 'petitioner', description: 'son of a farmer' },
    { name: 'Mirel Tandakar', role: 'respondent', description: 'Tehsildar' }],
  facts: [{ id: 'f1', text: 'ZORVAN QUILLFEATHER received the order.' }],
  chronology: [{ id: 'c1', dateText: '5 January 2026', event: 'Mirel  Tandakar passed the order', annexure: 'a1' }],
  annexures: [{ id: 'a1', label: 'Annexure No. 1', description: 'Notice issued by mirel tandakar' }],
  interview: [{ key: 'delay', answer: 'Quillfeather was in hospital' }],
  impugnedOrder: { dateText: '5 January 2026', authority: 'Tehsildar', text: 'Zorvan Quillfeather is evicted.' },
  reliefSought: 'Quash the order against Zorvan Quillfeather', stay: { sought: true, interimRelief: 'Stay eviction of Quillfeather' },
  answers: [{ question: 'Who served notice?', answer: 'Mirel Tandakar served it' }],
};
const draft: DraftSectionRequest = { ...ids, task: 'draft_section', sectionId: 'facts', matter, context: [], authorities: [] };
const revise: ReviseSectionRequest = { ...ids, task: 'revise_section', sectionId: 'facts', matter, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text: 'Zorvan Quillfeather is a farmer.', factIds: ['f1'], basis: null }] },
  instruction: 'Say that Mirel Tandakar gave no hearing' };

const okJson = <Op extends keyof OutgoingBodies>(op: Op, req: OutgoingBodies[Op], map: MaskMap = MAP): string => {
  const r = buildOutgoing(op, req, map);
  if (!r.ok) throw new Error(`refused: ${r.code}`);
  expect(r.body.op).toBe(op);
  return r.body.json;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(masking.maskDeep).mockImplementation(fake.maskDeep);
});

describe('buildOutgoing', () => {
  it('masks every register name in a draft body: matter, annexure descriptions, answers, interview', () => {
    const json = okJson('model', draft);
    expect(leaks(json)).toEqual([]);
    expect(json).toContain('[[PARTY_1]]');
    expect(json).toContain('[[PARTY_2]]');
  });

  it('masks the revise instruction and the current paragraphs', () => {
    const json = okJson('model', revise);
    expect(leaks(json)).toEqual([]);
    expect(JSON.parse(json).instruction).toBe('Say that [[PARTY_2]] gave no hearing');
  });

  it('masks the extract text and the support-check proposition and passage', () => {
    expect(leaks(okJson('model', { ...ids, task: 'extract', maskedText: 'Order: zorvan quillfeather must vacate.' }))).toEqual([]);
    const s = okJson('model', { ...ids, task: 'support_check', proposition: 'Mirel Tandakar gave no hearing', passage: 'Quillfeather was not heard' });
    expect(leaks(s)).toEqual([]);
  });

  // A query that holds a register name is refused on the device before any
  // substitution, so nothing is sent. This replaces the earlier test, which asserted the old behaviour
  // (mask the name and send the query).
  it('refuses an IK search or fragment query that holds a register name, before any substitution', () => {
    for (const r of [
      buildOutgoing('search', { query: 'Zorvan Quillfeather eviction', page: 0 }, MAP),
      buildOutgoing('search', { query: 'eviction of quillfeather', page: 0 }, MAP),
      buildOutgoing('fragment', { docId: '123456', query: 'mirel tandakar hearing' }, MAP),
    ]) {
      expect(r.ok).toBe(false);
      if (!r.ok) { expect(r.code).toBe('unmasked_name'); expect(leaks(r.message)).toEqual([]); }
    }
    // Nothing was substituted and no body exists: the refusal happens before maskDeep is reached.
    expect(masking.maskDeep).not.toHaveBeenCalled();
  });

  it('refuses a query holding a name written in decomposed Unicode or with a no-break space', () => {
    const accented: MaskMap = { entries: [{ original: 'Mirel Tandakár', token: '[[PARTY_2]]' }] };
    const decomposed = 'the order of Mirel Tandaka\u0301r stands';
    const r = buildOutgoing('search', { query: decomposed, page: 0 }, accented);
    expect(r.ok ? 'ok' : r.code).toBe('unmasked_name');
    const spaced = buildOutgoing('fragment', { docId: '9', query: 'notice to Mirel\u00A0Tandakár' }, accented);
    expect(spaced.ok ? 'ok' : spaced.code).toBe('unmasked_name');
  });

  it('json is exactly JSON.stringify of the masked request: no map, token or extra field added', () => {
    const json = okJson('model', draft);
    expect(json).toBe(JSON.stringify(masking.maskDeep(draft, MAP)));
    expect(Object.keys(JSON.parse(json)).sort()).toEqual(Object.keys(draft).sort());
    expect(okJson('meta', { docId: '42' })).toBe('{"docId":"42"}');
  });

  it('runs the last guard on the final serialised body and nothing changes after it', () => {
    const json = okJson('search', { query: 'eviction of a tenant', page: 1 });
    const guarded = vi.mocked(masking.findUnmasked).mock.calls.map((c) => c[0]);
    expect(guarded.at(-1)).toBe(json);
  });

  it('refuses with unmasked_name when masking missed a name, and returns no body', () => {
    vi.mocked(masking.maskDeep).mockImplementation(<T,>(v: T) => v);
    const r = buildOutgoing('model', { ...ids, task: 'extract', maskedText: 'Zorvan Quillfeather' }, MAP);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('unmasked_name');
    expect(r).not.toHaveProperty('body');
  });

  it('a name anywhere else in the body is still refused when the request carries today', () => {
    vi.mocked(masking.maskDeep).mockImplementation(<T,>(v: T) => v);
    const r = buildOutgoing('model', { ...ids, task: 'extract', maskedText: 'Zorvan Quillfeather was evicted',
      today: '2026-12-30' } as OutgoingBodies['model'], MAP);
    expect(r.ok ? 'ok' : r.code).toBe('unmasked_name');
    expect(r).not.toHaveProperty('body');
  });

  it('writes today after masking and never reads it in the guard: a value under today is neither masked nor refused', () => {
    vi.mocked(masking.maskDeep).mockImplementation(<T,>(v: T) => ({ ...v, today: 'Zorvan Quillfeather' }) as T);
    const r = buildOutgoing('model', { ...ids, task: 'extract', maskedText: 'the order',
      today: '2026-12-30' } as OutgoingBodies['model'], MAP);
    expect(r.ok).toBe(true);
    if (r.ok) expect((JSON.parse(r.body.json) as { today: string }).today).toBe('2026-12-30');
  });

  it('a one-digit register alias does not refuse a request that carries the day', () => {
    vi.mocked(masking.maskDeep).mockImplementation(<T,>(v: T) => v);
    const digitMap: MaskMap = { entries: [...MAP.entries, { original: '30', token: '[[HOUSE]]' }] };
    const r = buildOutgoing('model', { ...ids, task: 'extract', maskedText: 'the order',
      today: '2026-12-30' } as OutgoingBodies['model'], digitMap);
    expect(r.ok ? 'ok' : r.code).toBe('ok');
  });

  it('the guard is case-insensitive', () => {
    vi.mocked(masking.maskDeep).mockImplementation(<T,>(v: T) => v);
    const r = buildOutgoing('search', { query: 'MIREL TANDAKAR', page: 0 }, MAP);
    expect(r.ok ? 'ok' : r.code).toBe('unmasked_name');
  });

  it('the refusal message never quotes the name', () => {
    vi.mocked(masking.maskDeep).mockImplementation(<T,>(v: T) => v);
    const r = buildOutgoing('model', revise, MAP);
    if (r.ok) throw new Error('expected a refusal');
    expect(leaks(r.message)).toEqual([]);
  });

  it('an empty register with free text to send is unmasked_name', () => {
    const refused = (r: ReturnType<BuildOutgoing>) => (r.ok ? 'ok' : r.code);
    expect(refused(buildOutgoing('model', { ...ids, task: 'extract', maskedText: 'the order' }, EMPTY))).toBe('unmasked_name');
    expect(refused(buildOutgoing('model', revise, EMPTY))).toBe('unmasked_name');
    expect(refused(buildOutgoing('search', { query: 'land acquisition', page: 0 }, EMPTY))).toBe('unmasked_name');
    expect(refused(buildOutgoing('fragment', { docId: '9', query: 'hearing' }, EMPTY))).toBe('unmasked_name');
  });

  it('an empty register is fine for a body with no free text (meta, doc)', () => {
    expect(okJson('meta', { docId: '42' }, EMPTY)).toBe('{"docId":"42"}');
    expect(okJson('doc', { docId: '42' }, EMPTY)).toBe('{"docId":"42"}');
  });

  it('rejects unknown fields instead of forwarding them', () => {
    const bad = (op: keyof OutgoingBodies, req: unknown) =>
      buildOutgoing(op, req as OutgoingBodies[typeof op], MAP);
    for (const r of [
      bad('meta', { docId: '42', title: 'x' }),
      bad('search', { query: 'eviction', page: 0, map: MAP }),
      bad('model', { ...ids, task: 'extract', maskedText: 'x', parties: ['Zorvan Quillfeather'] }),
      bad('model', { ...draft, preview: 'x' }),
    ]) {
      expect(r.ok).toBe(false);
      if (!r.ok) { expect(r.code).toBe('bad_request'); expect(leaks(r.message)).toEqual([]); }
    }
  });

  it('rejects invalid IK requests: bad docId, negative page, empty or over-long query', () => {
    const codes = [
      buildOutgoing('doc', { docId: 'abc' }, MAP), buildOutgoing('meta', { docId: '1234567890123' }, MAP),
      buildOutgoing('search', { query: 'eviction', page: -1 }, MAP), buildOutgoing('search', { query: '', page: 0 }, MAP),
      buildOutgoing('search', { query: 'x'.repeat(301), page: 0 }, MAP),
    ].map((r) => (r.ok ? 'ok' : r.code));
    expect(codes).toEqual(['bad_request', 'bad_request', 'bad_request', 'bad_request', 'bad_request']);
  });

  it('rejects a body whose task does not fit the op', () => {
    const r = buildOutgoing('model', { query: 'eviction', page: 0 } as unknown as OutgoingBodies['model'], MAP);
    expect(r.ok ? 'ok' : r.code).toBe('bad_request');
  });

  it('never changes the request it was given', () => {
    const req = structuredClone(revise);
    okJson('model', req);
    expect(req).toEqual(revise);
  });
});

describe('a request of a document type after version 1', () => {
  const docRequest = () => ({ ...ids, task: 'draft_section' as const, docType: 'notice_tpa_106', sectionId: 'notice_subject',
    matter, context: [{ sectionId: 'notice_subject', paragraphs: [{ id: 'p1', text: 'The tenancy of Zorvan Quillfeather.', factIds: [], basis: null }] }],
    authorities: [] });

  it('is accepted and masked: its docType and its section key reach the body unchanged', () => {
    // The `model` shape is written for the version 1 request; a document type request travels through the same guard.
    const json = okJson('model', docRequest() as unknown as OutgoingBodies['model']);
    expect(leaks(json)).toEqual([]);
    const sent = JSON.parse(json) as Record<string, unknown>;
    expect(sent.docType).toBe('notice_tpa_106');
    expect(sent.sectionId).toBe('notice_subject');
    expect((JSON.parse(json) as { context: { paragraphs: { text: string }[] }[] }).context[0]?.paragraphs[0]?.text)
      .toBe('The tenancy of [[PARTY_1]].');
  });

  it('refuses a type or a section that is not a key, and still refuses an unknown field beside it', () => {
    const bad = (over: Record<string, unknown>) =>
      buildOutgoing('model', { ...docRequest(), ...over } as unknown as OutgoingBodies['model'], MAP);
    for (const r of [bad({ docType: 'Not A Key' }), bad({ sectionId: 'has spaces' }), bad({ preview: 'x' })]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('bad_request');
    }
    // A version 1 type keeps the version 1 rule: its section id is not held to the key pattern here.
    expect(buildOutgoing('model', { ...draft, docType: 'petition' } as unknown as OutgoingBodies['model'], MAP).ok).toBe(true);
  });

  it('the recorded version 1 body is byte for byte what it was, with no docType and with today beside it', () => {
    // Recorded on the base: a petition section, built by the version 1 builder and masked by the one outgoing producer.
    // The one addition is the India day every draft asks carries.
    const RECORDED = `{"task":"draft_section","matterId":"d1","requestId":"r-1","sectionId":"facts","matter":{"parties":[{"name":"[[PARTY_1]]","role":"petitioner","description":""}],"facts":[],"chronology":[],"annexures":[],"interview":[],"impugnedOrder":null,"reliefSought":"","stay":{"sought":false,"interimRelief":""},"answers":[]},"context":[],"authorities":[],"today":"${indiaDay(Date.now())}"}`;
    const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    const m = {
      kind: 'matter' as const, version: 1 as const, entryMode: 'interview' as const, impugnedOrder: null,
      bareFacts: 'An invented order was passed.', reliefSought: '', stay: { sought: false, interimRelief: '' },
      parties, facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [],
      earlierProceedingRefs: [], authorities: [], confirmations: [],
    };
    const request = buildSectionRequest({ m, matterId: 'd1', sectionId: 'facts', instruction: null, requestId: 'r-1',
      passageText: () => null });
    // The mask map of this one party, as buildMaskMapFromParties makes it.
    expect(okJson('model', request, { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] })).toBe(RECORDED);
  });
});

describe('the language a request asks for (part B finding 5)', () => {
  it('lets language hi through on a draft and on a revision, masked with the rest', () => {
    const drafted = JSON.parse(okJson('model', { ...draft, language: 'hi' } as DraftSectionRequest)) as Record<string, unknown>;
    const revised = JSON.parse(okJson('model', { ...revise, language: 'hi' } as ReviseSectionRequest)) as Record<string, unknown>;
    expect(drafted.language).toBe('hi');
    expect(revised.language).toBe('hi');
    expect(leaks(JSON.stringify(drafted))).toEqual([]);
  });

  it('refuses any other value, and the field on a task that does not ask for one', () => {
    const bad = (req: unknown) => buildOutgoing('model', req as OutgoingBodies['model'], MAP);
    for (const r of [
      bad({ ...draft, language: 'en' }), bad({ ...draft, language: 'HI' }), bad({ ...draft, language: 1 }),
      bad({ ...draft, language: 'hi-IN' }),
      bad({ ...revise, language: 'hindi' }),
      bad({ ...ids, task: 'extract', maskedText: 'text', language: 'hi' }),
      bad({ ...ids, task: 'support_check', proposition: 'a', passage: 'b', language: 'hi' }),
    ]) {
      expect(r.ok).toBe(false);
      if (!r.ok) { expect(r.code).toBe('bad_request'); expect(leaks(r.message)).toEqual([]); }
    }
  });

  it('sends no language for an English request, whose bytes are exactly as they were', () => {
    expect(JSON.parse(okJson('model', draft))).not.toHaveProperty('language');
  });
});
