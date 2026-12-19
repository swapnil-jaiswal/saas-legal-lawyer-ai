// leftOutKeys reads the reason code the leaving-out place wrote, and still reads the words of an old question that
// carries no code.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatterBodyV1, ModelSectionId, Question } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, DraftingCore, DraftingResult, OutgoingBody } from '../contract';
import { useDrafting } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };
const question = (id: string, origin: Question['origin'], text: string, leftOutReason?: Question['leftOutReason']): Question =>
  ({ id, origin, sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: AT, answeredAt: null,
    ...(leftOutReason === undefined ? {} : { leftOutReason }) });

const body = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'base', text: 'A confirmed fact for this draft.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { matterId: string; requestId: string; sectionId: string }) => ({
    matterId: i.matterId, requestId: i.requestId, sectionId: i.sectionId,
  }),
} as unknown as DraftingCore;
const build: BuildOutgoing = (op, req) =>
  ({ ok: true, body: { op, json: JSON.stringify(req) } as unknown as OutgoingBody<typeof op> });

const setup = () => {
  let resolve!: (value: DraftingResult) => void;
  const sectionCall = new Promise<DraftingResult>((r) => { resolve = r; });
  const runSectionFn = vi.fn(() => sectionCall);
  let n = 0;
  let current = body();
  const view = renderHook(({ matter }: { matter: MatterBodyV1 }) => useDrafting({
    matterId: 'd1', matter, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn: vi.fn(), core,
    client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, currentLine: () => 'line-1',
    editLine: async (_line, change) => { current = change(current); return 'here'; },
  }), { initialProps: { matter: body() } });
  const send = async (answer: MatterBodyV1) => {
    act(() => view.result.current.generate('facts' as ModelSectionId));
    await act(async () => { void view.result.current.confirmSend(); });
    await act(async () => { resolve({ ok: true, matter: answer, usage, addedQuestions: 1 }); });
  };
  return { ...view, send };
};

describe('useDrafting: leftOut reason code', () => {
  it('reads the code even when the question text names no English reason', async () => {
    const t = setup();
    const answer = body({ questions: [question('q1', 'grounding', 'Left out for a reason written another way.',
      'unsupported_amount')] });
    await t.send(answer);
    expect(t.result.current.status)
      .toBe('A paragraph was left out because it gave an amount that your facts do not hold. See the questions in the Draft stage.');
  });

  it('reads each code once and names both reasons once', async () => {
    const t = setup();
    const answer = body({ questions: [
      question('q1', 'grounding', 'Left out.', 'unsupported_date'),
      question('q2', 'grounding', 'Left out too.', 'unsupported_date'),
      question('q3', 'citation', 'Taken out.', 'citation_not_listed'),
    ] });
    await t.send(answer);
    const status = t.result.current.status ?? '';
    expect(status).toContain('gave a date that your facts do not hold');
    expect(status).toContain('its citation is not on the authorities list');
    expect(status.match(/gave a date/g)).toHaveLength(1);
  });

  it('still reads an old question without a code by its words', async () => {
    const t = setup();
    const answer = body({ questions: [question('q1', 'grounding',
      'A drafted paragraph was left out: "The order came by post." It gave no fact to stand on. Please amend the facts or write this paragraph yourself.')] });
    await t.send(answer);
    expect(t.result.current.status)
      .toBe('A paragraph was left out because it gave no fact to stand on. See the questions in the Draft stage.');
  });

  it('prefers a known code over words that name another reason', async () => {
    const t = setup();
    const answer = body({ questions: [question('q1', 'grounding',
      'It gave no fact to stand on.', 'unsupported_amount')] });
    await t.send(answer);
    expect(t.result.current.status)
      .toBe('A paragraph was left out because it gave an amount that your facts do not hold. See the questions in the Draft stage.');
  });
});
