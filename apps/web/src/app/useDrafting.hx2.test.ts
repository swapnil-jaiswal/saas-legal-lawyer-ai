// Repair tests HX2 for useDrafting: a section that needs a fact cannot be previewed without a confirmed fact; an
// answer whose every paragraph was left out says the reason and points at the Questions tab; a citation taken out
// of a drafted paragraph is counted in the status.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Fact, MatterBodyV1, ModelSectionId, Question } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, DraftingCore, DraftingResult, OutgoingBody } from '../contract';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };
const confirmed = (id = 'f1'): Fact => ({ id, text: 'The order came by post.', source: 'bare_facts',
  status: 'confirmed', quote: null, createdAt: AT });
const proposed = (id = 'f1'): Fact => ({ ...confirmed(id), status: 'proposed' });
const question = (id: string, origin: Question['origin'], text: string): Question => ({ id, origin, sectionId: 'facts',
  text, factKey: null, status: 'open', answer: null, createdAt: AT, answeredAt: null });

const body = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [confirmed()], chronology: [], annexures: [], interview: [], sections: {}, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
});

const revision = (text: string) => ({ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
  paragraphs: [{ id: 'p1', text, factIds: ['f1'], basis: null }] });

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { m: MatterBodyV1; matterId: string; requestId: string; sectionId: string;
    instruction: string | null }) => ({ matterId: i.matterId, requestId: i.requestId, sectionId: i.sectionId,
    instruction: i.instruction, facts: i.m.facts.filter((f) => f.status === 'confirmed').map((f) => f.id) }),
} as unknown as DraftingCore;

const build: BuildOutgoing = (op, req) =>
  ({ ok: true, body: { op, json: JSON.stringify(req) } as unknown as OutgoingBody<typeof op> });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

const setup = (o: { matter?: MatterBodyV1; docType?: string } = {}) => {
  const sectionCall = deferred<DraftingResult>();
  const extractCall = deferred<DraftingResult>();
  const runSectionFn = vi.fn(() => sectionCall.promise);
  const runExtractFn = vi.fn(() => extractCall.promise);
  let current = o.matter ?? body();
  let n = 0;
  const options = (matter: MatterBodyV1): DraftingOptions => ({
    matterId: 'd1', matter, docType: o.docType, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn,
    core, client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, currentLine: () => 'line-1',
    editLine: async (_line, change) => { current = change(current); return 'here'; },
  });
  const view = renderHook(({ matter }: { matter: MatterBodyV1 }) => useDrafting(options(matter)),
    { initialProps: { matter: o.matter ?? body() } });
  return { ...view, runSectionFn, sectionCall, get: () => current,
    type: (next: MatterBodyV1): void => { current = next; } };
};

const send = async (t: ReturnType<typeof setup>, sectionId: ModelSectionId, matter: MatterBodyV1) => {
  act(() => t.result.current.generate(sectionId));
  expect(t.result.current.preview).not.toBeNull();
  await act(async () => { void t.result.current.confirmSend(); });
  await act(async () => { t.sectionCall.resolve({ ok: true, matter, usage, addedQuestions: 1 }); });
};

describe('useDrafting HX2 A: no confirmed fact, no preview', () => {
  it('refuses a section that needs a fact when the matter has none, and builds no request', () => {
    const t = setup({ matter: body({ facts: [] }) });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toBe('Confirm at least one fact in the Brief step "Check facts and dates" first.');
    expect(t.runSectionFn).not.toHaveBeenCalled();
  });

  it('refuses a matter whose facts are all still proposed', () => {
    const t = setup({ matter: body({ facts: [proposed()] }) });
    act(() => t.result.current.generate('grounds'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toBe('Confirm at least one fact in the Brief step "Check facts and dates" first.');
  });

  it('also refuses a revision of a section that needs a fact', () => {
    const drafted = { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
      revisions: [revision('The order came by post.')] };
    const t = setup({ matter: body({ facts: [], sections: { facts: drafted } }) });
    act(() => t.result.current.revise('facts', 'Shorter'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toBe('Confirm at least one fact in the Brief step "Check facts and dates" first.');
  });

  it('leaves a section that needs no fact possible without a confirmed fact', () => {
    const t = setup({ matter: body({ facts: [] }) });
    act(() => t.result.current.generate('verification'));
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.preview?.sectionId).toBe('verification');
  });

  it('works as before once one fact is confirmed', () => {
    const t = setup({ matter: body({ facts: [confirmed()] }) });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.preview?.sectionId).toBe('facts');
  });

  it('counts a date the advocate typed in this type of draft as a confirmed fact', () => {
    const t = setup({ matter: body({ facts: [], docTypeId: 'notice_ni_138', dateValues: { cheque_date: '2026-10-13' } }),
      docType: 'notice_ni_138' });
    act(() => t.result.current.generate('notice_body' as ModelSectionId));
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.preview?.sectionId).toBe('notice_body');
  });

  it('counts the decree date of a first appeal when the only fact is a proposed row with the same words', () => {
    const t = setup({ matter: body({ docTypeId: 'first_appeal', dateValues: { decree_date: '2031-04-05' },
      facts: [{ ...proposed(), text: 'Date of the decree: 5 April 2031.' }] }), docType: 'first_appeal' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.preview?.sectionId).toBe('facts');
  });
});

describe('useDrafting HX2 B: why every paragraph was left out', () => {
  const leftOut = (sentence: string) => question('q1', 'grounding',
    `A drafted paragraph was left out: "The order came by post." ${sentence} Please amend the facts or write this paragraph yourself.`);
  const cases: readonly [string, string, string][] = [
    ['an amount', 'It gave an amount that its facts do not carry.',
      'A paragraph was left out because it gave an amount that your facts do not hold. See the questions in the Draft stage.'],
    ['a date', 'It gave a date that its facts do not carry.',
      'A paragraph was left out because it gave a date that your facts do not hold. See the questions in the Draft stage.'],
    ['no fact', 'It gave no fact to stand on.',
      'A paragraph was left out because it gave no fact to stand on. See the questions in the Draft stage.'],
    ['an unknown fact', 'It relied on a fact that is not confirmed in this matter.',
      'A paragraph was left out because it relied on a fact that is not confirmed in this matter. See the questions in the Draft stage.'],
    ['an unknown token', 'It used a placeholder that this matter does not define.',
      'A paragraph was left out because it used a placeholder that this matter does not define. See the questions in the Draft stage.'],
  ];
  for (const [name, sentence, expected] of cases) {
    it(`says the reason for ${name} and points at the Questions tab`, async () => {
      const t = setup();
      const answer = body({ questions: [leftOut(sentence)] });
      await send(t, 'facts', answer);
      expect(t.result.current.status).toBe(expected);
      expect(t.result.current.statusTab).toBe('questions');
      expect(t.result.current.statusSurface).toBe('sections');
      expect(t.result.current.status).not.toContain('Nothing new came back');
    });
  }

  it('says a citation that was taken out when the paragraph that held only it was left out', async () => {
    const t = setup();
    const answer = body({ questions: [question('q1', 'citation',
      'A citation was removed because it is not on the authorities list: (2019) 4 XYZ 210. Add it to the list, or take the reference out.')] });
    await send(t, 'facts', answer);
    expect(t.result.current.status)
      .toBe('A paragraph was left out because its citation is not on the authorities list. See the questions in the Draft stage.');
    expect(t.result.current.statusTab).toBe('questions');
  });

  it('names each reason once when paragraphs were left out for two reasons', async () => {
    const t = setup();
    const answer = body({ questions: [
      leftOut('It gave an amount that its facts do not carry.'),
      question('q2', 'grounding', 'A drafted paragraph was left out: "Second." It gave a date that its facts do not carry. Please amend the facts or write this paragraph yourself.'),
    ] });
    await send(t, 'facts', answer);
    expect(t.result.current.status).toContain('gave an amount that your facts do not hold');
    expect(t.result.current.status).toContain('gave a date that your facts do not hold');
  });

  it('keeps "Nothing new came back" when no paragraph was left out and nothing new came', async () => {
    const t = setup();
    await send(t, 'facts', body());
    expect(t.result.current.status).toBe('Nothing new came back, so the section is as it was. Try Draft this section again.');
    expect(t.result.current.statusTab).toBeNull();
  });
});

describe('useDrafting HX2 C: citations taken out of a drafted section', () => {
  const citationQ = (id: string) => question(id, 'citation',
    'A citation was removed because it is not on the authorities list: (2019) 4 XYZ 210. Add it to the list, or take the reference out.');
  const section = (text: string) => ({ facts: { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1,
    staleBecause: null, revisions: [revision(text)] } });

  it('says how many citations were taken out and points at the Questions tab', async () => {
    const t = setup();
    const answer = body({ sections: section('The order came by post. [citation removed]'), questions: [citationQ('q1')] });
    await send(t, 'facts', answer);
    expect(t.result.current.status)
      .toBe('The section was drafted. 1 citation was taken out and the question waits in the Draft stage. Read it before you approve it.');
    expect(t.result.current.statusTab).toBe('questions');
  });

  it('counts several citations taken out', async () => {
    const t = setup();
    const answer = body({ sections: section('The order came by post. [citation removed] [citation removed]'),
      questions: [citationQ('q1'), citationQ('q2')] });
    await send(t, 'facts', answer);
    expect(t.result.current.status)
      .toBe('The section was drafted. 2 citations were taken out and the questions wait in the Draft stage. Read it before you approve it.');
  });

  it('keeps saying the draft was stale when the matter moved too', async () => {
    const t = setup();
    const answer = body({ sections: section('The order came by post.'), questions: [citationQ('q1')] });
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    t.rerender({ matter: body({ reliefSought: 'a stay' }) });
    t.type(body({ reliefSought: 'a stay' }));
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: answer, usage, addedQuestions: 1 }); });
    expect(t.result.current.status).toContain('changed meanwhile');
    expect(t.result.current.status).toContain('1 citation was taken out');
    expect(t.result.current.status).toContain('waits in the Draft stage');
  });
});
