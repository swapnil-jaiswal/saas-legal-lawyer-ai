// A free-text document answer with an unregistered name and a ten-digit phone number, sent through the real drafting
// hook, the real outgoing builder and the send-preview tick: what actually reaches the relay must carry neither the
// unregistered name nor the number in clear text, while the registered party name travels as its token.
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
// Built in pieces, as the other mask tests build a phone-like fixture.
const PHONE = ['98', '765', '43210'].join('');
const UNREGISTERED = 'Ravi Shankar Pillai';
const REGISTERED = 'Zorvan Quillfeather';
const DOC = 'substitution_application' as const;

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
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: REGISTERED, aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The party died during the pendency of the appeal.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: DOC,
  docAnswers: { legal_representatives: `${UNREGISTERED}, phone ${PHONE}` },
});

describe('a free-text document answer on the wire after the preview tick', () => {
  it('sends the registered name as its token and leaves no unregistered name or phone number in clear text', async () => {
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

    act(() => view.result.current.generate('application' as ModelSectionId));
    const preview = view.result.current.preview;
    expect(preview).not.toBeNull();
    if (preview === null) return;
    const suggested = docAnswerNamesNotInRegister(definitionFor(DOC), m.docAnswers, [REGISTERED]);
    render(<SendPreview json={preview.json} maskMap={realCore.buildMaskMapFromParties(m.parties)}
      outOfDate={false} busy={false} busyReason={null} omitted={null}
      suggestedNotInRegister={suggested} onAddName={vi.fn()}
      onConfirm={() => { void act(async () => { await view.result.current.confirmSend(); }); }}
      onCancel={vi.fn()} onRefresh={vi.fn()} />);

    // The preview warns and waits for its tick before the send.
    const confirm = screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => { fireEvent.click(confirm); });
    await waitFor(() => expect(sent).toHaveLength(1));
    cleanup();

    const json = sent[0] ?? '';
    expect(json).toContain('[[PARTY_1]]');
    expect(json).not.toContain(REGISTERED);
    expect(json).not.toContain(UNREGISTERED);
    expect(json).not.toContain(PHONE);
    expect(json).not.toContain(PHONE.slice(0, 5));
  });

  it('keeps emails, +91 and landline numbers and a lower-case name out of the relay body', async () => {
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
    const email = ['advocate', 'example.com'].join('@');
    const plus = ['+91', '98765', '43210'].join('-');
    const land = ['011', '2345', '6789'].join(' ');
    m.docAnswers = { legal_representatives:
      `signed by ravi shankar pillai, email ${email}, phone ${plus}, office ${land}` };
    const view = renderHook(() => useDrafting({
      matterId: 'd1', matter: m, docType: DOC, template: DEFAULT_TEMPLATE, runSectionFn: runSection,
      runExtractFn: vi.fn(), core: realCore, client: { call }, deps, passageText: () => null,
      currentLine: () => 'line-1', editLine: async () => 'here',
    }));
    act(() => view.result.current.generate('application' as ModelSectionId));
    const preview = view.result.current.preview;
    expect(preview).not.toBeNull();
    if (preview === null) return;
    render(<SendPreview json={preview.json} maskMap={realCore.buildMaskMapFromParties(m.parties)}
      outOfDate={false} busy={false} busyReason={null} omitted={null}
      suggestedNotInRegister={docAnswerNamesNotInRegister(definitionFor(DOC), m.docAnswers, [REGISTERED])}
      onConfirm={() => { void act(async () => { await view.result.current.confirmSend(); }); }}
      onCancel={vi.fn()} onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' })); });
    await waitFor(() => expect(sent).toHaveLength(1));
    cleanup();
    const json = sent[0] ?? '';
    for (const raw of [email, 'ravi shankar pillai', ['98765', '43210'].join('-'), ['98765', '43210'].join(''),
      land, ['011', '23456789'].join(''), ['2345', '6789'].join('')]) {
      expect(json).not.toContain(raw);
    }
    expect(json).toContain('[[PARTY_2]]');
  });

  it('restores every kind of token the reply contains, registered name, unregistered name and phone', async () => {
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      const req = JSON.parse(body.json) as ModelRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'new-1', factIds: ['f1'],
          text: '[[PARTY_1]] paid [[PARTY_2]] on phone [[PARTY_3]].' }], questions: [] },
        truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
    });
    let n = 0;
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
      newId: () => `id-${++n}` };
    const m = matter();
    let saved: MatterBodyV1 | null = null;
    const view = renderHook(() => useDrafting({
      matterId: 'd1', matter: m, docType: DOC, template: DEFAULT_TEMPLATE, runSectionFn: runSection,
      runExtractFn: vi.fn(), core: realCore, client: { call }, deps, passageText: () => null,
      currentLine: () => 'line-1', editLine: async (_line, change) => { saved = change(m); return 'here'; },
    }));

    act(() => view.result.current.generate('application' as ModelSectionId));
    const preview = view.result.current.preview;
    expect(preview).not.toBeNull();
    if (preview === null) return;
    render(<SendPreview json={preview.json} maskMap={realCore.buildMaskMapFromParties(m.parties)}
      outOfDate={false} busy={false} busyReason={null} omitted={null}
      suggestedNotInRegister={docAnswerNamesNotInRegister(definitionFor(DOC), m.docAnswers, [REGISTERED])}
      onConfirm={() => { void act(async () => { await view.result.current.confirmSend(); }); }}
      onCancel={vi.fn()} onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' })); });
    await waitFor(() => expect(saved).not.toBeNull());
    cleanup();

    const done = saved as unknown as MatterBodyV1;
    const paragraphs = done.sections.application?.revisions.at(-1)?.paragraphs ?? [];
    const text = paragraphs.map((p) => p.text).join(' ');
    expect(text).toContain(REGISTERED);
    expect(text).toContain(UNREGISTERED);
    expect(text).toContain(PHONE);
    expect(text).not.toMatch(/\[\[PARTY_\d+\]\]/);
  });
});
