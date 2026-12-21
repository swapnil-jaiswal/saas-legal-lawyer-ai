// Adversarial privacy tests for a document type's free-text answers.
// Every outgoing request is built by the real drafting hook and outgoing builder, and the mocked client captures the
// exact bytes that would reach the relay. Phone-like, email-like and ID-like literals are assembled from parts so
// scripts/privacy-check.mjs reports no fixture as a real identifier.
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { MatterBodyV1, ModelSectionId, SectionOutput } from '@arzi/core/matter';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { definitionFor } from '@arzi/core/buildDocument';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { runSection } from './runSection';
import { withDocAnswerHidden } from './docAnswerNames';
import { useDrafting } from '../app/useDrafting';

const AT = '2026-12-21T10:00:00.000Z';
const DOC = 'substitution_application' as const;
const REGISTERED = 'Zorvan Quillfeather';
const REFUSAL = 'A party name would have left the browser, so nothing was sent';

// Invented Devanagari name: the first word has a nukta written as two code points (NFD) or as U+095B (NFC).
const DEV_FIRST_NFD = '\u091c\u093c\u094b\u0930\u0935\u0928';
const DEV_FIRST_NFC = '\u095b\u094b\u0930\u0935\u0928';
const DEV_SURNAME = '\u0915\u094d\u0935\u093f\u0932\u092b\u0947\u0926\u0930';
const DEV_NFD = `${DEV_FIRST_NFD} ${DEV_SURNAME}`;
const DEV_NFC = `${DEV_FIRST_NFC} ${DEV_SURNAME}`;
const DEV_NEEDLES = [DEV_SURNAME, DEV_FIRST_NFD, DEV_FIRST_NFC];

// Assembled from parts so no phone, email or ID literal appears whole in the test source.
const LAT_PHONE = ['98', '765', '43210'].join('');
const HIN_PHONE = ['९८', '७६५', '४३२१०'].join('');
const AADHAAR_LAT = ['1234', '5678', '9012'].join(' ');
const AADHAAR_HIN = ['१२३४', '५६७८', '९०१२'].join(' ');
const AT_SIGN = String.fromCharCode(64);
const emailOf = (local: string[], domain: string[]): string => `${local.join('.')}${AT_SIGN}${domain.join('.')}`;
const EMAIL_PLAIN = emailOf(['ramesh', 'kumar'], ['example', 'org']);
const EMAIL_PLUS = emailOf(['ramesh', 'kumar', '+v1'], ['example', 'org']);
const EMAIL_DOTS = emailOf(['r', 'k', 'v', '9'], ['example', 'org']);
const EMAIL_UPPER_LOCAL = emailOf(['Ramesh', 'Kumar'], ['example', 'org']);
const EMAIL_UPPER_ALL = emailOf(['RAMESH', 'KUMAR'], ['EXAMPLE', 'ORG']);
const EMAIL_UPPER_DOMAIN = emailOf(['ramesh', 'kumar'], ['EXAMPLE', 'ORG']);
const EMAIL_SUBDOMAIN = emailOf(['ramesh', 'kumar'], ['mail', 'example', 'org']);
const EMAIL_SUBDOMAIN_PLUS = emailOf(['ramesh', 'kumar', '+v1'], ['mail', 'example', 'org']);
const PAN = ['ABCDE', '1234', 'F'].join('');
const PAN_SPACED = ['ABCDE', '1234', 'F'].join(' ');
const PAN_LOWER = ['abcde', '1234', 'f'].join('');

const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties,
  maskDeep: K.maskDeep,
  unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked,
  buildSectionRequest: S.buildSectionRequest,
  parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding,
  groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers,
  stripUnlisted: C.stripUnlisted,
  appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
};

const matterOf = (answer: string, registered = REGISTERED, factText = 'The party died during the pendency of the appeal.'): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: registered, aliases: [], description: '' }],
  facts: [{ id: 'f1', text: factText, source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId: DOC,
  docAnswers: { legal_representatives: answer },
});

const answerIn = (json: string | null): string => {
  if (json === null) return '';
  const parsed = JSON.parse(json) as { matter?: { answers?: { answer: string }[] } };
  return (parsed.matter?.answers ?? []).map((entry) => entry.answer).join('\n');
};

const send = async (answer: string, options: { registered?: string; output?: SectionOutput; factText?: string } = {}) => {
  const sent: string[] = [];
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    sent.push(body.json);
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: options.output ?? { paragraphs: [{ id: 'new-1', text: 'The application is allowed.', factIds: ['f1'] }],
        questions: [] },
      truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
      drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  let n = 0;
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
    newId: () => `id-${++n}` };
  const m = matterOf(answer, options.registered ?? REGISTERED, options.factText);
  let saved: MatterBodyV1 | null = null;
  const view = renderHook(() => useDrafting({
    matterId: 'd1', matter: m, docType: DOC, template: DEFAULT_TEMPLATE, runSectionFn: runSection,
    runExtractFn: vi.fn(), core: realCore, client: { call }, deps, passageText: () => null,
    currentLine: () => 'line-1', editLine: async (_line, change) => { saved = change(m); return 'here'; },
  }));
  act(() => view.result.current.generate('application' as ModelSectionId));
  const preview = view.result.current.preview;
  const error = view.result.current.error;
  if (preview !== null) await act(async () => { await view.result.current.confirmSend(); });
  const called = call.mock.calls.length;
  cleanup();
  return { sent: sent[0] ?? null, error, called, saved: saved as MatterBodyV1 | null };
};

const expectNoClear = (r: { sent: string | null }, needles: string[], label: string): void => {
  expect(r.sent, label).not.toBeNull();
  const raw = r.sent ?? '';
  const answer = answerIn(raw);
  for (const needle of needles) {
    expect(raw, `${label}: ${needle}`).not.toContain(needle);
    expect(answer, `${label}: ${needle}`).not.toContain(needle);
  }
};

describe('free-text document answers: registered Devanagari names', () => {
  it('masks a registered name in either nukta form with attached or spaced postpositions', async () => {
    const forms: [string, string][] = [
      ['two-code-point nukta', DEV_NFD],
      ['one-code-point nukta', DEV_NFC],
      ['का attached', `${DEV_NFD}का`],
      ['ने attached', `${DEV_NFD}ने`],
      ['को attached', `${DEV_NFD}को`],
      ['का spaced', `${DEV_NFD} का`],
      ['ने spaced', `${DEV_NFD} ने`],
      ['को spaced', `${DEV_NFD} को`],
    ];
    for (const [label, form] of forms) {
      for (const [regLabel, registered] of [['NFD', DEV_NFD], ['NFC', DEV_NFC]] as const) {
        const r = await send(`Heir: ${form} signed.`, { registered });
        expectNoClear(r, DEV_NEEDLES, `${regLabel} register, ${label}`);
      }
    }
  });

  it('masks or refuses a registered Devanagari name split by zero-width characters or line breaks', async () => {
    const forms: [string, string][] = [
      ['ZWJ inside first word', `${DEV_FIRST_NFD.slice(0, 4)}\u200d${DEV_FIRST_NFD.slice(4)} ${DEV_SURNAME}`],
      ['ZWNJ inside first word', `${DEV_FIRST_NFD.slice(0, 4)}\u200c${DEV_FIRST_NFD.slice(4)} ${DEV_SURNAME}`],
      ['ZWSP inside first word', `${DEV_FIRST_NFD.slice(0, 4)}\u200b${DEV_FIRST_NFD.slice(4)} ${DEV_SURNAME}`],
      ['BOM before name', `\ufeff${DEV_NFD}`],
      ['ZWSP before name', `\u200b${DEV_NFD}`],
      ['ZWJ between words and space', `${DEV_FIRST_NFD} \u200d${DEV_SURNAME}`],
      ['newline between words', `${DEV_FIRST_NFD}\n${DEV_SURNAME}`],
      ['CRLF between words', `${DEV_FIRST_NFD}\r\n${DEV_SURNAME}`],
      ['newline inside first word', `${DEV_FIRST_NFD.slice(0, 4)}\n${DEV_FIRST_NFD.slice(4)} ${DEV_SURNAME}`],
    ];
    let sentCount = 0;
    for (const [label, form] of forms) {
      const r = await send(`Heir: ${form} signed.`, { registered: DEV_NFD });
      if (r.sent === null) {
        expect(r.called, label).toBe(0);
        expect(r.error, label).toBe(REFUSAL);
        continue;
      }
      sentCount += 1;
      expectNoClear(r, DEV_NEEDLES, label);
    }
    expect(sentCount).toBeGreaterThan(0);
  });
});

describe('free-text document answers: unregistered Devanagari names', () => {
  it('masks an unregistered two-word Devanagari name, with or without a postposition beside it', async () => {
    for (const [label, answer] of [
      ['two-code-point nukta', `The heir is ${DEV_NFD} today.`],
      ['one-code-point nukta', `The heir is ${DEV_NFC} today.`],
      ['with ने beside it', `The heir ${DEV_NFD} ने signed today.`],
    ] as [string, string][]) {
      const r = await send(answer);
      expectNoClear(r, DEV_NEEDLES, label);
      expect(answerIn(r.sent), label).toMatch(/\[\[PARTY_\d+\]\]/);
    }
  });

  // Known leak: a zero-width character inside an unregistered Devanagari name breaks the suggestion and reaches the relay.
  it.fails('leaves an unregistered Devanagari name with zero-width characters in clear', async () => {
    for (const form of [
      `${DEV_FIRST_NFD.slice(0, 4)}\u200d${DEV_FIRST_NFD.slice(4)} ${DEV_SURNAME}`,
      `${DEV_FIRST_NFD.slice(0, 4)}\u200c${DEV_FIRST_NFD.slice(4)} ${DEV_SURNAME}`,
      `${DEV_FIRST_NFD.slice(0, 4)}\u200b${DEV_FIRST_NFD.slice(4)} ${DEV_SURNAME}`,
    ]) {
      const r = await send(`The heir is ${form} today.`);
      expect(r.sent).not.toBeNull();
      expect(r.sent ?? '').not.toContain(DEV_SURNAME);
    }
  });

  // Known leak: a line break inside an unregistered Devanagari name breaks the suggestion and reaches the relay.
  it.fails('leaves an unregistered Devanagari name broken over a line in clear', async () => {
    for (const form of [
      `${DEV_FIRST_NFD}\n${DEV_SURNAME}`,
      `${DEV_FIRST_NFD}\r\n${DEV_SURNAME}`,
    ]) {
      const r = await send(`The heir is ${form} today.`);
      expect(r.sent).not.toBeNull();
      expect(r.sent ?? '').not.toContain(DEV_SURNAME);
    }
  });
});

describe('free-text document answers: phone-like numbers', () => {
  it('masks Latin-digit phone numbers in every common grouping and prefix', async () => {
    const p = LAT_PHONE;
    const forms: [string, string][] = [
      ['plain', p],
      ['spaces', `${p.slice(0, 5)} ${p.slice(5)}`],
      ['dots', `${p.slice(0, 5)}.${p.slice(5)}`],
      ['dashes', `${p.slice(0, 5)}-${p.slice(5)}`],
      ['brackets around first five', `(${p.slice(0, 5)}) ${p.slice(5)}`],
      ['brackets around the whole number', `[${p.slice(0, 5)} ${p.slice(5)}]`],
      ['+91 spaces', `+91 ${p.slice(0, 5)} ${p.slice(5)}`],
      ['+91 dashes', `+91-${p}`],
      ['(+91) with spaces', `(+91) ${p.slice(0, 5)} ${p.slice(5)}`],
      ['0 with spaces', `0 ${p.slice(0, 5)} ${p.slice(5)}`],
      ['0 with dashes', `0-${p}`],
      ['(0) with spaces', `(0) ${p.slice(0, 5)} ${p.slice(5)}`],
      ['3-3-4 spaces', `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}`],
      ['3-3-4 dots', `${p.slice(0, 3)}.${p.slice(3, 6)}.${p.slice(6)}`],
    ];
    for (const [label, form] of forms) {
      const r = await send(`Call on ${form} today.`);
      expectNoClear(r, [form, p.slice(0, 5), p.slice(5)], label);
    }
  });

  it('masks Hindi-digit phone numbers in the same groupings and prefixes', async () => {
    const p = HIN_PHONE;
    const forms: [string, string][] = [
      ['plain', p],
      ['spaces', `${p.slice(0, 5)} ${p.slice(5)}`],
      ['dots', `${p.slice(0, 5)}.${p.slice(5)}`],
      ['dashes', `${p.slice(0, 5)}-${p.slice(5)}`],
      ['brackets around first five', `(${p.slice(0, 5)}) ${p.slice(5)}`],
      ['+91 with spaces', `+91 ${p.slice(0, 5)} ${p.slice(5)}`],
      ['0 with spaces', `0 ${p.slice(0, 5)} ${p.slice(5)}`],
      ['3-3-4 spaces', `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}`],
    ];
    for (const [label, form] of forms) {
      const r = await send(`Call on ${form} today.`);
      expectNoClear(r, [form, p.slice(0, 5), p.slice(5)], label);
    }
  });

  it('masks a bracket-grouped 3-3-4 Latin phone number', async () => {
    const p = LAT_PHONE;
    const forms: [string, string][] = [
      ['brackets around first three', `(${p.slice(0, 3)}) ${p.slice(3, 5)} ${p.slice(5)}`],
      ['brackets around first three, dots', `(${p.slice(0, 3)}).${p.slice(3, 5)}.${p.slice(5)}`],
      ['brackets around first three, dashes', `(${p.slice(0, 3)})-${p.slice(3, 5)}-${p.slice(5)}`],
      ['+91 with brackets', `+91 (${p.slice(0, 3)}) ${p.slice(3, 5)} ${p.slice(5)}`],
      ['0 with brackets', `0 (${p.slice(0, 3)}) ${p.slice(3, 5)} ${p.slice(5)}`],
    ];
    for (const [label, form] of forms) {
      const r = await send(`Call on ${form} today.`);
      expectNoClear(r, [form, p.slice(0, 5), p.slice(5)], label);
    }
  });

  it('masks a phone number with its last five digits bracketed', async () => {
    const p = LAT_PHONE;
    const forms: [string, string][] = [
      ['round brackets', `${p.slice(0, 5)} (${p.slice(5)})`],
      ['square brackets', `${p.slice(0, 5)} [${p.slice(5)}]`],
      ['+91 with bracketed tail', `+91 ${p.slice(0, 5)} (${p.slice(5)})`],
      ['dashes with bracketed tail', `${p.slice(0, 5)}-(${p.slice(5)})`],
      ['0 with bracketed tail', `0 ${p.slice(0, 5)} (${p.slice(5)})`],
    ];
    for (const [label, form] of forms) {
      const r = await send(`Call on ${form} today.`);
      expectNoClear(r, [form, p.slice(0, 5), p.slice(5)], label);
    }
  });

  it('masks a bracket-grouped 4-3-3 Latin phone number', async () => {
    const p = LAT_PHONE;
    const forms: [string, string][] = [
      ['brackets around first four', `(${p.slice(0, 4)}) ${p.slice(4, 7)} ${p.slice(7)}`],
      ['brackets around first four, dots', `(${p.slice(0, 4)}).${p.slice(4, 7)}.${p.slice(7)}`],
      ['+91 with bracketed first four', `+91 (${p.slice(0, 4)}) ${p.slice(4, 7)} ${p.slice(7)}`],
      ['0 with bracketed first four', `0 (${p.slice(0, 4)}) ${p.slice(4, 7)} ${p.slice(7)}`],
    ];
    for (const [label, form] of forms) {
      const r = await send(`Call on ${form} today.`);
      expectNoClear(r, [form, p.slice(0, 5), p.slice(5)], label);
    }
  });
});

describe('free-text document answers: Aadhaar-like runs, emails, PAN-like codes and two scripts', () => {
  it('masks Aadhaar-like 12-digit runs in both digit sets and with spaces', async () => {
    for (const [label, value] of [['Latin digits', AADHAAR_LAT], ['Hindi digits', AADHAAR_HIN]] as [string, string][]) {
      const r = await send(`Aadhaar ${value} is recorded.`);
      expectNoClear(r, [value, value.slice(0, 4), value.slice(5, 9), value.slice(10)], label);
    }
  });

  it('masks the same person written in two scripts in both register directions', async () => {
    for (const [label, registered, answer] of [
      ['Latin register, both scripts in answer', REGISTERED, `He is ${REGISTERED} and ${DEV_NFD} today.`],
      ['Devanagari register, both scripts in answer', DEV_NFD, `He is ${REGISTERED} and ${DEV_NFD} today.`],
    ] as [string, string, string][]) {
      const r = await send(answer, { registered });
      expect(r.sent, label).not.toBeNull();
      const raw = r.sent ?? '';
      const bodyAnswer = answerIn(raw);
      expect(bodyAnswer, label).toMatch(/\[\[PARTY_1\]\]/);
      expect(bodyAnswer, label).toMatch(/\[\[PARTY_2\]\]/);
      expect(raw, label).not.toContain(REGISTERED);
      for (const needle of DEV_NEEDLES) expect(raw, `${label}: ${needle}`).not.toContain(needle);
    }
  });

  it('masks a plain lower-case email', async () => {
    const r = await send(`write ${EMAIL_PLAIN} today.`);
    expect(r.sent).not.toBeNull();
    expect(r.sent ?? '').not.toContain(EMAIL_PLAIN);
  });

  it('masks a lower-case email with a plus tag', async () => {
    const r = await send(`write ${EMAIL_PLUS} today.`);
    expect(r.sent).not.toBeNull();
    expect(r.sent ?? '').not.toContain(EMAIL_PLUS);
  });

  it('masks a dotted lower-case email', async () => {
    const r = await send(`write ${EMAIL_DOTS} today.`);
    expect(r.sent).not.toBeNull();
    expect(r.sent ?? '').not.toContain(EMAIL_DOTS);
  });

  it('masks an upper-case email', async () => {
    for (const [label, email] of [['all upper', EMAIL_UPPER_ALL], ['upper local', EMAIL_UPPER_LOCAL]] as [string, string][]) {
      const r = await send(`write ${email} today.`);
      expect(r.sent, label).not.toBeNull();
      expect(r.sent ?? '', label).not.toContain(email);
    }
  });

  it('masks an email with an upper-case domain', async () => {
    const r = await send(`write ${EMAIL_UPPER_DOMAIN} today.`);
    expect(r.sent).not.toBeNull();
    expect(r.sent ?? '').not.toContain(EMAIL_UPPER_DOMAIN);
  });

  it('masks emails with a subdomain, with or without a plus tag', async () => {
    for (const [label, email] of [['subdomain', EMAIL_SUBDOMAIN], ['subdomain with plus tag', EMAIL_SUBDOMAIN_PLUS]] as [string, string][]) {
      const r = await send(`write ${email} today.`);
      expect(r.sent, label).not.toBeNull();
      expect(r.sent ?? '', label).not.toContain(email);
    }
  });

  it('masks a PAN-like code', async () => {
    for (const pan of [PAN, PAN_LOWER]) {
      const r = await send(`Code ${pan} is recorded.`);
      expect(r.sent, pan).not.toBeNull();
      expect(r.sent ?? '', pan).not.toContain(pan);
    }
  });

  // A real PAN is one unbroken token: spaced words and dates ("Order 2024 A", "dated 2024 a") are legal text.
  it('leaves a spaced five-letters-four-digits-letter sequence in clear', async () => {
    const r = await send(`Code ${PAN_SPACED} is recorded.`);
    expect(r.sent).not.toBeNull();
    expect(answerIn(r.sent)).toContain(PAN_SPACED);
  });

  it('leaves section numbers, dates, amounts and case numbers in clear', async () => {
    for (const clear of ['Section 138', '12/03/2026', 'Rs. 1,50,000', 'Writ Petition No. 1234 of 2026']) {
      const r = await send(`The order records ${clear} in the application.`);
      expect(r.sent, clear).not.toBeNull();
      expect(answerIn(r.sent), clear).toContain(clear);
    }
  });

  it('hides the same email, PAN and phone forms in a fact on the facts path', async () => {
    const facts = `Write to ${EMAIL_SUBDOMAIN} or call (${LAT_PHONE.slice(0, 3)}) ${LAT_PHONE.slice(3, 5)} ${LAT_PHONE.slice(5)} about ${PAN}.`;
    const r = await send('No further answer.', { factText: facts });
    expect(r.sent).not.toBeNull();
    const raw = r.sent ?? '';
    for (const secret of [EMAIL_SUBDOMAIN, `(${LAT_PHONE.slice(0, 3)}) ${LAT_PHONE.slice(3, 5)} ${LAT_PHONE.slice(5)}`, PAN]) {
      expect(raw, secret).not.toContain(secret);
    }
  });
});

describe('free-text document answers: the way back and accepted limits', () => {
  it('unmasks every repeated mask token and keeps every paragraph', async () => {
    const answer = `${DEV_NFD} met ${REGISTERED} on ${LAT_PHONE} with Aadhaar ${AADHAAR_LAT}.`;
    const m = matterOf(answer);
    const map = withDocAnswerHidden(realCore.buildMaskMapFromParties(m.parties), definitionFor(DOC), m.docAnswers);
    const tokens = map.entries.map((entry) => entry.token);
    expect(tokens).toHaveLength(4);
    const [t1, t2, t3, t4] = tokens as [string, string, string, string];
    const para1 = `First ${tokens.join(' ')} then ${[...tokens].reverse().join(' ')}.`;
    const para2 = `Second ${t2} paid ${t1}; call ${t3}; id ${t4}.`;
    const question = `Did ${t1} call ${t3}?`;
    const output: SectionOutput = {
      paragraphs: [
        { id: 'new-1', text: para1, factIds: ['f1'] },
        { id: 'new-2', text: para2, factIds: ['f1'] },
      ],
      questions: [{ text: question, factKey: null }],
    };
    const r = await send(answer, { output });
    expect(r.sent).not.toBeNull();
    for (const token of tokens) expect(r.sent, token).toContain(token);
    for (const secret of [DEV_SURNAME, REGISTERED, LAT_PHONE, AADHAAR_LAT]) {
      expect(r.sent, secret).not.toContain(secret);
    }
    expect(r.saved).not.toBeNull();
    if (r.saved === null) throw new Error('no saved matter');
    const saved = r.saved;
    const paragraphs = saved.sections.application?.revisions.at(-1)?.paragraphs ?? [];
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs.map((p) => p.text)).toEqual([K.unmask(para1, map), K.unmask(para2, map)]);
    expect(JSON.stringify(paragraphs)).not.toMatch(/\[\[PARTY_\d+\]\]/);
    expect(saved.questions.map((q) => q.text)).toContain(K.unmask(question, map));
    expect(saved.questions.filter((q) => q.origin === 'grounding')).toHaveLength(0);
  });

  it("records today's accepted limit: a single-word or lower-case unregistered name reaches the relay", async () => {
    const names = ['Zorvax', 'zorvax quillby', DEV_FIRST_NFD];
    for (const name of names) {
      const r = await send(`the heir is ${name} today.`);
      expect(r.sent, name).not.toBeNull();
      expect(answerIn(r.sent), name).toContain(name);
    }
  });
});
