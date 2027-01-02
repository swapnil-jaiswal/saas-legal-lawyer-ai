// The full final Word check opened inside the tools panel: the wiring of its props, the draft key and the draft
// document it is set beside. The plumbing modules are stood in for, so the case itself is what is checked. Every
// name and number is invented.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1, Paragraph } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { parseCourtTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { translate } from '@arzi/core/i18n';
import type { PackageParts, WordCompare, WordItem } from '@arzi/core/wordFull/types';
import type { RunExport } from '../contract45';
import type { FullCheckOutcome } from '../features/finalWord/fullCheckTypes';
import { createExportDeps } from './exportDeps';
import { UiLangProvider } from '../i18n/language';
import { DraftToolPanel } from './DraftTools';

const mocks = vi.hoisted(() => ({
  readEditedPackage: vi.fn(),
  readDraftPackage: vi.fn(),
  runFullCheck: vi.fn(),
  sinceDownload: vi.fn(),
  downloadKey: vi.fn((_title: string, _document: string) => 'record-key'),
}));

vi.mock('../features/finalWord/packages', () => ({
  readEditedPackage: mocks.readEditedPackage,
  readDraftPackage: mocks.readDraftPackage,
}));
vi.mock('../features/finalWord/fullCheck', () => ({ runFullCheck: mocks.runFullCheck }));
vi.mock('../features/finalWord/downloadRecord', () => ({
  sinceDownload: mocks.sinceDownload,
  downloadKey: mocks.downloadKey,
}));

const NOW = '2030-12-12T10:00:00.000Z';
const parsed = parseCourtTemplate(COURT_TEMPLATE_DATA[0]);
if (!parsed.ok) throw new Error('template');
const TEMPLATE = parsed.template;
const matter = (amount: string): MatterBodyV1 => ({ ...emptyMatter(), sections: { facts: {
  sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
    { id: 'f1', text: 'The shop stands in an invented lane.', factIds: [], basis: 'records' },
    { id: 'f2', text: `The fee paid was ${amount}.`, factIds: [], basis: 'records' },
  ].map((p): Paragraph => ({ ...p, factIds: [], basis: 'records' })) }] } } });
const unconfirmed = unconfirmedPaths(TEMPLATE);
const inputFor = (m: MatterBodyV1): Parameters<RunExport>[0] => {
  let n = 0;
  return {
    gateInput: { matter: m, template: TEMPLATE, unconfirmed, citationGate: { allowed: false, blocking: [], unlisted: 1 },
      annexures: { items: [], complete: true }, importPending: true, defects: [] },
    fileName: 'invented.docx',
    build: { matter: m, document: 'petition', template: TEMPLATE, usedFallback: false, unconfirmed, paperSize: 'legal',
      title: 'Invented writ', labels: new Map([['f1', '1'], ['f2', '2']]),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: NOW, newId: () => `n${(n += 1)}` },
  };
};
const steps = (): Parameters<RunExport>[1] =>
  createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined });
const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const DRAFT_PARTS: PackageParts = new Map([['word/document.xml', null]]);
const FILE_PARTS: PackageParts = new Map([['word/document.xml', null], ['word/header1.xml', null]]);
const changedItem: WordItem = {
  index: 0,
  kind: 'changed',
  part: 'body',
  paragraph: { draft: 2, file: 2 },
  draft: [{ kind: 'text', text: 'old fee' }],
  file: [{ kind: 'text', text: 'new fee' }],
  marks: [],
};
const result = (items: WordItem[]): WordCompare => ({
  state: items.length === 0 ? 'none' : 'differences',
  items,
  parts: [],
  couldNot: [],
  matchPercent: 100,
  unlike: false,
  notes: { numberedParagraphs: 0, oldFonts: [], unusedParts: [], counts: [], notText: [], calculatedFields: 0 },
});
const outcome = (items: WordItem[]): FullCheckOutcome => ({ kind: 'result', result: result(items), ms: 2 });

const view = (m: MatterBodyV1, over: { document?: 'petition' | 'stay'; draftInput?: null;
  documentLabel?: string; draftId?: string } = {}) => (
  <UiLangProvider value="en">
    <DraftToolPanel t={t} tool="final_word" matter={m} title="Invented writ" court="Invented Court" nextDate={null}
      orderNote="" annexureLabelOf={(k) => `Annexure ${k}`}
      draftInput={() => (over.draftInput === null ? null : inputFor(m))} steps={steps()}
      {...(over.document === undefined ? {} : { document: over.document })}
      {...(over.documentLabel === undefined ? {} : { documentLabel: over.documentLabel })}
      {...(over.draftId === undefined ? {} : { draftId: over.draftId })}
      savePdf={vi.fn()} onFieldValues={vi.fn()} onClose={vi.fn()} />
  </UiLangProvider>
);

const choose = (file = new File(['x'], 'edited.docx')): void => {
  fireEvent.change(screen.getByLabelText('Word file (.docx)'), { target: { files: [file] } });
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('the final Word check in the tools panel', () => {
  it('hands readFile, readDraft, sinceDownload, run, comparedWith and the draft key to the panel', async () => {
    mocks.readEditedPackage.mockResolvedValue({ parts: FILE_PARTS });
    mocks.readDraftPackage.mockResolvedValue({ parts: DRAFT_PARTS });
    mocks.sinceDownload.mockResolvedValue({ kind: 'same', at: NOW });
    mocks.runFullCheck.mockResolvedValue(outcome([changedItem]));
    const m = matter('Rs. 5,000/-');
    render(view(m, { document: 'stay', documentLabel: 'Stay application', draftId: 'draft-7' }));
    expect(screen.getByText(/set beside the draft document “Stay application”/)).toBeInTheDocument();
    const file = new File(['x'], 'edited.docx');
    choose(file);
    expect(await screen.findByText('1 differences, 0 of them small (spaces or quote marks)')).toBeInTheDocument();
    expect(mocks.readEditedPackage).toHaveBeenCalledWith(file);
    expect(mocks.readDraftPackage).toHaveBeenCalledTimes(1);
    const [passedInput, passedSteps] = mocks.readDraftPackage.mock.calls[0]!;
    expect(passedInput.build.matter).toBe(m);
    expect(passedInput.fileName).toBe('invented.docx');
    expect(passedSteps).toBeInstanceOf(Object);
    expect(mocks.downloadKey).toHaveBeenCalledWith('draft-7', 'stay');
    expect(mocks.sinceDownload).toHaveBeenCalledWith('record-key', DRAFT_PARTS);
    expect(mocks.runFullCheck).toHaveBeenCalledTimes(1);
    expect(mocks.runFullCheck.mock.calls[0]![0]).toBe(DRAFT_PARTS);
    expect(mocks.runFullCheck.mock.calls[0]![1]).toBe(FILE_PARTS);
    expect(mocks.runFullCheck.mock.calls[0]![2].signal).toBeInstanceOf(AbortSignal);
  });

  it('uses the open document id in the record key when no other document is named', async () => {
    mocks.readEditedPackage.mockResolvedValue({ parts: FILE_PARTS });
    mocks.readDraftPackage.mockResolvedValue({ parts: DRAFT_PARTS });
    mocks.sinceDownload.mockResolvedValue({ kind: 'same', at: NOW });
    mocks.runFullCheck.mockResolvedValue(outcome([]));
    const m = matter('Rs. 5,000/-');
    render(view(m, { document: 'petition', draftId: 'draft-7' }));
    choose();
    expect(await screen.findByText(/No differences/)).toBeInTheDocument();
    expect(mocks.downloadKey).toHaveBeenCalledWith('draft-7', 'petition');
  });

  it('says it has no record, and reads none, when the draft id is not given: a title can name two drafts', async () => {
    mocks.readEditedPackage.mockResolvedValue({ parts: FILE_PARTS });
    mocks.readDraftPackage.mockResolvedValue({ parts: DRAFT_PARTS });
    mocks.runFullCheck.mockResolvedValue(outcome([]));
    render(view(matter('Rs. 5,000/-'), { document: 'petition' }));
    choose();
    expect(await screen.findByText(/has no record of a download since this page was opened/)).toBeInTheDocument();
    expect(mocks.downloadKey).not.toHaveBeenCalled();
    expect(mocks.sinceDownload).not.toHaveBeenCalled();
  });

  it('says the draft has no template without writing its file when draftInput is null', async () => {
    mocks.readEditedPackage.mockResolvedValue({ parts: FILE_PARTS });
    render(view(matter('Rs. 5,000/-'), { draftInput: null }));
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This draft has no valid court template, so its own file cannot be prepared to compare with.');
    expect(mocks.readDraftPackage).not.toHaveBeenCalled();
    expect(mocks.runFullCheck).not.toHaveBeenCalled();
  });

  it('keeps the result on a redraw that changes nothing, and clears it when the draft text really changes', async () => {
    mocks.readEditedPackage.mockResolvedValue({ parts: FILE_PARTS });
    mocks.readDraftPackage.mockResolvedValue({ parts: DRAFT_PARTS });
    mocks.sinceDownload.mockResolvedValue({ kind: 'same', at: NOW });
    mocks.runFullCheck.mockResolvedValue(outcome([changedItem]));
    const m = matter('Rs. 5,000/-');
    const { rerender } = render(view(m));
    choose();
    const host = screen.getByTestId('draft-tool');
    await waitFor(() => expect(host).toHaveTextContent('old fee'), { timeout: 10_000 });
    expect(host).toHaveTextContent('new fee');

    // A redraw that changes nothing: the panel makes its props anew, but the draft is the same object.
    rerender(view(m));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(screen.getByTestId('draft-tool')).toHaveTextContent('new fee');
    expect(screen.getByTestId('draft-tool')).not.toHaveTextContent('The draft changed');

    // A real change of the draft text clears the result and asks to check again, without writing the file again.
    rerender(view(matter('Rs. 6,000/-')));
    await waitFor(() => {
      expect(screen.getByTestId('draft-tool')).not.toHaveTextContent('new fee');
      expect(screen.getByTestId('draft-tool')).toHaveTextContent('The draft changed. Check the file again.');
    });
  });

  it('reads the draft and runs the check once, whatever redraws happen while the result stays', async () => {
    mocks.readEditedPackage.mockResolvedValue({ parts: FILE_PARTS });
    mocks.readDraftPackage.mockResolvedValue({ parts: DRAFT_PARTS });
    mocks.sinceDownload.mockResolvedValue({ kind: 'same', at: NOW });
    mocks.runFullCheck.mockResolvedValue(outcome([changedItem]));
    const m = matter('Rs. 5,000/-');
    const { rerender } = render(view(m));
    choose();
    await screen.findByRole('list');
    const reads = mocks.readDraftPackage.mock.calls.length;
    const runs = mocks.runFullCheck.mock.calls.length;
    rerender(view(m));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(mocks.readDraftPackage.mock.calls.length).toBe(reads);
    expect(mocks.runFullCheck.mock.calls.length).toBe(runs);
  });
});
