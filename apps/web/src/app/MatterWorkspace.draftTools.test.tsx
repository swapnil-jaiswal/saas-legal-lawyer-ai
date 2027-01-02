// The three small tools in the menu of an open draft (hearing sheet, final Word check, client questions). With their
// switches off nothing of them is drawn. Switched on, each opens on the page, closes the menu and reads the draft as it
// stands; the Word check reads it through the real file writer. Every name and number is invented.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const mount = async (draftTools?: readonly DraftTool[], onClose: () => void = () => undefined) => {
  const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented writ' }, matter('Rs. 5,000/-'))]);
  const fetchImpl = vi.fn(async () => new Response('{}', { status: 500 }));
  let n = 0;
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={fetchImpl as unknown as typeof fetch} now={() => NOW} newId={() => `id-${++n}`} onRelayCall={() => undefined}
    onClose={onClose} headerActions={<button type="button">Another action</button>}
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
    // The opened tool's heading has the focus.
    expect(within(sheet).getByRole('heading', { name: 'Hearing sheet' })).toHaveFocus();
    // The next date and the last order come from the hearing diary of the draft on screen.
    expect(sheet).toHaveTextContent(/15 January 2027|15\.01\.2027/);
    expect(sheet).toHaveTextContent('Time to file a reply.');

    const questions = await openTool('Questions for my client');
    expect(screen.getAllByTestId('draft-tool')).toHaveLength(1);
    expect(within(questions).getByRole('heading', { name: 'Questions for my client' })).toHaveFocus();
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
    expect(within(sheet).getByRole('heading', { name: 'Hearing sheet' })).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    expect(within(await openTool('Hearing sheet')).getByRole('heading', { name: 'Hearing sheet' })).toHaveFocus();
    const questions = await openTool('Questions for my client');
    expect(within(questions).getByRole('heading', { name: 'Questions for my client' })).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    expect(within(await openTool('Questions for my client')).getByRole('heading', { name: 'Questions for my client' }))
      .toHaveFocus();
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
      // The changed figure stands in its place on both sides, marked as an amount, with the words around it.
      await waitFor(() => expect(panel).toHaveTextContent('The fee paid was Rs. 7,000/-.'), { timeout: 10_000 });
      expect(panel).toHaveTextContent('The fee paid was Rs. 5,000/-.');
      expect(panel).toHaveTextContent('amount');
      expect(panel).not.toHaveTextContent("doesn't look like this draft's paper");
      expect(createUrl).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the scans tool among them', () => {
  const NAME = 'Prepare scans for filing';
  const ASK = 'The scans you prepared are not saved yet.';
  // A PNG header with its size: enough for the tool to take one page, with no drawing of it in a test.
  const scanFile = (): File => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 100, 0, 0, 0, 150, 8, 6, 0, 0, 0, 0, 0, 0, 0])], 'scan.png', { type: 'image/png' });

  it('opens one tool at a time: choosing another closes the scans, and the new heading takes the focus', async () => {
    await mount([...ALL, 'scans']);
    await openTool(NAME);
    // The scans panel is fetched only when the tool opens. Await that fetch itself, so a busy machine (a slow
    // transform) does not race the built-in wait of the queries below.
    await import('../features/scans/ScansPanel');
    await waitFor(() => expect(screen.getByRole('heading', { name: NAME })).toHaveFocus());
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Hearing sheet' }));
    expect(screen.getAllByTestId('draft-tool')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Hearing sheet' })).toHaveFocus();
    expect(screen.queryByLabelText('Add photos or PDFs')).toBeNull();
  });

  it('asks before closing scans that hold pages, stays when told, and loses them when told', async () => {
    await mount([...ALL, 'scans']);
    await openTool(NAME);
    fireEvent.change(await screen.findByLabelText('Add photos or PDFs'), { target: { files: [scanFile()] } });
    await waitFor(() => expect(screen.getAllByTestId('scan-page').length).toBeGreaterThan(0));
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Hearing sheet' }));
    expect(screen.getByText(ASK)).toBeInTheDocument();
    // Stay here takes the focus and keeps the scans and their pages open, and opens no other tool.
    expect(screen.getByRole('button', { name: 'Stay here' })).toHaveFocus();
    expect(screen.getAllByTestId('draft-tool')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Hearing sheet' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByText(ASK)).toBeNull();
    expect(screen.getByLabelText('Add photos or PDFs')).toBeInTheDocument();
    // Asked again, the other answer closes the scans and lets the chosen tool open.
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Hearing sheet' }));
    expect(screen.getByText(ASK)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close and lose them' }));
    expect(screen.getAllByTestId('draft-tool')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Hearing sheet' })).toHaveFocus();
    expect(screen.queryByLabelText('Add photos or PDFs')).toBeNull();
  });

  it('asks the scans leave question before the draft closes, and closes once the pages are let go', async () => {
    const onClose = vi.fn();
    await mount([...ALL, 'scans'], onClose);
    await openTool(NAME);
    fireEvent.change(await screen.findByLabelText('Add photos or PDFs'), { target: { files: [scanFile()] } });
    await waitFor(() => expect(screen.getAllByTestId('scan-page').length).toBeGreaterThan(0));
    // Back to drafts would lose the pages: the question comes first and the draft stays.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.getByText(ASK)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // Stay here keeps both the draft and the scans, question gone.
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByText(ASK)).toBeNull();
    expect(screen.getByLabelText('Add photos or PDFs')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // Asked again from Close, the other answer lets the pages go and the draft closes.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.getByText(ASK)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close and lose them' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('lets a draft Close pressed during the scans ask win over a tool chosen from the menu, and uses both up', async () => {
    const onClose = vi.fn();
    await mount([...ALL, 'scans'], onClose);
    await openTool(NAME);
    fireEvent.change(await screen.findByLabelText('Add photos or PDFs'), { target: { files: [scanFile()] } });
    await waitFor(() => expect(screen.getAllByTestId('scan-page').length).toBeGreaterThan(0));
    // The menu chose the Hearing sheet first; then the draft's own Close was pressed while the ask stood.
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Hearing sheet' }));
    expect(screen.getByText(ASK)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.getByText(ASK)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close and lose them' }));
    // The draft's pending Close wins: the draft closes and no other tool opens.
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('heading', { name: 'Hearing sheet' })).toBeNull();
    // The flag was used up: scans opened again with nothing chosen close alone and never close the draft.
    await openTool(NAME);
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the tool links on the real download receipt before the draft menu has been opened', async () => {
    const original = {
      create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
      revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    };
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: () => 'blob:fake' });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      await mount(ALL);
      fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
      const button = await screen.findByRole('button', { name: /^(Download Word file|Download anyway)$/ });
      fireEvent.click(button);
      const ask = screen.queryByRole('region', { name: 'Download anyway?' });
      if (ask !== null) fireEvent.click(within(ask).getByRole('button', { name: 'Yes, download anyway' }));
      const receipt = await waitFor(() => {
        const found = document.querySelector('.download-receipt');
        if (!(found instanceof HTMLElement)) throw new Error('no download receipt yet');
        return found;
      });
      expect(receipt).toHaveTextContent('Open it in Word and read it through.');
      const hearing = within(receipt).getByRole('button', { name: 'Hearing sheet' });
      expect(within(receipt).getByRole('button', { name: 'Questions for my client' })).toBeInTheDocument();
      expect(within(receipt).getByRole('button', { name: 'Check my final Word file' })).toBeInTheDocument();
      // The link opens its tool straight away, with no draft menu opened first.
      fireEvent.click(hearing);
      expect(await screen.findByRole('heading', { name: 'Hearing sheet' })).toBeInTheDocument();
    } finally {
      click.mockRestore();
      for (const [key, d] of [['createObjectURL', original.create], ['revokeObjectURL', original.revoke]] as const) {
        if (d === undefined) Reflect.deleteProperty(URL, key);
        else Object.defineProperty(URL, key, d);
      }
    }
  });

  it('uses a leave ask once: scans opened again after another tool was chosen once stay open', async () => {
    await mount([...ALL, 'scans']);
    await openTool(NAME);
    // Choosing another tool with nothing chosen closes the scans at once: the leave is honoured and used up.
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Hearing sheet' }));
    expect(await screen.findByRole('heading', { name: 'Hearing sheet' })).toBeInTheDocument();
    // The scans opened again must not honour that old leave on the way in: the panel stays on the screen.
    await openTool(NAME);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 150)); });
    expect(screen.getByRole('heading', { name: NAME })).toBeInTheDocument();
    expect(screen.getByLabelText('Add photos or PDFs')).toBeInTheDocument();
  });
});
