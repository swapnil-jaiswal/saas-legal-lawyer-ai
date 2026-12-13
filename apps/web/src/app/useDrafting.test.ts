// The drafting hook holds down two rules: a model answer adds to the newest body and never replaces it, and nothing
// is sent before the advocate has seen the exact body. Controlled promises stand in for the calls, so no timer is
// involved: the test types while the promise is still open.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ChronologyEntry, Fact, MatterBodyV1, Question } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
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
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const revision = (rev: number, id: string, text: string) => ({ rev, createdAt: AT, paragraphs: [{ id, text, factIds: [], basis: null }],
  instruction: null, model: null, promptVersion: null });

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { matterId: string; requestId: string; sectionId: string; instruction: string | null }) =>
    ({ matterId: i.matterId, requestId: i.requestId, sectionId: i.sectionId, instruction: i.instruction }),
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

const setup = (o: { matter?: MatterBodyV1; signal?: AbortSignal;
  passageText?: (authorityId: string, passageId: string) => string | null;
  passageState?: NonNullable<DraftingOptions['passageState']> } = {}) => {
  const sectionCall = deferred<DraftingResult>();
  const extractCall = deferred<DraftingResult>();
  const runSectionFn = vi.fn(() => sectionCall.promise);
  const runExtractFn = vi.fn(() => extractCall.promise);
  let current = o.matter ?? sent();
  let n = 0;
  const editWith = (change: (m: MatterBodyV1) => MatterBodyV1): void => {
    current = change(current);
  };
  const options = (matter: MatterBodyV1): DraftingOptions => ({
    matterId: 'd1', matter, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn, core,
    client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: o.passageText ?? (() => null), passageState: o.passageState, editWith, signal: o.signal,
  });
  const view = renderHook(({ matter }: { matter: MatterBodyV1 }) => useDrafting(options(matter)),
    { initialProps: { matter: o.matter ?? sent() } });
  // The mirror of what the editor holds: a typed change lands here, as autosave.edit would put it on screen.
  const type = (next: MatterBodyV1): void => {
    current = next;
  };
  return { ...view, runSectionFn, runExtractFn, sectionCall, extractCall, current: () => current, editWith, type };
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

  it('leaves a changed passage out of the request and says so in the preview', () => {
    const t = setup({ matter: withPassages(), passageState: () => 'changed' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted)
      .toBe('1 marked passage is not included because its text changed after it was marked.');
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
    expect(t.result.current.preview?.omitted).toBe('1 marked passage is not included because its text changed after it was marked. '
      + '1 marked passage is not included because it has not been read in this session. Open the Authorities tab to read it.');
  });

  // Finding 2: the terms of use can forbid sending a passage the session has read, and the preview must say so.
  it('names a passage the terms do not allow to be sent, and says that is why', () => {
    // The resolver gives no text although the passage was read against its digest: only permission withholds it.
    const t = setup({ matter: withPassages(), passageText: () => null, passageState: () => 'available' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.json).not.toContain('a passage');
    expect(t.result.current.preview?.omitted)
      .toBe('1 marked passage is not included because the terms of use do not allow its text to be sent to a model.');
  });

  it('says the same when the resolver names the refusal itself', () => {
    const t = setup({ matter: withPassages(), passageText: () => null, passageState: () => 'not_permitted' });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted)
      .toBe('1 marked passage is not included because the terms of use do not allow its text to be sent to a model.');
  });

  it('counts each reason apart when one passage is withheld by the terms and another changed', () => {
    const two = withPassages();
    two.authorities[0]!.passages.push({ id: 'ps2', start: 20, end: 30, sha256: '' });
    const t = setup({ matter: two, passageText: () => null,
      passageState: (_a, p) => (p === 'ps1' ? 'available' : 'changed') });
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.omitted).toBe('1 marked passage is not included because its text changed after it was marked. '
      + '1 marked passage is not included because the terms of use do not allow its text to be sent to a model.');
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
    expect(t.result.current.error).toMatch(/unavailable/);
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
    expect(after.facts.map((row) => row.id)).toEqual(['f1']);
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
    expect(t.result.current.status).toBe('3 facts and 2 dates were added. Open the Entry tab to check them.');
  });

  it('counts only what is new when the matter holds facts and dates already', async () => {
    const before = sent({ facts: [fact('f1'), fact('f2')], chronology: [date('c1')] });
    const t = setup({ matter: before });
    await act(async () => { void t.result.current.extract(); });
    await act(async () => { t.extractCall.resolve({ ok: true, usage, addedQuestions: 0,
      matter: { ...before, facts: [...before.facts, fact('f3')], chronology: [...before.chronology, date('c2')] } }); });
    expect(t.result.current.status).toBe('1 fact and 1 date were added. Open the Entry tab to check them.');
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
    expect(t.result.current.status).toBe('1 fact was added. Open the Entry tab to check it.');
  });

  it('says dates alone, and dates with no facts, in words that fit', async () => {
    expect((await afterExtract(sent({ chronology: [date('c1')] }))).result.current.status)
      .toBe('1 date was added. Open the Entry tab to check it.');
    expect((await afterExtract(sent({ chronology: [date('c1'), date('c2'), date('c3')] }))).result.current.status)
      .toBe('3 dates were added. Open the Entry tab to check them.');
    expect((await afterExtract(sent({ facts: [fact('f1'), fact('f2')], chronology: [date('c1')] }))).result.current.status)
      .toBe('2 facts and 1 date were added. Open the Entry tab to check them.');
  });

  it('says so when nothing new came, rather than staying silent', async () => {
    const t = await afterExtract(sent());
    expect(t.result.current.status).toBe('No new facts or dates were added. Open the Entry tab to check the text.');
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
    expect(t.result.current.status).toBe('Nothing new came back, so the section is as it was. Try Generate again.');
  });

  it('the next action takes the last result away, so an old one is never read as the newest', async () => {
    const t = await afterExtract(sent({ facts: [fact('f1')] }));
    expect(t.result.current.status).toMatch(/1 fact was added/);
    // A press of Generate is the next action: the old result is gone before the new one can come.
    await act(async () => { t.result.current.generate('facts'); });
    expect(t.result.current.status).toBeNull();
  });

  it('a failed call says the error and leaves no result behind', async () => {
    const t = setup();
    await act(async () => { void t.result.current.extract(); });
    await act(async () => { t.extractCall.resolve({ ok: false, code: 'network', message: 'The service is unavailable. Try again.', retryable: true }); });
    expect(t.result.current.error).toMatch(/unavailable/);
    expect(t.result.current.status).toBeNull();
  });
});
