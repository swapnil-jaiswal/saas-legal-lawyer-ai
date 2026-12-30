// The drafting hook holds down two rules: a model answer adds to the newest body and never replaces it, and nothing
// is sent before the advocate has seen the exact body. Controlled promises stand in for the calls, so no timer is
// involved: the test types while the promise is still open.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ChronologyEntry, Fact, MatterBodyV1, ModelSectionId, Question } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { buildSectionRequest } from '@arzi/core/sections';
import type { BuildOutgoing, DraftingCore, DraftingResult, OutgoingBody } from '../contract';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };
const q = (id: string, text: string): Question =>
  ({ id, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: AT, answeredAt: null });

const sent = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'base', text: 'A confirmed fact for this draft.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const revision = (rev: number, id: string, text: string) => ({ rev, createdAt: AT, paragraphs: [{ id, text, factIds: [], basis: null }],
  instruction: null, model: null, promptVersion: null });

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { m: MatterBodyV1; matterId: string; requestId: string; sectionId: string;
    instruction: string | null; today?: string; passageText: (authorityId: string, passageId: string) => string | null }) => ({
    matterId: i.matterId, requestId: i.requestId, sectionId: i.sectionId, instruction: i.instruction, today: i.today,
    // What the body is built from, so a change of the register or of a passage's permission moves the bytes the way
    // the real builder's body moves.
    parties: i.m.parties.map((party) => party.name),
    passages: i.m.authorities.flatMap((entry) => entry.passages.map((passage) => i.passageText(entry.authority.id, passage.id))),
  }),
} as unknown as DraftingCore;

const build: BuildOutgoing = (op, req) =>
  ({ ok: true, body: { op, json: JSON.stringify(req) } as unknown as OutgoingBody<typeof op> });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const setup = (o: { matter?: MatterBodyV1; core?: DraftingCore; docType?: string; signal?: AbortSignal;
  passageText?: (authorityId: string, passageId: string) => string | null;
  passageState?: NonNullable<DraftingOptions['passageState']>;
  line?: string;
  editLine?: (line: string, change: (current: MatterBodyV1) => MatterBodyV1) => Promise<'here' | 'copy' | 'gone'> } = {}) => {
  const sectionCall = deferred<DraftingResult>();
  const extractCall = deferred<DraftingResult>();
  const runSectionFn = vi.fn(() => sectionCall.promise);
  const runExtractFn = vi.fn(() => extractCall.promise);
  let current = o.matter ?? sent();
  let n = 0;
  // The version whose words are on screen: the hook reads it when a request is sent.
  const line = { current: o.line ?? 'line-1' };
  // The store the hook writes through: unless a test watches it, the change lands on the body on screen.
  const editLine = o.editLine ?? (async (_line: string, change: (m: MatterBodyV1) => MatterBodyV1) => {
    current = change(current);
    return 'here' as const;
  });
  // A test's own store, so it can apply the change to whichever body it is given.
  const mirror = { get: (): MatterBodyV1 => current, set: (next: MatterBodyV1): void => { current = next; } };
  const options = (matter: MatterBodyV1): DraftingOptions => ({
    matterId: 'd1', matter, docType: o.docType, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn, core: o.core ?? core,
    client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: o.passageText ?? (() => null), passageState: o.passageState, signal: o.signal,
    currentLine: () => line.current, editLine,
  });
  const view = renderHook(({ matter }: { matter: MatterBodyV1 }) => useDrafting(options(matter)),
    { initialProps: { matter: o.matter ?? sent() } });
  // The mirror of what the editor holds: a typed change lands here, as autosave.edit would put it on screen.
  const type = (next: MatterBodyV1): void => {
    current = next;
  };
  return { ...view, runSectionFn, runExtractFn, sectionCall, extractCall, current: () => current, type, line,
    mirror };
};

describe('useDrafting: one section', () => {
  it('generates a preview and sends nothing until "Confirm and send", then sends exactly that body', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    expect(t.runSectionFn).not.toHaveBeenCalled();
    const preview = t.result.current.preview;
    expect(preview?.json).toBeTruthy();

    await act(async () => {
      void t.result.current.confirmSend();
    });
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    const firstCall = (t.runSectionFn.mock.calls as unknown as [Record<string, unknown>][])[0]?.[0];
    expect(firstCall).toMatchObject({ body: preview?.body, sectionId: 'facts' });
    await act(async () => {
      t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 });
    });
  });

  it('says what is missing when the verification is asked for before the facts have a basis, and previews it after', () => {
    const real = { ...core, buildSectionRequest } as DraftingCore;
    const facts = (basis: 'records' | null): MatterBodyV1 => sent({ sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 1, staleBecause: null, revisions: [{ ...revision(1, 'p1', 'The order came by post.'),
        paragraphs: [{ id: 'p1', text: 'The order came by post.', factIds: [], basis }] }] } } });
    const t = setup({ core: real, matter: facts(null) });
    act(() => t.result.current.generate('verification'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toMatch(/Choose a basis for each paragraph/);

    t.rerender({ matter: facts('records') });
    act(() => t.result.current.generate('verification'));
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.preview?.sectionId).toBe('verification');
  });

  it('names the reply paragraph that still lacks a basis when the rejoinder verification is pressed', () => {
    const matter = sent({
      docTypeId: 'writ_rejoinder_affidavit',
      sections: { rejoinder_preliminary: { sectionId: 'rejoinder_preliminary', status: 'approved',
        currentRev: 1, staleBecause: null, revisions: [{ ...revision(1, 'p1', 'Invented preliminary paragraph.'),
          paragraphs: [{ id: 'p1', text: 'Invented preliminary paragraph.', factIds: [], basis: null }] }] } },
    })
    const t = setup({ matter, docType: 'writ_rejoinder_affidavit' });
    act(() => t.result.current.generate('verification'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toContain('Reply to the preliminary submissions, paragraph 1');
    expect(t.result.current.error).toContain('Choose a basis for each paragraph');
  })

  it('names the para-wise paragraph by the number the paper prints in a shared numbering run', () => {
    const matter = sent({
      docTypeId: 'writ_rejoinder_affidavit',
      sections: {
        rejoinder_preliminary: { sectionId: 'rejoinder_preliminary', status: 'approved', currentRev: 1,
          staleBecause: null, revisions: [{ ...revision(1, 'p1', 'Invented preliminary paragraph.'),
            paragraphs: [{ id: 'p1', text: 'Invented preliminary paragraph.', factIds: [], basis: 'records' }] }] },
        rejoinder_para_wise: { sectionId: 'rejoinder_para_wise', status: 'approved', currentRev: 1,
          staleBecause: null, revisions: [{ ...revision(1, 'q1', 'Invented para-wise paragraph.'),
            paragraphs: [{ id: 'q1', text: 'Invented para-wise paragraph.', factIds: [], basis: null }] }] },
      },
    })
    const t = setup({ matter, docType: 'writ_rejoinder_affidavit' });
    act(() => t.result.current.generate('verification'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toContain('Para-wise reply to the counter affidavit, paragraph 2');
  })

  it('a cancel sends nothing and drops the preview', () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    act(() => t.result.current.cancelPreview());
    expect(t.result.current.preview).toBeNull();
    expect(t.runSectionFn).not.toHaveBeenCalled();
  });

  it('text typed while the section is being drafted survives, and only the new revision is added', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => {
      void t.result.current.confirmSend();
    });

    // The advocate types while the call is open.
    const typed = sent({ bareFacts: 'typed during the call' });
    await act(async () => {
      t.type(typed);
      t.rerender({ matter: typed });
    });

    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 1,
        matter: { ...sent(), questions: [q('q1', 'Who served the notice?')],
          sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [revision(1, 'p1', 'Drafted.')] } } } });
    });

    const after = t.current();
    expect(after.bareFacts).toBe('typed during the call');
    expect(after.sections.facts?.revisions[0]?.paragraphs[0]?.text).toBe('Drafted.');
    expect(after.questions.map((row) => row.id)).toEqual(['q1']);
    expect(t.result.current.error).toBeNull();
  });

  it('a matter that changed after the preview makes it out of date, and nothing is sent', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.previewOutOfDate).toBe(false);
    await act(async () => {
      t.rerender({ matter: sent({ bareFacts: 'changed after the preview' }) });
    });
    expect(t.result.current.previewOutOfDate).toBe(true);

    await act(async () => {
      void t.result.current.confirmSend();
    });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/changed after this preview/);
  });

  it('makes the preview again from the newest body when asked', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    const first = t.result.current.preview?.json;
    await act(async () => {
      t.rerender({ matter: sent({ bareFacts: 'changed' }) });
    });
    act(() => t.result.current.refreshPreview());
    expect(t.result.current.previewOutOfDate).toBe(false);
    expect(t.result.current.preview?.json).not.toBe(first);
  });

  it('drops the answer when the workspace was closed while the call ran', async () => {
    const controller = new AbortController();
    const t = setup({ signal: controller.signal });
    act(() => t.result.current.generate('facts'));
    await act(async () => {
      void t.result.current.confirmSend();
    });
    controller.abort();
    await act(async () => {
      t.sectionCall.resolve({ ok: true, matter: sent({ bareFacts: 'from the model' }), usage, addedQuestions: 0 });
    });
    expect(t.current().bareFacts).toBe('before the call');
    expect(t.result.current.error).toBeNull();
  });
});

describe('useDrafting: one call at a time (point 4)', () => {
  it('says why "Confirm and send" cannot run while the facts are being read, and sends nothing', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.extract(); });
    expect(t.result.current.extracting).toBe(true);
    expect(t.result.current.busyReason).toMatch(/facts are being read/);
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/facts are being read out of the order/);
    await act(async () => { t.extractCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
  });

  it('says why the facts cannot be read while a section is being drafted, and sends nothing', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => { void t.result.current.extract(); });
    expect(t.runExtractFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/A section is being drafted/);
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
  });
});

describe('useDrafting: a marked passage whose text is not in hand (point 5)', () => {
  const withPassages = (): MatterBodyV1 => sent({ authorities: [{
    authority: { id: 'a1', ikDocId: '4242', title: 'Invented Board v. Invented Clerk', citation: '(2001) 1 INV 1',
      court: 'Invented High Court', date: '2001-01-01', fetchedAt: AT },
    source: 'search', addedAt: AT, identity: 'found', passages: [{ id: 'ps1', start: 0, end: 10, sha256: '' }],
  } as MatterBodyV1['authorities'][number]] });

  it('leaves a changed passage out of the request and names the reason, with its count, for the preview', () => {
    const t = setup({ matter: withPassages(), passageState: () => 'changed' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted).toEqual([{ kind: 'changed', count: 1 }]);
  });

  it('says nothing when every marked passage is in the body', () => {
    const t = setup({ matter: withPassages(), passageText: () => 'a passage', passageState: () => 'available' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted).toBeNull();
  });

  it('gives each reason once when more than one passage is left out', () => {
    const two = withPassages();
    two.authorities[0]!.passages.push({ id: 'ps2', start: 20, end: 30, sha256: '' });
    const t = setup({ matter: two, passageState: (_a, p) => (p === 'ps1' ? 'changed' : 'unread') });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted).toEqual([{ kind: 'changed', count: 1 }, { kind: 'unread', count: 1 }]);
  });

  // Finding 2: the terms of use can forbid sending a passage the session has read, and the preview must say so.
  it('names a passage the terms do not allow to be sent, and says that is why', () => {
    // The resolver gives no text although the passage was read against its digest: only permission withholds it.
    const t = setup({ matter: withPassages(), passageText: () => null, passageState: () => 'available' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.json).not.toContain('a passage');
    expect(t.result.current.preview?.omitted).toEqual([{ kind: 'not_permitted', count: 1 }]);
  });

  it('says the same when the resolver names the refusal itself', () => {
    const t = setup({ matter: withPassages(), passageText: () => null, passageState: () => 'not_permitted' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted).toEqual([{ kind: 'not_permitted', count: 1 }]);
  });

  it('counts each reason apart when one passage is withheld by the terms and another changed', () => {
    const two = withPassages();
    two.authorities[0]!.passages.push({ id: 'ps2', start: 20, end: 30, sha256: '' });
    const t = setup({ matter: two, passageText: () => null,
      passageState: (_a, p) => (p === 'ps1' ? 'available' : 'changed') });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted).toEqual([{ kind: 'changed', count: 1 }, { kind: 'not_permitted', count: 1 }]);
  });

  it('does not count a passage whose text is in hand, whatever the state says', () => {
    const t = setup({ matter: withPassages(), passageText: () => 'a passage', passageState: () => 'not_permitted' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted).toBeNull();
  });
});

// Finding 6: the pending instruction belongs to the workspace, and a preview made from another one cannot be sent.
describe('useDrafting: the revision instruction (finding 6)', () => {
  it('holds the instruction for each section in the hook, so a change of tab or document keeps it', () => {
    const t = setup();
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    act(() => t.result.current.setInstruction('facts', 'Shorter'));
    // A change of tab or document moves the matter on, but not what the advocate is writing.
    act(() => { t.rerender({ matter: sent({ bareFacts: 'another document' }) }); });
    expect(t.result.current.instructions).toEqual({ grounds: 'Say the notice was posted', facts: 'Shorter' });
  });

  it('a changed instruction makes the preview out of date, and the old request is not sent', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    act(() => t.result.current.revise('grounds', 'Say the notice was posted'));
    expect(t.result.current.preview?.instruction).toBe('Say the notice was posted');

    act(() => t.result.current.setInstruction('grounds', 'Say the notice was delivered by hand'));
    expect(t.result.current.previewOutOfDate).toBe(true);

    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/changed after this preview/);
  });

  it('sends the same instruction when the box was not touched', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    expect(t.result.current.previewOutOfDate).toBe(false);
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
  });

  it('empties the box once the revision has been sent', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0,
        matter: { ...sent(), sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
          revisions: [revision(1, 'g1', 'The shorter ground.')] } } } });
    });
    expect(t.result.current.instructions.grounds).toBe('');
    expect(t.result.current.preview).toBeNull();
  });

  it('lets the same preview be sent again when the words are put back', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    act(() => t.result.current.revise('grounds', 'Say the notice was posted'));
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was delivered by hand'));
    expect(t.result.current.previewOutOfDate).toBe(true);
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    expect(t.result.current.previewOutOfDate).toBe(false);
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
  });

  it('ignores space around the words when it decides whether the preview is out of date', () => {
    const t = setup();
    act(() => t.result.current.revise('grounds', 'Shorter'));
    act(() => t.result.current.setInstruction('grounds', '   Shorter  '));
    expect(t.result.current.previewOutOfDate).toBe(false);
    act(() => t.result.current.setInstruction('grounds', ''));
    expect(t.result.current.previewOutOfDate).toBe(true);
  });

  it('leaves a Generate preview alone when words are typed in the box, since it sends none', () => {
    const t = setup();
    act(() => t.result.current.generate('grounds'));
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    expect(t.result.current.previewOutOfDate).toBe(false);
    expect(t.result.current.preview?.instruction).toBeNull();
  });

  it('keeps the words when the send failed, so the advocate can press again', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: false, code: 'network', message: 'The service is unavailable. Try again.', retryable: true });
    });
    expect(t.result.current.instructions.grounds).toBe('Shorter');
    // N5: the relay's own English is never shown. The code picks the advocate's words, in both languages.
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.fault?.code).toBe('network');
    expect(t.result.current.fault?.retryable).toBe(true);
  });

  // N5: Try again makes the preview once more and sends nothing. The paid call waits for Confirm and send.
  it('Try again after a refused send builds the preview again and sends nothing by itself', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: false, code: 'upstream_timeout', message: 'The service was too slow.', retryable: true });
    });
    expect(t.result.current.fault?.code).toBe('upstream_timeout');
    expect(t.result.current.preview).toBeNull();
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    act(() => t.result.current.retryFault());
    // The preview is back, the fault is gone, and nothing more was sent.
    expect(t.result.current.preview).not.toBeNull();
    expect(t.result.current.fault).toBeNull();
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
  });

  // N5: a refusal that cannot be helped by pressing again offers no button, and the words say who to ask.
  it('a call the app is not set up for offers no Try again and says who to ask', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: false, code: 'not_configured', message: 'Owner: set PROMPTS_JSON.', retryable: false });
    });
    expect(t.result.current.fault?.code).toBe('not_configured');
    expect(t.result.current.fault?.retryable).toBe(false);
    expect(t.result.current.fault?.counted).toBe('not_counted');
  });
});

// Finding 8: an answer with no usable paragraph changes nothing, and the advocate is told so.
describe('useDrafting: an empty answer (finding 8)', () => {
  it('keeps the revision in force and the questions, and says nothing was applied', async () => {
    const approved = { sectionId: 'grounds' as const, status: 'approved' as const, currentRev: 1, staleBecause: null,
      revisions: [revision(1, 'g1', 'The approved wording.')] };
    const t = setup({ matter: sent({ sections: { grounds: approved } }) });
    act(() => t.result.current.generate('grounds'));
    await act(async () => { void t.result.current.confirmSend(); });
    // What runSection returns when every paragraph was dropped: the same section, and the new questions.
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 1,
        matter: { ...sent({ sections: { grounds: approved } }), questions: [q('q1', 'Which fact supports it?')] } });
    });
    const after = t.current();
    expect(after.sections.grounds?.status).toBe('approved');
    expect(after.sections.grounds?.currentRev).toBe(1);
    expect(after.sections.grounds?.revisions.map((row) => row.paragraphs[0]?.text)).toEqual(['The approved wording.']);
    expect(after.questions.map((row) => row.id)).toEqual(['q1']);
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.status).toMatch(/as it was/);
  });
});

describe('useDrafting: extraction', () => {
  it('adds the new facts and questions and keeps what was typed while it ran', async () => {
    const t = setup();
    await act(async () => {
      void t.result.current.extract();
    });
    await act(async () => {
      t.type(sent({ bareFacts: 'typed during extraction' }));
      t.rerender({ matter: sent({ bareFacts: 'typed during extraction' }) });
    });
    await act(async () => {
      t.extractCall.resolve({ ok: true, usage, addedQuestions: 1,
        matter: { ...sent(), questions: [q('q1', 'When was the order served?')],
          facts: [{ id: 'f1', text: 'A fact from the order.', source: 'bare_facts', status: 'proposed', quote: null, createdAt: AT }] } });
    });
    const after = t.current();
    expect(after.bareFacts).toBe('typed during extraction');
    expect(after.facts.map((row) => row.id)).toEqual(['base', 'f1']);
    expect(after.questions.map((row) => row.id)).toEqual(['q1']);
  });
});

describe('useDrafting: what came of a call is said in words (D3)', () => {
  const fact = (id: string): Fact =>
    ({ id, text: `A fact ${id}.`, source: 'bare_facts', status: 'proposed', quote: null, createdAt: AT });
  const date = (id: string): ChronologyEntry =>
    ({ id, date: null, dateText: 'invented date', event: `An event ${id}.`, factIds: [], annexureId: null, quote: null,
      status: 'proposed' });

  const afterExtract = async (answer: MatterBodyV1) => {
    const t = setup();
    await act(async () => { void t.result.current.extract(); });
    await act(async () => { t.extractCall.resolve({ ok: true, matter: answer, usage, addedQuestions: 0 }); });
    return t;
  };

  it('counts the facts and the dates the answer brought, and names the tab to check them on', async () => {
    const t = await afterExtract(sent({ facts: [fact('f1'), fact('f2'), fact('f3')],
      chronology: [date('c1'), date('c2')] }));
    expect(t.result.current.status).toBe('3 facts and 2 dates were added. Open Check facts and dates to check them.');
  });

  it('counts only what is new when the matter holds facts and dates already', async () => {
    const before = sent({ facts: [fact('f1'), fact('f2')], chronology: [date('c1')] });
    const t = setup({ matter: before });
    await act(async () => { void t.result.current.extract(); });
    await act(async () => { t.extractCall.resolve({ ok: true, usage, addedQuestions: 0,
      matter: { ...before, facts: [...before.facts, fact('f3')], chronology: [...before.chronology, date('c2')] } }); });
    expect(t.result.current.status).toBe('1 fact and 1 date were added. Open Check facts and dates to check them.');
  });

  it('does not say drafted when the same words come back, and says so when the facts moved', async () => {
    const stored = { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
      revisions: [revision(1, 'p1', 'A drafted paragraph.')] };
    const answerOf = (text: string): MatterBodyV1 => ({ ...sent(), sections: { facts: { ...stored, currentRev: 2,
      revisions: [...stored.revisions, revision(2, 'p1', text)] } } });
    const run = async (text: string, meanwhile?: MatterBodyV1) => {
      const t = setup({ matter: sent({ sections: { facts: stored } }) });
      act(() => t.result.current.generate('facts'));
      await act(async () => { void t.result.current.confirmSend(); });
      if (meanwhile !== undefined) await act(async () => { t.type(meanwhile); });
      await act(async () => { t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0, matter: answerOf(text) }); });
      return t.result.current.status;
    };
    expect(await run('A drafted paragraph.')).toMatch(/^Nothing new came back/);
    expect(await run('Another paragraph.')).toBe('The section was drafted. Read it before you approve it.');
    expect(await run('Another paragraph.', sent({ facts: [fact('f9')], sections: { facts: stored } })))
      .toMatch(/changed meanwhile/);
  });

  it('says one fact in the singular', async () => {
    const t = await afterExtract(sent({ facts: [fact('f1')] }));
    expect(t.result.current.status).toBe('1 fact was added. Open Check facts and dates to check it.');
  });

  it('says dates alone, and dates with no facts, in words that fit', async () => {
    expect((await afterExtract(sent({ chronology: [date('c1')] }))).result.current.status)
      .toBe('1 date was added. Open Check facts and dates to check it.');
    expect((await afterExtract(sent({ chronology: [date('c1'), date('c2'), date('c3')] }))).result.current.status)
      .toBe('3 dates were added. Open Check facts and dates to check them.');
    expect((await afterExtract(sent({ facts: [fact('f1'), fact('f2')], chronology: [date('c1')] }))).result.current.status)
      .toBe('2 facts and 1 date were added. Open Check facts and dates to check them.');
  });

  it('says so when nothing new came, rather than staying silent', async () => {
    const t = await afterExtract(sent());
    expect(t.result.current.status).toBe('No new facts or dates were added. Open Check facts and dates to check the text.');
  });

  it('says a drafted section was drafted and is to be read before it is approved', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0,
        matter: { ...sent(), sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1,
          staleBecause: null, revisions: [revision(1, 'p1', 'A drafted paragraph.')] } } } });
    });
    expect(t.result.current.status).toBe('The section was drafted. Read it before you approve it.');
  });

  it('says so when a section answer holds no new revision', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => { t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0, matter: sent() }); });
    expect(t.result.current.status).toBe('Nothing new came back, so the section is as it was. Try Draft this section again.');
  });

  it('the next action takes the last result away, so an old one is never read as the newest', async () => {
    const t = await afterExtract(sent({ facts: [fact('f1')] }));
    expect(t.result.current.status).toMatch(/1 fact was added/);
    // A press of Generate is the next action: the old result is gone before the new one can come.
    await act(async () => { t.result.current.generate('facts'); });
    expect(t.result.current.status).toBeNull();
  });

  it('a failed call says why from its code and leaves no result behind', async () => {
    const t = setup();
    await act(async () => { void t.result.current.extract(); });
    await act(async () => { t.extractCall.resolve({ ok: false, code: 'network', message: 'The service is unavailable. Try again.', retryable: true }); });
    expect(t.result.current.error).toBeNull();
    expect(t.result.current.fault?.code).toBe('network');
    expect(t.result.current.status).toBeNull();
  });

  // Finding 1.2: Try again after a failed extraction opens the Preview again and sends nothing by itself, even when
  // text was added after the failure.
  it('Try again after a failed extraction sends nothing itself and asks for the Preview', async () => {
    const t = setup({ matter: sent({ bareFacts: 'The plot was sold in March.' }) });
    await act(async () => { void t.result.current.extract(); });
    await act(async () => {
      t.extractCall.resolve({ ok: false, code: 'upstream_timeout', message: 'The service was too slow.', retryable: true });
    });
    expect(t.result.current.fault?.code).toBe('upstream_timeout');
    expect(t.runExtractFn).toHaveBeenCalledTimes(1);
    const changed = sent({ bareFacts: 'The plot was sold in March. Client mobile '
      + ['98765', '43210'].join(' ') + ', Aadhaar ' + ['2345', '6789', '0123'].join(' ') + '.' });
    t.type(changed);
    t.rerender({ matter: changed });
    let asked: string | null = null;
    act(() => { asked = t.result.current.retryFault(); });
    expect(asked).toBe('preview');
    expect(t.result.current.fault).toBeNull();
    expect(t.runExtractFn).toHaveBeenCalledTimes(1);
  });
});

// Finding 3, second round: a reply belongs to the version that was sent, and the app says where it landed. The line
// is a name for a version, not for a draft: an answer asked for on one version must never be written into the other.
describe('useDrafting: the answer lands on the version it was asked for (finding 3)', () => {
  const ANSWER_TO_COPY = 'The answer was added to your conflict copy, because this draft now shows the other version.';
  const ANSWER_GONE = 'The draft changed to another version while this was written, so the answer was not added.';
  const draftedSection = () => ({ sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1,
    staleBecause: null, revisions: [revision(1, 'p1', 'Drafted.')] });
  const answerWith = (text = 'A paragraph from the model.'): MatterBodyV1 =>
    ({ ...sent(), questions: [q('q1', 'Who served the notice?')], sections: { facts: { ...draftedSection(),
      revisions: [revision(1, 'p1', text)] } } });

  it('reads the line when the request is sent and hands the answer to editLine with that line', async () => {
    const asked: string[] = [];
    let handed: ((current: MatterBodyV1) => MatterBodyV1) | null = null;
    const t = setup({ line: 'line-at-open', editLine: async (line, change) => {
      asked.push(line);
      handed = change;
      return 'copy';
    } });
    act(() => t.result.current.generate('facts'));
    // The line moves under the preview, while the answer is being written: the send reads it, not the preview.
    t.line.current = 'line-at-send';
    await act(async () => { void t.result.current.confirmSend(); });
    expect(asked).toEqual([]);
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: answerWith(), usage, addedQuestions: 1 }); });
    expect(asked).toEqual(['line-at-send']);
    // The change is pure: handed a body, it answers the body with the revision and the question, and leaves the
    // body it was given as it was.
    expect(handed).not.toBeNull();
    const before = sent();
    const written = (handed as unknown as (current: MatterBodyV1) => MatterBodyV1)(before);
    expect(written.sections.facts?.revisions.map((row) => row.paragraphs[0]?.text)).toEqual(['A paragraph from the model.']);
    expect(written.questions.map((row) => row.id)).toEqual(['q1']);
    expect(before.sections.facts).toBeUndefined();
    // And the app says where it went, in the words the copy's own reader can act on.
    expect(t.result.current.status).toBe(ANSWER_TO_COPY);
  });

  it('gives the same answer twice when the change is asked twice, so a later call can be trusted', async () => {
    let handed: ((current: MatterBodyV1) => MatterBodyV1) | null = null;
    const t = setup({ editLine: async (_line, change) => {
      handed = change;
      return 'gone';
    } });
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: answerWith(), usage, addedQuestions: 1 }); });
    const change = handed as unknown as (current: MatterBodyV1) => MatterBodyV1;
    expect(change(sent())).toEqual(change(sent()));
    expect(t.result.current.status).toBe(ANSWER_GONE);
  });

  it('says the answer was not added when the version it was asked for is gone, and keeps the words in the box',
    async () => {
      const t = setup({ editLine: async () => 'gone' });
      act(() => t.result.current.setInstruction('facts', 'Shorter'));
      act(() => t.result.current.revise('facts', 'Shorter'));
      await act(async () => { void t.result.current.confirmSend(); });
      await act(async () => { t.sectionCall.resolve({ ok: true, matter: answerWith(), usage, addedQuestions: 1 }); });
      expect(t.result.current.status).toBe(ANSWER_GONE);
      // Nothing was written anywhere, so the words have not been used and stay where the advocate left them.
      expect(t.result.current.instructions.facts).toBe('Shorter');
    });

  it('reads the result off the last call of the change, so a change made later is what is reported', async () => {
    let handed: ((current: MatterBodyV1) => MatterBodyV1) | null = null;
    const t = setup({ editLine: async (_line, change) => {
      handed = change;
      // The store applies the change to the version it holds, and then the version has already received it: the
      // second call adds nothing. What was really written is what the last call says.
      const already = change(sent());
      expect(change(already)).toEqual(already);
      return 'here';
    } });
    act(() => t.result.current.setInstruction('facts', 'Shorter'));
    act(() => t.result.current.revise('facts', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: answerWith(), usage, addedQuestions: 1 }); });
    expect(handed).not.toBeNull();
    expect(t.result.current.status).toMatch(/^Nothing new came back/);
    // No revision was written by the last call, so the words are still the advocate's to use.
    expect(t.result.current.instructions.facts).toBe('Shorter');
  });

  it('does not reach past editLine to the body on screen', async () => {
    // 'gone' means nothing was written: the screen keeps the words it had, and no revision appears in them.
    const t = setup({ editLine: async () => 'gone' });
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: answerWith(), usage, addedQuestions: 1 }); });
    expect(t.current().sections.facts).toBeUndefined();
    expect(t.current().questions).toEqual([]);
  });

  it('sends an extraction answer to the line too, and says where it went', async () => {
    const asked: string[] = [];
    const t = setup({ line: 'line-a', editLine: async (line, change) => {
      asked.push(line);
      expect(change(sent()).facts.map((row) => row.id)).toEqual(['base', 'f1']);
      return 'copy';
    } });
    await act(async () => { void t.result.current.extract(); });
    // The answer is handed over only when it comes back, and with the line that was read when the request went out.
    expect(asked).toEqual([]);
    await act(async () => { t.extractCall.resolve({ ok: true, usage, addedQuestions: 0,
      matter: { ...sent(), facts: [{ id: 'f1', text: 'A fact from the order.', source: 'bare_facts', status: 'proposed',
        quote: null, createdAt: AT }] } }); });
    expect(asked).toEqual(['line-a']);
    expect(t.result.current.status).toBe(ANSWER_TO_COPY);
    // The store kept the body it held (the setup fact alone): no new fact was added there.
    expect(t.current().facts.map((row) => row.id)).toEqual(['base']);
  });

  it('a newer line is read for the next answer, so each answer lands on the version it was asked for', async () => {
    const asked: string[] = [];
    const t = setup({ editLine: async (line) => {
      asked.push(line);
      return 'here';
    } });
    await act(async () => { void t.result.current.extract(); });
    await act(async () => { t.extractCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
    t.line.current = 'line-b';
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: answerWith(), usage, addedQuestions: 1 }); });
    expect(asked).toEqual(['line-1', 'line-b']);
  });
});

// Finding 4, second round: a body approved before a passage lost its permission must not be sent. The body is built
// once more at Confirm, from the matter and the passages as they are now, and any difference stops the send.
describe('useDrafting: the body is built again at Confirm (finding 4)', () => {
  const withPassages = (): MatterBodyV1 => sent({ authorities: [{
    authority: { id: 'a1', ikDocId: '4242', title: 'Invented Board v. Invented Clerk', citation: '(2001) 1 INV 1',
      court: 'Invented High Court', date: '2001-01-01', fetchedAt: AT },
    source: 'search', addedAt: AT, identity: 'found', passages: [{ id: 'ps1', start: 0, end: 10, sha256: '' }],
  } as MatterBodyV1['authorities'][number]] });

  it('sends nothing when a passage lost its permission after the preview, and says the preview is out of date', async () => {
    let allowed = true;
    const t = setup({ matter: withPassages(), passageText: () => (allowed ? 'a passage the model may read' : null),
      passageState: () => (allowed ? 'available' : 'not_permitted') });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.json).toContain('a passage the model may read');
    // The terms of use change while the advocate reads the preview.
    allowed = false;
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/changed after this preview/);
    expect(t.result.current.error).toMatch(/Make the preview again/);
    // The panel is told too, so the press it offers is "Make the preview again" and not "Cancel".
    expect(t.result.current.previewOutOfDate).toBe(true);
    expect(t.result.current.preview).not.toBeNull();
    // A press made again is a fresh body, and it can be sent.
    act(() => t.result.current.refreshPreview());
    expect(t.result.current.previewOutOfDate).toBe(false);
  });

  it('sends nothing when a passage text changed after the preview', async () => {
    let text = 'the words as they were when marked';
    const t = setup({ matter: withPassages(), passageText: () => text, passageState: () => 'available' });
    act(() => t.result.current.generate('facts'));
    text = 'the words as the judgment reads now';
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/changed after this preview/);
  });

  it('sends nothing when a name was added to the register after the preview', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    const withName = sent({ parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ] });
    await act(async () => { t.rerender({ matter: withName }); });
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/changed after this preview/);
  });

  it('sends the previewed bytes, byte for byte, when nothing changed', async () => {
    const t = setup({ matter: withPassages(), passageText: () => 'a passage the model may read',
      passageState: () => 'available' });
    act(() => t.result.current.generate('facts'));
    const shown = t.result.current.preview;
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    const call = (t.runSectionFn.mock.calls as unknown as [Record<string, unknown>][])[0]?.[0];
    expect(call?.body).toBe(shown?.body);
    expect((call?.body as { json: string }).json).toBe(shown?.json);
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
  });

  it('a matter that moved only in the instruction box is still refused', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('facts', 'Say it was posted'));
    act(() => t.result.current.revise('facts', 'Say it was posted'));
    act(() => t.result.current.setInstruction('facts', 'Say it was handed over'));
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    expect(t.result.current.error).toMatch(/changed after this preview/);
  });
});

// The other findings of the same review: the box the revision was typed in, and the words a made-again preview uses.
describe('useDrafting: the revision box and its words (other findings)', () => {
  const draftedSection = () => ({ sectionId: 'grounds' as const, status: 'drafted' as const, currentRev: 1,
    staleBecause: null, revisions: [revision(1, 'g1', 'The ground as first drafted.')] });

  it('keeps words typed while the answer was on its way, and does not clear the box under them', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    // The advocate starts the next instruction before the answer is back.
    act(() => t.result.current.setInstruction('grounds', 'Add the reply that was never sent'));
    await act(async () => {
      const withRevision = { ...sent({ sections: { grounds: { ...draftedSection(), currentRev: 2,
        revisions: [...draftedSection().revisions, revision(2, 'g2', 'The shorter ground.')] } } }) };
      t.sectionCall.resolve({ ok: true, matter: withRevision, usage, addedQuestions: 0 });
    });
    expect(t.current().sections.grounds?.currentRev).toBe(2);
    expect(t.result.current.instructions.grounds).toBe('Add the reply that was never sent');
  });

  it('clears the box when it still holds the instruction that was sent', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0, matter: { ...sent({ sections: { grounds: {
        ...draftedSection(), currentRev: 2, revisions: [...draftedSection().revisions, revision(2, 'g2', 'Shorter.')] } } }) } });
    });
    expect(t.result.current.instructions.grounds).toBe('');
  });

  it('makes the preview again from the words in the box, never from the older ones', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    act(() => t.result.current.revise('grounds', 'Say the notice was posted'));
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was handed over'));
    act(() => t.result.current.refreshPreview());
    expect(t.result.current.preview?.instruction).toBe('Say the notice was handed over');
    expect(t.result.current.preview?.json).toContain('Say the notice was handed over');
    expect(t.result.current.previewOutOfDate).toBe(false);
  });

  it('an empty box makes the preview again as a request with no instruction, not with the older words', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    act(() => t.result.current.revise('grounds', 'Say the notice was posted'));
    act(() => t.result.current.setInstruction('grounds', '   '));
    act(() => t.result.current.refreshPreview());
    expect(t.result.current.preview?.instruction).toBeNull();
    expect(t.result.current.preview?.json).not.toContain('Say the notice was posted');
  });

  it('says how many questions came back when only questions did, and says "Try again" after a revision', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 2, matter: { ...sent({ sections: { grounds: draftedSection() },
        questions: [q('q1', 'Which fact supports it?'), q('q2', 'When was it posted?')] }) } });
    });
    expect(t.result.current.status).toMatch(/as it was/);
    expect(t.result.current.status).toMatch(/2 questions were added/);
    expect(t.result.current.status).toMatch(/Try again\.$/);
    expect(t.result.current.status).not.toMatch(/Try Generate again/);
  });

  it('says one question in the singular', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 1, matter: { ...sent({ sections: { grounds: draftedSection() },
        questions: [q('q1', 'Which fact supports it?')] }) } });
    });
    expect(t.result.current.status).toMatch(/1 question was added/);
    expect(t.result.current.status).toMatch(/Try again\.$/);
  });

  it('a press of Generate leaves the words in the box alone, since it sent none of them', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('facts', 'Add the reply that was never sent'));
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => { t.sectionCall.resolve({ ok: true, usage, addedQuestions: 1,
      matter: { ...sent(), sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [revision(1, 'p1', 'A drafted paragraph.')] } } } }); });
    expect(t.current().sections.facts?.revisions).toHaveLength(1);
    expect(t.result.current.instructions.facts).toBe('Add the reply that was never sent');
  });

  it('sends the words the box holds after the preview was made again', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was posted'));
    act(() => t.result.current.revise('grounds', 'Say the notice was posted'));
    act(() => t.result.current.setInstruction('grounds', 'Say the notice was handed over'));
    act(() => t.result.current.refreshPreview());
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    const call = (t.runSectionFn.mock.calls as unknown as [Record<string, unknown>][])[0]?.[0];
    expect(call?.instruction).toBe('Say the notice was handed over');
    expect((call?.body as { json: string }).json).toContain('Say the notice was handed over');
    expect((call?.body as { json: string }).json).not.toContain('Say the notice was posted');
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
  });

  it('a box that holds the words with other spacing is cleared, as the same words were sent', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }) });
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    act(() => t.result.current.setInstruction('grounds', '  Shorter  '));
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0, matter: { ...sent({ sections: { grounds: {
        ...draftedSection(), currentRev: 2, revisions: [...draftedSection().revisions, revision(2, 'g2', 'Shorter.')] } } }) } });
    });
    expect(t.result.current.instructions.grounds).toBe('');
  });
});

// The neighbours of both findings, and the other direction: an ordinary flow must still work, and a store that fails
// outright must not leave the advocate without an answer.
describe('useDrafting: the neighbours of the two findings', () => {
  const draftedSection = () => ({ sectionId: 'grounds' as const, status: 'drafted' as const, currentRev: 1,
    staleBecause: null, revisions: [revision(1, 'g1', 'The ground as first drafted.')] });

  it('says the answer could not be added when the store refuses it, and keeps the words in the box', async () => {
    const t = setup({ matter: sent({ sections: { grounds: draftedSection() } }), editLine: async () => {
      throw new Error('the store is closed');
    } });
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 1, matter: { ...sent({ sections: { grounds: {
        ...draftedSection(), currentRev: 2, revisions: [...draftedSection().revisions, revision(2, 'g2', 'Shorter.')] } } }) } });
    });
    expect(t.result.current.error).toMatch(/could not be added to this draft/);
    expect(t.result.current.status).toBeNull();
    expect(t.current().sections.grounds?.currentRev).toBe(1);
    expect(t.result.current.instructions.grounds).toBe('Shorter');
  });

  it('says the same for a refused extraction, and adds no fact', async () => {
    const t = setup({ editLine: async () => {
      throw new Error('the store is closed');
    } });
    await act(async () => { void t.result.current.extract(); });
    await act(async () => { t.extractCall.resolve({ ok: true, usage, addedQuestions: 0,
      matter: { ...sent(), facts: [{ id: 'f1', text: 'A fact from the order.', source: 'bare_facts', status: 'proposed',
        quote: null, createdAt: AT }] } }); });
    expect(t.result.current.error).toMatch(/could not be added to this draft/);
    expect(t.current().facts.map((row) => row.id)).toEqual(['base']);
  });

  it('a preview refused for a withheld passage can be made again and then sent, without that passage', async () => {
    const withPassage = (): MatterBodyV1 => sent({ authorities: [{
      authority: { id: 'a1', ikDocId: '4242', title: 'Invented Board v. Invented Clerk', citation: '(2001) 1 INV 1',
        court: 'Invented High Court', date: '2001-01-01', fetchedAt: AT },
      source: 'search', addedAt: AT, identity: 'found', passages: [{ id: 'ps1', start: 0, end: 10, sha256: '' }],
    } as MatterBodyV1['authorities'][number]] });
    let allowed = true;
    const t = setup({ matter: withPassage(), passageText: () => (allowed ? 'a passage the model may read' : null),
      passageState: () => (allowed ? 'available' : 'not_permitted') });
    act(() => t.result.current.generate('facts'));
    allowed = false;
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).not.toHaveBeenCalled();
    // The preview is still there, and one made again from the passages as they are now leaves the passage out.
    expect(t.result.current.preview).not.toBeNull();
    act(() => t.result.current.refreshPreview());
    expect(t.result.current.previewOutOfDate).toBe(false);
    expect(t.result.current.preview?.json).not.toContain('a passage the model may read');
    expect(t.result.current.preview?.omitted).toEqual([{ kind: 'not_permitted', count: 1 }]);
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    const call = (t.runSectionFn.mock.calls as unknown as [Record<string, unknown>][])[0]?.[0];
    expect((call?.body as { json: string }).json).not.toContain('a passage the model may read');
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
  });
});

// Point 2: an answer that comes back after the advocate changed an input of that section in the same editor. The
// answer is stored on the body on screen, and it says it is out of date: the words on screen are the newest, the
// revision was made from older ones. A change the request never carried leaves it current.
describe('useDrafting: an input changed in this editor while the call ran', () => {
  const draftedFacts = (): MatterBodyV1['sections'] => ({ facts: { sectionId: 'facts', status: 'drafted' as const,
    currentRev: 1, staleBecause: null, revisions: [revision(1, 'a1', 'A paragraph from the model.')] } });

  it('stores the answer and marks it out of date when a relief typed meanwhile moved an input of the request',
    async () => {
      const t = setup();
      act(() => t.result.current.generate('facts'));
      await act(async () => { void t.result.current.confirmSend(); });
      // Typed in this editor while the call is open: the relief the request carried.
      t.type(sent({ reliefSought: 'a stay of the order' }));
      await act(async () => {
        t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0, matter: { ...sent(), sections: draftedFacts() } });
      });
      // Stored: the revision is on the body on screen, and the typed relief is still there beside it.
      expect(t.current().reliefSought).toBe('a stay of the order');
      expect(t.current().sections.facts?.revisions.map((row) => row.paragraphs[0]?.text))
        .toEqual(['A paragraph from the model.']);
      // And it is marked, with the reason, so it is never read as the current wording.
      expect(t.current().sections.facts?.status).toBe('stale');
      expect(t.current().sections.facts?.staleBecause).toBe('what this section was drafted from changed while it was drafted');
      expect(t.result.current.status).toBe('The section was drafted, but what it was drafted from changed meanwhile. Check it, or draft it again.');
    });

  it('leaves the answer current when the words typed meanwhile are not in the request at all', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    // The bare facts are typed here, and no section request carries them.
    t.type(sent({ bareFacts: 'typed while the call ran' }));
    await act(async () => {
      t.sectionCall.resolve({ ok: true, usage, addedQuestions: 0, matter: { ...sent(), sections: draftedFacts() } });
    });
    expect(t.current().bareFacts).toBe('typed while the call ran');
    expect(t.current().sections.facts?.status).toBe('drafted');
    expect(t.current().sections.facts?.staleBecause).toBeNull();
    expect(t.result.current.status).toBe('The section was drafted. Read it before you approve it.');
  });
});

describe('a draft of a document type after version 1', () => {
  const notice = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => sent({ docTypeId: 'notice_tpa_106', ...over });

  it("builds the request of its own type: its docType, its section key and the context its definition allows", () => {
    const t = setup({ matter: notice({ sections: { notice_subject: { sectionId: 'notice_subject', status: 'drafted',
      currentRev: 1, staleBecause: null, revisions: [revision(1, 'p1', 'The tenancy is invented.')] } } }) });
    // The key of a document type's own section: the hook takes any section the definition holds, though the type of
    // its argument names the version 1 set.
    act(() => t.result.current.generate('notice_body' as ModelSectionId));
    const preview = t.result.current.preview;
    expect(preview).not.toBeNull();
    const body = JSON.parse(preview!.json) as Record<string, unknown>;
    expect(body).toMatchObject({ task: 'draft_section', docType: 'notice_tpa_106', sectionId: 'notice_body' });
    expect(body.context).toEqual([{ sectionId: 'notice_subject',
      paragraphs: [{ id: 'p1', text: 'The tenancy is invented.', factIds: [], basis: null }] }]);
    // The body the producer builds still holds the real name: masking is buildOutgoing's job, once, on the way out.
    expect((body.matter as { parties: { name: string }[] }).parties[0]?.name).toBe('Zorvan Quillfeather');
  });

  it('a revision of its own type carries the current section and the instruction', () => {
    const t = setup({ matter: notice({ sections: { notice_subject: { sectionId: 'notice_subject', status: 'drafted',
      currentRev: 1, staleBecause: null, revisions: [revision(1, 'p1', 'The tenancy is invented.')] } } }) });
    act(() => t.result.current.revise('notice_subject' as ModelSectionId, 'Shorten it.'));
    const body = JSON.parse(t.result.current.preview!.json) as Record<string, unknown>;
    expect(body.task).toBe('revise_section');
    expect(body.instruction).toBe('Shorten it.');
    expect(body.current).toEqual({ sectionId: 'notice_subject',
      paragraphs: [{ id: 'p1', text: 'The tenancy is invented.', factIds: [], basis: null }] });
  });

  it('is sent on Confirm, byte for byte as it was shown', async () => {
    const t = setup({ matter: notice() });
    act(() => t.result.current.generate('notice_subject' as ModelSectionId));
    const shown = t.result.current.preview!.json;
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.result.current.error).toBeNull();
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    const call = (t.runSectionFn.mock.calls as unknown as [{ body: { json: string } }][])[0]?.[0];
    expect(call?.body.json).toBe(shown);
  });

  it('a section its definition does not hold is refused in plain words and nothing is sent', () => {
    const t = setup({ matter: notice() });
    act(() => t.result.current.generate('synopsis'));
    expect(t.result.current.preview).toBeNull();
    expect(t.result.current.error).toContain('unknown section');
    expect(t.runSectionFn).not.toHaveBeenCalled();
  });

  it('the type DraftMeta names decides the request, even where the matter carries another', () => {
    const t = setup({ matter: sent({ docTypeId: 'petition' }), docType: 'notice_tpa_106' });
    act(() => t.result.current.generate('notice_subject' as ModelSectionId));
    const body = JSON.parse(t.result.current.preview!.json) as Record<string, unknown>;
    expect(body.docType).toBe('notice_tpa_106');
    expect(body.sectionId).toBe('notice_subject');
  });

  it('a version 1 matter keeps the version 1 builder: its request carries no docType at all', () => {
    const t = setup({ matter: sent() });
    act(() => t.result.current.generate('facts'));
    const body = JSON.parse(t.result.current.preview!.json) as Record<string, unknown>;
    expect(body).not.toHaveProperty('docType');
    expect(body).toMatchObject({ sectionId: 'facts', instruction: null });
  });
});

// GX2: a drafted section cut at the output limit is told in its own words, with the Try again button.
describe('useDrafting: a section cut at the output limit', () => {
  it('shows the cut-off fault, not a general bad answer, and Try again rebuilds the preview without sending', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: false, code: 'invalid_output', retryable: false,
        message: 'The answer stopped before its end, so it was not used. Your section is as it was. Draft it again, or ask for a shorter section' });
    });
    expect(t.result.current.fault?.code).toBe('truncated');
    expect(t.result.current.fault?.faultClass).toBe('cut_off');
    expect(t.result.current.preview).toBeNull();
    act(() => t.result.current.retryFault());
    expect(t.result.current.preview).not.toBeNull();
    expect(t.result.current.fault).toBeNull();
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
  });

  it('facts read cut at the output limit show the cut-off fault, not a general bad answer', async () => {
    const t = setup();
    await act(async () => { void t.result.current.extract(); });
    await act(async () => {
      t.extractCall.resolve({ ok: false, code: 'invalid_output', retryable: false,
        message: 'The answer stopped before its end, so no facts or dates were read. Try again, or paste a shorter order.' });
    });
    expect(t.result.current.fault?.code).toBe('extract_cut_off');
    // M4: the facts cut-off keeps the cut_off class so Try again is still offered, in its own words, not a section's.
    expect(t.result.current.fault?.faultClass).toBe('cut_off');
    expect(t.result.current.fault?.keys.happened).toBe('relay_fault.model.cut_off_facts.happened');
  });

  it('an unreadable answer that is not cut keeps the general bad-answer fault', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: false, code: 'invalid_output', retryable: false,
        message: 'The model answer is not a section this app can read' });
    });
    expect(t.result.current.fault?.code).toBe('invalid_output');
    expect(t.result.current.fault?.faultClass).toBe('bad_answer');
  });

  it('L3: a pre-send refusal for want of a confirmed fact shows the plain fact-first line and no fault', async () => {
    // Decision: nothing was sent, so the refusal must never read as an answer that came back and may have counted.
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: false, code: 'invalid_output', retryable: false,
        message: 'Confirm at least one fact in the Brief step "Check facts and dates" first.' });
    });
    expect(t.result.current.fault).toBeNull();
    expect(t.result.current.error).toBe('Confirm at least one fact in the Brief step "Check facts and dates" first.');
  });
});

describe('useDrafting: a second section while the first is being drafted', () => {
  it('says beside "Confirm and send" that a section is being drafted, and clears it when that ends', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    await act(async () => { void t.result.current.confirmSend(); });
    act(() => t.result.current.generate('grounds'));
    const said = /A section is being drafted\. Wait for that to finish, then send this section\./;
    expect(t.result.current.busyReason).toMatch(said);
    await act(async () => { void t.result.current.confirmSend(); });
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    expect(t.result.current.error).toMatch(said);
    await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
    expect(t.result.current.busyReason).toBeNull();
    expect(t.result.current.error).toBeNull();
  });
});

// A preview made on one day in India and confirmed on a later day is out of date: nothing is sent, and a fresh
// preview is shown for the new day with the usual message. A confirm later the same day sends the fixed day.
describe('useDrafting: a preview confirmed on a later Indian day', () => {
  it('sends nothing after midnight in India, shows a fresh preview for the new day and the usual message', async () => {
    const clock = vi.spyOn(Date, 'now');
    try {
      clock.mockReturnValue(Date.parse('2026-12-29T18:20:00.000Z')); // 23:50 IST, 29 December
      const t = setup();
      act(() => t.result.current.generate('facts'));
      const first = t.result.current.preview;
      expect(JSON.parse(first?.json ?? '{}').today).toBe('2026-12-29');
      clock.mockReturnValue(Date.parse('2026-12-31T06:00:00.000Z')); // 11:30 IST, 31 December
      await act(async () => { void t.result.current.confirmSend(); });
      expect(t.runSectionFn).not.toHaveBeenCalled();
      expect(t.result.current.error).toMatch(/changed after this preview/);
      const fresh = t.result.current.preview;
      expect(fresh).not.toBeNull();
      expect(fresh?.json).not.toBe(first?.json);
      expect(JSON.parse(fresh?.json ?? '{}').today).toBe('2026-12-31');
      expect(t.result.current.previewOutOfDate).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });

  it('sends the day fixed when the preview was made when Confirm comes later the same Indian day', async () => {
    const clock = vi.spyOn(Date, 'now');
    try {
      clock.mockReturnValue(Date.parse('2026-12-29T18:20:00.000Z')); // 23:50 IST, 29 December
      const t = setup();
      act(() => t.result.current.generate('facts'));
      clock.mockReturnValue(Date.parse('2026-12-29T18:25:00.000Z')); // 23:55 IST, same day
      await act(async () => { void t.result.current.confirmSend(); });
      expect(t.runSectionFn).toHaveBeenCalledTimes(1);
      const call = (t.runSectionFn.mock.calls as unknown as [Record<string, unknown>][])[0]?.[0];
      expect((call?.request as { today?: string }).today).toBe('2026-12-29');
      await act(async () => { t.sectionCall.resolve({ ok: true, matter: sent(), usage, addedQuestions: 0 }); });
    } finally {
      clock.mockRestore();
    }
  });
});
