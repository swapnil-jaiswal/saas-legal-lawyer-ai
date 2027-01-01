// The check and download screen on a phone (below 640 px): the red verdict panel names each blocker with its 48 px
// repair button, the notes card folds behind its count while anything blocks, Download stays off, and the laptop
// screen is unchanged. matchMedia answers true here for the phone query only; the test setup answers false to every
// query, which is the laptop layout the other export tests read.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import type { DownloadNote } from '@arzi/core/notesBeforeDownload';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { ExportPanel } from './ExportPanel';
import { ExportChecks } from './ExportChecks';
import { NotesBeforeDownloadPanel } from './NotesBeforeDownloadPanel';
import { PHONE_QUERY } from './phoneScreen';

const IDS: readonly ExportGateItemId[] = ['citations', 'details_missing', 'annexures', 'template_invalid'];
const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`;
const item = (id: ExportGateItemId, status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail });
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] });
const nameOf = (id: ExportGateItemId): string => UI_CATALOGUE[`export_panel.check.${id}`]?.en ?? '';

const BLOCKED: ExportGate = gateOf([
  item('citations', 'block', ['List of dates, row 3']),
  item('details_missing', 'block', ['court']),
  item('template_invalid', 'block'),
  item('annexures', 'warn', ['ann-1']),
]);
const OPEN: ExportGate = gateOf(IDS.map((id) => item(id, 'pass')));

/** A list that answers the phone query true and every other query false. */
const phoneLists = new Map<string, MediaQueryList>();
const PHONE_MATCH_MEDIA = ((query: string): MediaQueryList => {
  const seen = phoneLists.get(query);
  if (seen !== undefined) return seen;
  const list = {
    matches: query === PHONE_QUERY,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  phoneLists.set(query, list);
  return list;
}) as typeof window.matchMedia;

const panelProps = (over: Partial<Parameters<typeof ExportPanel>[0]> = {}): Parameters<typeof ExportPanel>[0] => ({
  documentId: 'petition', onDocument: vi.fn(),
  paperOptions: [{ value: 'A4', label: 'Sheet Alpha' }], paperSize: 'A4', onPaperSize: vi.fn(),
  gate: BLOCKED, gateText: vi.fn(gateText), unconfirmed: [], templateName: 'Made-up Bench Format',
  templateRevision: 7, indexNote: 'Made-up index note.', fileNamePreview: 'zorvan-quillfeather-petition.docx',
  busy: false, error: null, lastExportAt: null, exportWarnings: [], onExport: vi.fn(), onBackup: vi.fn(), ...over,
});

const notesNode = (): ReactElement => <section aria-label="Notes handed in">Made-up notes.</section>;

describe('the check and download screen on a phone (390 px)', () => {
  let original: unknown;

  beforeEach(() => {
    original = (window as unknown as Record<string, unknown>).matchMedia;
    (window as unknown as Record<string, unknown>).matchMedia = PHONE_MATCH_MEDIA;
  });

  afterEach(() => {
    const win = window as unknown as Record<string, unknown>;
    if (original === undefined) delete win.matchMedia;
    else win.matchMedia = original;
  });

  it('names each blocker inside the red panel, with a 48 px repair button for each known screen', async () => {
    const onRepair = vi.fn();
    render(<ExportChecks gate={BLOCKED} gateText={gateText} onRepair={onRepair} />);
    const panel = screen.getByText('Not ready. 3 things to fix before download').closest('.check-verdict') as HTMLElement;
    expect(panel).toHaveClass('check-verdict', 'callout', 'callout--danger');
    const list = within(panel).getByRole('list', { name: 'To fix before Download' });
    const rows = [...list.children] as HTMLElement[];
    expect(rows.map((row) => row.querySelector('.check-verdict__blocker')?.textContent)).toEqual([
      nameOf('citations'),
      nameOf('details_missing'),
      nameOf('template_invalid'),
    ]);
    const citations = within(rows[0]!).getByRole('button', { name: 'Repair in Authorities' });
    const details = within(rows[1]!).getByRole('button', { name: 'Repair in Brief' });
    // Both are full 48 px targets and carry their words, never a colour alone.
    expect(citations.style.minHeight).toBe('48px');
    expect(details.style.minHeight).toBe('48px');
    // A blocker with no known screen is still named, and its row offers no repair.
    expect(within(rows[2]!).queryByRole('button')).toBeNull();
    await userEvent.click(citations);
    await userEvent.click(details);
    expect(onRepair.mock.calls).toEqual([['authorities'], ['entry', 'case']]);
  });

  it('folds the four notes into one line, closed at first, and keeps Download off while anything blocks', async () => {
    render(<ExportPanel {...panelProps({ notesCount: 4, notes: notesNode() })} />);
    const download = screen.getByRole('button', { name: 'Download Word file' });
    expect(download).toBeDisabled();
    const fold = screen.getByRole('button', { name: '4 notes' });
    expect(fold).toHaveClass('fold__button');
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    const notes = screen.getByRole('region', { name: 'Notes handed in', hidden: true });
    expect(notes).not.toBeVisible();
    await userEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(notes).toBeVisible();
    // The one line of notes stands after the red panel and before Download: the items to review come before the next step.
    const panel = screen.getByText('Not ready. 3 things to fix before download').closest('.check-verdict') as HTMLElement;
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(before(panel, fold)).toBe(true);
    expect(before(fold, download)).toBe(true);
    expect(before(fold, notes)).toBe(true);
  });

  it('says one note in the singular', () => {
    render(<ExportPanel {...panelProps({ notesCount: 1, notes: notesNode() })} />);
    expect(screen.getByRole('button', { name: '1 note' })).toHaveAttribute('aria-expanded', 'false');
  });

  // Review 24, Sol 2 and DeepSeek m2: the heading is the fold's only while the fold is really drawn; with no fold
  // the card keeps its blocked heading.
  it('keeps the notes heading on a phone when no fold is drawn for want of a count', () => {
    const note: DownloadNote = {
      key: 'n1', kind: 'part_missing', place: 'Verification', sectionId: 'verification', itemId: null,
      detail: 'verification', fingerprint: '0123'.repeat(4), document: 'petition',
    };
    render(<ExportPanel {...panelProps({ notesCount: 0, notes: (
      <NotesBeforeDownloadPanel notes={[note]} left={[]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
    ) })} />);
    expect(screen.queryByRole('button', { name: /optional items?$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '1 optional item' })).toBeInTheDocument();
    expect(screen.queryByText(/You can still download/)).toBeNull();
  });

  it('keeps Download on the first screen once nothing blocks, with the four notes folded into one line', () => {
    render(<ExportPanel {...panelProps({ gate: OPEN, notesCount: 4, notes: notesNode() })} />);
    const download = screen.getByRole('button', { name: 'Download Word file' });
    expect(download).toBeEnabled();
    const verdict = screen.getByText('Ready to download. 4 things to look at first.');
    const fold = screen.getByRole('button', { name: '4 notes' });
    const notes = screen.getByRole('region', { name: 'Notes handed in', hidden: true });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(notes).not.toBeVisible();
    // The verdict, then the one line of notes, then Download, then the document and the one fold: a 375 px screen
    // shows the button without scrolling past anything.
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(before(verdict, fold)).toBe(true);
    expect(before(fold, download)).toBe(true);
    const more = screen.getByRole('button', { name: 'More checks and settings' });
    expect(before(download, more)).toBe(true);
    expect(before(download, screen.getByRole('combobox', { name: 'Document' }))).toBe(true);
    const folds = [...document.querySelectorAll<HTMLElement>('.export-pane button.fold__button')]
      .filter((one) => one !== fold);
    expect(folds.length).toBeGreaterThan(0);
    for (const one of folds) expect(before(download, one)).toBe(true);
  });

  it('reads the red panel and the folded notes in Hindi, with no English left', () => {
    const view = renderHindi(<ExportPanel {...panelProps({ notesCount: 4, notes: <span>—</span>, onRepair: vi.fn() })} />);
    expect(screen.getByRole('button', { name: 'तैयार नहीं। डाउनलोड से पहले 3 बातें ठीक करनी हैं' })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'डाउनलोड से पहले ठीक करने की बातें' });
    expect(within(list).getByText(UI_CATALOGUE['export_panel.check.citations']?.hi ?? '')).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: 'नज़ीरें में ठीक करें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4 बातें' })).toBeInTheDocument();
    expect(englishLeft(view.container, ['Sheet Alpha', 'Made-up Bench Format', 'Made-up index note.',
      'zorvan-quillfeather-petition.docx', 'List of dates, row 3', 'court', 'ann-1', 'Word',
      ...IDS.map(gateText)])).toEqual([]);
  });
});

describe('the check and download screen on a laptop', () => {
  it('names each blocker in the red panel, as the phone does, and folds the notes behind their count with Download off', async () => {
    // Final design check, item 3: the laptop red panel draws the same blocker rows as the phone's, so the count and
    // the rows never disagree; the notes are one folded line on a laptop too.
    const onRepair = vi.fn();
    render(<ExportPanel {...panelProps({ notesCount: 4, notes: notesNode(), onRepair })} />);
    const panel = screen.getByText('Not ready. 3 things to fix before download').closest('.check-verdict') as HTMLElement;
    expect(panel).toHaveClass('check-verdict', 'callout', 'callout--danger');
    const list = within(panel).getByRole('list', { name: 'To fix before Download' });
    const rows = [...list.children] as HTMLElement[];
    expect(rows.map((row) => row.querySelector('.check-verdict__blocker')?.textContent)).toEqual([
      nameOf('citations'),
      nameOf('details_missing'),
      nameOf('template_invalid'),
    ]);
    expect(rows[0]).toHaveTextContent(gateText('citations'));
    const citations = within(rows[0]!).getByRole('button', { name: 'Repair in Authorities' });
    const details = within(rows[1]!).getByRole('button', { name: 'Repair in Brief' });
    expect(citations.style.minHeight).toBe('48px');
    expect(details.style.minHeight).toBe('48px');
    expect(within(rows[2]!).queryByRole('button')).toBeNull();
    await userEvent.click(citations);
    await userEvent.click(details);
    expect(onRepair.mock.calls).toEqual([['authorities'], ['entry', 'case']]);
    expect(screen.queryByRole('button', { name: /optional items?$/ })).not.toBeInTheDocument();
    const fold = screen.getByRole('button', { name: '4 notes' });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('region', { name: 'Notes handed in', hidden: true })).not.toBeVisible();
    await userEvent.click(fold);
    expect(screen.getByRole('region', { name: 'Notes handed in' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Download Word file' })).toBeDisabled();
  });
});
