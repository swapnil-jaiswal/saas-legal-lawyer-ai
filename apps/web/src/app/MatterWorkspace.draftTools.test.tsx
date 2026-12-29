// The three small tools in the menu of an open draft (hearing sheet, final Word check, client questions). With their
// switches off nothing of them is drawn. Switched on, each opens on the page, closes the menu and reads the draft as it
// stands; the Word check reads it through the real file writer. Every name and number is invented.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { parseCourtTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { runExport } from '../export/runExport';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { readDraftTools } from './DraftTools';
import type { DraftTool } from './DraftTools';
import { createExportDeps } from './exportDeps';
import { MatterWorkspace } from './MatterWorkspace';

vi.setConfig({ testTimeout: 20_000 });
afterEach(cleanup);

const ALL: readonly DraftTool[] = ['hearing_sheet', 'final_word', 'client_questions'];
const NAMES = ['Hearing sheet', 'Check my final Word file', 'Questions for my client'];

const matter = (amount: string): MatterBodyV1 => ({ ...emptyMatter(),
  questions: [{ id: 'q1', sectionId: 'facts', text: 'On which date was the shop sealed?', status: 'open', answer: null, origin: 'model',
    factKey: null, createdAt: NOW, answeredAt: null }],
  diary: [{ id: 'e1', hearingDate: '2026-11-02', courtOrJudge: '', toDo: '', orderNote: 'Time to file a reply.', nextDate: '2027-01-15',
    createdAt: NOW, updatedAt: NOW, removedAt: null }],
  sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
      { id: 'f1', text: 'The shop stands in an invented lane.', factIds: [], basis: 'records' },
      { id: 'f2', text: `The fee paid was ${amount}.`, factIds: [], basis: 'records' }] }] } } });

/** A real Word file of the same paper, with another amount in it. */
const editedFile = async (): Promise<File> => {
  const parsed = parseCourtTemplate(COURT_TEMPLATE_DATA[0]);
  if (!parsed.ok) throw new Error('template');
  const { template } = parsed;
  const unconfirmed = unconfirmedPaths(template);
  const paper = matter('Rs. 7,000/-');
  let bytes: Uint8Array | null = null;
  let n = 0;
  await runExport({ fileName: 'edited.docx',
    gateInput: { matter: paper, template, unconfirmed, citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [] },
    build: { matter: paper, document: 'petition', template, usedFallback: false, unconfirmed, paperSize: 'A4', title: 'Invented writ',
      labels: new Map([['f1', '1'], ['f2', '2']]), now: NOW, newId: () => `n${++n}`,
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null } } },
  { ...createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined }),
    gate: () => ({ canExport: true, items: [], blockedBy: [] }), save: (file) => { bytes = file.bytes; } });
  if (bytes === null) throw new Error('no file');
  const made = new File([bytes as Uint8Array<ArrayBuffer>], 'edited.docx');
  return made;
};

const mount = async (draftTools?: readonly DraftTool[]) => {
  const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented writ' }, matter('Rs. 5,000/-'))]);
  const fetchImpl = vi.fn(async () => new Response('{}', { status: 500 }));
  let n = 0;
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={fetchImpl as unknown as typeof fetch} now={() => NOW} newId={() => `id-${++n}`} onRelayCall={() => undefined}
    onClose={() => undefined} headerActions={<button type="button">Another action</button>}
    {...(draftTools === undefined ? {} : { draftTools })} />);
  await screen.findByRole('button', { name: 'More' });
  return { rows, fetchImpl };
};
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'More' }));
const openTool = async (name: string): Promise<HTMLElement> => {
  openMenu();
  fireEvent.click(screen.getByRole('button', { name }));
  return screen.findByTestId('draft-tool');
};

describe('the small tools of an open draft', () => {
  it('are all switched off unless the build says so, and then the menu holds no word of them', async () => {
    expect(readDraftTools({})).toEqual([]);
    await mount();
    openMenu();
    expect(screen.getByRole('button', { name: 'Another action' })).toBeInTheDocument();
    for (const name of NAMES) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByTestId('draft-tool')).toBeNull();
  });

  it('shows only the tool that is switched on', async () => {
    await mount(['client_questions']);
    openMenu();
    expect(screen.queryByRole('button', { name: NAMES[0] })).toBeNull();
    expect(screen.queryByRole('button', { name: NAMES[1] })).toBeNull();
    expect(screen.getByRole('button', { name: NAMES[2] })).toBeInTheDocument();
  });

  it('opens one tool at a time, closes the menu that would cover it, and closes again', async () => {
    const { rows, fetchImpl } = await mount(ALL);
    const before = JSON.stringify(rows.get('d1')?.body);
    const sheet = await openTool('Hearing sheet');
    expect(screen.queryByRole('button', { name: 'Another action' })).toBeNull();
    expect(sheet).toHaveFocus();
    // The next date and the last order come from the hearing diary of the draft on screen.
    expect(sheet).toHaveTextContent(/15 January 2027|15\.01\.2027/);
    expect(sheet).toHaveTextContent('Time to file a reply.');

    const questions = await openTool('Questions for my client');
    expect(screen.getAllByTestId('draft-tool')).toHaveLength(1);
    expect(questions).toHaveTextContent('On which date was the shop sealed?');
    fireEvent.click(within(questions).getByRole('button', { name: /close/i }));
    expect(screen.queryByTestId('draft-tool')).toBeNull();
    expect(screen.getByRole('button', { name: 'More' })).toHaveFocus();
    // Reading a draft here changes and sends nothing.
    expect(JSON.stringify(rows.get('d1')?.body)).toBe(before);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('takes the reader back to a tool chosen again from the menu, for every tool', async () => {
    await mount(ALL);
    const sheet = await openTool('Hearing sheet');
    expect(sheet).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    expect(await openTool('Hearing sheet')).toHaveFocus();
    const questions = await openTool('Questions for my client');
    expect(questions).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    expect(await openTool('Questions for my client')).toHaveFocus();
  });

  it('keeps the ticks and the typed first line across a reload of the same draft', async () => {
    window.localStorage.clear();
    try {
      await mount(['client_questions']);
      const first = await openTool('Questions for my client');
      const box = within(first).getByRole('checkbox', { name: 'On which date was the shop sealed?' });
      expect(box).toBeChecked();
      fireEvent.click(box);
      expect(box).not.toBeChecked();
      fireEvent.change(within(first).getByLabelText('First line of the message'), { target: { value: 'Namaste, please tell me:' } });
      fireEvent.click(within(first).getByRole('button', { name: /close/i }));
      cleanup();

      // A reload: the workspace is made again for the same account and draft, with nothing in memory.
      await mount(['client_questions']);
      const again = await openTool('Questions for my client');
      expect(within(again).getByRole('checkbox', { name: 'On which date was the shop sealed?' })).not.toBeChecked();
      expect(within(again).getByLabelText('First line of the message')).toHaveValue('Namaste, please tell me:');
    } finally {
      window.localStorage.clear();
    }
  });

  it('sets the chosen Word file beside the file this draft would print now, and downloads nothing', async () => {
    const file = await editedFile();
    const createUrl = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl }));
    try {
      await mount(ALL);
      const panel = await openTool('Check my final Word file');
      fireEvent.change(within(panel).getByLabelText('Word file (.docx)'), { target: { files: [file] } });
      await waitFor(() => expect(panel).toHaveTextContent('Amount not in the draft: Rs. 7,000'), { timeout: 10_000 });
      expect(panel).toHaveTextContent('Amount no longer in the file: Rs. 5,000');
      expect(panel).not.toHaveTextContent('does not look like this draft');
      expect(createUrl).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the scans tool among them', () => {
  const NAME = 'Prepare scans for filing';
  it('is fetched when it is opened, stays open with its pages when another tool is chosen, and closes alone', async () => {
    await mount([...ALL, 'scans']);
    await openTool(NAME);
    const input = await screen.findByLabelText('Add photos or PDFs');
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Hearing sheet' }));
    // The same box, not a new one: a new one would have lost the pages.
    expect(screen.getByLabelText('Add photos or PDFs')).toBe(input);
    expect(screen.getAllByTestId('draft-tool')).toHaveLength(2);
    const [scans, sheet] = screen.getAllByTestId('draft-tool');
    expect(sheet).toHaveFocus();
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: NAME }));
    expect(screen.getByLabelText('Add photos or PDFs')).toBe(input);
    expect(scans).toHaveFocus();
    fireEvent.click(within(scans!).getByRole('button', { name: 'Close' }));
    expect(screen.queryByLabelText('Add photos or PDFs')).toBeNull();
    expect(screen.getAllByTestId('draft-tool')).toHaveLength(1);
  });
});
