// The injunction's suit number is a case identifier: through the real drafting hook, outgoing builder and send-preview
// tick, what reaches the relay must mask it the way case identifiers are masked, while the court name may stay clear.
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { MatterBodyV1, ModelSectionId } from '@arzi/core/matter';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { definitionFor } from '@arzi/core/buildDocument';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from '../drafting/outgoing';
import { runSection } from '../drafting/runSection';
import { docAnswerNamesNotInRegister } from '../drafting/docAnswerNames';
import { SendPreview } from '../features/sections/SendPreview';
import { useDrafting } from './useDrafting';

const AT = '2026-12-21T10:00:00.000Z';
const REGISTERED = 'Zorvan Quillfeather';
const UNREGISTERED = 'Mirel Tandakar';
const COURT = 'In the Court of the Civil Judge (Senior Division), Lucknow';
const SUIT = 'Original Suit No. 17 of 2031';
const DOC = 'injunction_application' as const;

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

const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: REGISTERED, aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: UNREGISTERED, aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The defendant threatens to sell the disputed plot.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: DOC,
  docAnswers: { court: COURT, suit_number: SUIT },
});

describe('the injunction suit number on the wire after the preview tick', () => {
  it('masks the suit number while the court name may stay in clear', async () => {
    const sent: string[] = [];
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as ModelRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'new-1', text: 'The application is allowed.', factIds: ['f1'] }], questions: [] },
        truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
    });
    let n = 0;
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
      newId: () => `id-${++n}` };
    const m = matter();
    const view = renderHook(() => useDrafting({
      matterId: 'd1', matter: m, docType: DOC, template: DEFAULT_TEMPLATE, runSectionFn: runSection,
      runExtractFn: vi.fn(), core: realCore, client: { call }, deps, passageText: () => null,
      currentLine: () => 'line-1', editLine: async (_line, change) => { change(m); return 'here'; },
    }));

    act(() => view.result.current.generate('brief_facts' as ModelSectionId));
    const preview = view.result.current.preview;
    expect(preview).not.toBeNull();
    if (preview === null) return;
    const suggested = docAnswerNamesNotInRegister(definitionFor(DOC), m.docAnswers, [REGISTERED, UNREGISTERED]);
    render(<SendPreview json={preview.json} maskMap={realCore.buildMaskMapFromParties(m.parties)}
      outOfDate={false} busy={false} busyReason={null} omitted={null}
      suggestedNotInRegister={suggested} onAddName={vi.fn()}
      onConfirm={() => { void act(async () => { await view.result.current.confirmSend(); }); }}
      onCancel={vi.fn()} onRefresh={vi.fn()} />);

    const confirm = screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement;
    const box = screen.queryByRole('checkbox');
    if (box !== null) fireEvent.click(box);
    await act(async () => { fireEvent.click(confirm); });
    await waitFor(() => expect(sent).toHaveLength(1));
    cleanup();

    const json = sent[0] ?? '';
    const answers = (JSON.parse(json) as { matter: { answers: { question: string; answer: string }[] } })
      .matter.answers;
    expect(json).not.toContain(SUIT);
    expect(json).not.toContain('17 of 2031');
    expect(answers.some((line) => line.question === 'Suit number and date of filing'
      && /\[\[PARTY_\d+\]\]/.test(line.answer))).toBe(true);
    expect(answers.some((line) => line.question === 'Court' && line.answer === COURT)).toBe(true);
  });
});
