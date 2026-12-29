// The repairs to "Prepare scans for filing": what a screen reader hears, where the focus goes and the words that were missing.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { DEFAULT_OPTIONS } from '@arzi/core/scans/contract';
import type { BuiltScan, OpenedScan, ScanPage } from '@arzi/core/scans/contract';
import type { BuildScanPdf, OpenScanFile, PagePicture, ScansPanelProps } from '../../scans/contractScans';
import { ScansPanel } from './ScansPanel';
import { readLimit } from './ScanSettings';

const en = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
let made = 0;
const pagesOf = (fileName: string, count: number): ScanPage[] => Array.from({ length: count }, (_, i) => {
  made += 1;
  return { id: `p${made}`, fileName, pageNumber: i + 1, pagesInFile: count, kind: 'pdf', aspect: 0.6, nativeLongSide: 4200, hasText: false,
    render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }) };
});
const PDF = new Uint8Array([37, 80, 68, 70]);
const good: BuildScanPdf = async (pages, options) => ({ ok: true, bytes: PDF, facts: { bytes: 18_000_000, pages: pages.map(() => ({ dpi: 300, hadText: false })), options } });
const picture: PagePicture = async (page, edits) => `data:image/png;base64,${page.id}-${edits.turn}`;

const show = (over: Partial<ScansPanelProps> & { onHeld?: (held: boolean) => void } = {}) => {
  const open = vi.fn<OpenScanFile>(async (file) => ({ ok: true, pages: pagesOf(file.name, 2), close: () => undefined }));
  const build = vi.fn<BuildScanPdf>(good);
  const save = vi.fn();
  const onClose = vi.fn();
  render(<ScansPanel t={en} title="Invented writ" save={save} onClose={onClose} open={open} build={build} picture={picture} safeTotalMb={30} {...over} />);
  return { save, onClose, open, build };
};
const choose = (...files: File[]) => { fireEvent.change(screen.getByLabelText(en('scans.add')), { target: { files } }); };
const file = (name: string, size = 4) => { const f = new File([new Uint8Array(4)], name); Object.defineProperty(f, 'size', { value: size }); return f; };
const press = (name: string) => { fireEvent.click(screen.getByRole('button', { name })); };
const onPage = (action: string, n: number) => en('scans.on_page', { action: en(`scans.${action}`), n });
const names = () => screen.queryAllByTestId('scan-page').map((card) => within(card).getByTestId('scan-page-from').textContent);
const withPages = async (over: Partial<ScansPanelProps> & { onHeld?: (held: boolean) => void } = {}) => {
  const all = show(over);
  choose(file('one.pdf'));
  await waitFor(() => { expect(names()).toHaveLength(2); });
  await waitFor(() => { expect(screen.getByRole('button', { name: en('scans.make') })).toBeEnabled(); });
  return all;
};

afterEach(cleanup);

describe('focus', () => {
  it('focus stays in the panel after Make', async () => {
    await withPages(); const b = screen.getByRole('button', { name: en('scans.make') }); b.focus(); fireEvent.click(b);
    await screen.findByRole('button', { name: en('scans.download') });
    expect(document.activeElement).not.toBe(document.body);
  });
  it('goes to Stop while the PDF is made and to Download when it is ready', async () => {
    let finish: (r: BuiltScan) => void = () => undefined;
    await withPages({ build: () => new Promise((done) => { finish = done; }) });
    press(en('scans.make'));
    expect(screen.getByRole('button', { name: en('scans.cancel') })).toHaveFocus();
    await act(async () => { finish({ ok: true, bytes: PDF, facts: { bytes: 18_000_000, pages: [{ dpi: 300, hadText: false }, { dpi: 300, hadText: false }], options: DEFAULT_OPTIONS } }); });
    expect(screen.getByRole('button', { name: en('scans.download') })).toHaveFocus();
  });
  it('goes back to Make when the PDF was not made', async () => {
    let finish: (r: BuiltScan) => void = () => undefined;
    await withPages({ build: () => new Promise((done) => { finish = done; }) });
    press(en('scans.make'));
    await act(async () => { finish({ ok: false, reason: 'cancelled' }); });
    expect(screen.getByRole('button', { name: en('scans.make') })).toHaveFocus();
  });
  it('keep working returns the focus to Close', async () => {
    await withPages(); press(en('scans.close')); press(en('scans.close_no'));
    expect(screen.getByRole('button', { name: en('scans.close') })).toHaveFocus();
  });
  it('reads the close question with the button that is focused', async () => {
    await withPages(); press(en('scans.close'));
    expect(screen.getByRole('group', { name: en('scans.close_ask') })).toContainElement(screen.getByRole('button', { name: en('scans.close_yes') }));
  });
});

describe('what is said', () => {
  it('says that the result is ready in the one status region', async () => {
    await withPages(); press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.ready', { pages: 2, size: '18' }));
  });
  it('says which file is being read', async () => {
    let late: (r: OpenedScan) => void = () => undefined;
    show({ open: (f) => (f.name === 'late.pdf' ? new Promise((done) => { late = done; }) : Promise.resolve({ ok: true, pages: pagesOf(f.name, 1), close: () => undefined })) });
    choose(file('late.pdf'));
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent(en('scans.reading', { name: 'late.pdf' })); });
    await act(async () => { late({ ok: true, pages: pagesOf('late.pdf', 1), close: () => undefined }); });
  });
  it('says that the pages changed', async () => {
    await withPages(); press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    press(onPage('turn_right', 1));
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.changed'));
  });
  it('says a failure', async () => {
    await withPages({ build: async () => ({ ok: false, reason: 'page_failed', page: 2 }) });
    press(en('scans.make'));
    await screen.findByText(en('scans.failed', { n: 2 }));
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.failed', { n: 2 }));
  });
  it('says page 1 and about every tenth page while it is made, but shows every page', async () => {
    let report: (n: number) => void = () => undefined;
    show({
      open: async (f) => ({ ok: true, pages: pagesOf(f.name, 12), close: () => undefined }),
      build: (_p, _o, progress) => { report = progress.onPage; return new Promise(() => undefined); },
    });
    choose(file('one.pdf'));
    await waitFor(() => { expect(names()).toHaveLength(12); });
    await waitFor(() => { expect(screen.getByRole('button', { name: en('scans.make') })).toBeEnabled(); });
    press(en('scans.make'));
    const status = () => screen.getByRole('status');
    act(() => { report(1); });
    expect(status()).toHaveAttribute('aria-live', 'polite');
    expect(status()).toHaveTextContent(en('scans.making', { n: 1, total: 12 }));
    act(() => { report(2); });
    expect(status()).toHaveAttribute('aria-live', 'off');
    expect(status()).toHaveTextContent(en('scans.making', { n: 2, total: 12 }));
    act(() => { report(10); });
    expect(status()).toHaveAttribute('aria-live', 'polite');
    act(() => { report(11); });
    expect(status()).toHaveAttribute('aria-live', 'off');
    expect(status()).toHaveTextContent(en('scans.making', { n: 11, total: 12 }));
  });
  it('keeps the put-back line apart from the moved notice, with the number it had when removed', async () => {
    await withPages();
    press(onPage('remove', 2));
    press(onPage('turn_right', 1));
    expect(screen.getByText(en('scans.removed', { n: 2 }))).toBeInTheDocument();
    expect(screen.getByRole('status')).not.toHaveTextContent(en('scans.put_back'));
  });
  it('put back survives a move', async () => {
    await withPages(); press(onPage('remove', 1)); choose(file('two.pdf'));
    await waitFor(() => { expect(names()).toHaveLength(3); });
    press(onPage('later', 1));
    expect(screen.queryByRole('button', { name: en('scans.put_back') })).not.toBeNull();
  });
  it('keeps Put it back after a turn and after a settings change', async () => {
    await withPages();
    press(onPage('remove', 1));
    press(onPage('turn_right', 1));
    fireEvent.click(screen.getByLabelText(en('scans.colour_grey')));
    expect(screen.getByRole('button', { name: en('scans.put_back') })).toBeInTheDocument();
  });
});

describe('a file that is refused', () => {
  it('stops saying that it is being read when it is refused', async () => {
    show({ open: async () => ({ ok: false, reason: 'damaged' }) });
    choose(file('one.pdf'));
    await waitFor(() => { expect(screen.getByRole('alert')).toHaveTextContent(en('scans.refused.damaged', { name: 'one.pdf' })); });
    expect(screen.getByRole('status').textContent).toBe('');
  });
  it('stops saying that it is being read when its bytes cannot be read', async () => {
    show();
    const bad = file('broken.pdf');
    Object.defineProperty(bad, 'arrayBuffer', { value: async () => { throw new Error('no'); } });
    choose(bad);
    await waitFor(() => { expect(screen.getByRole('alert')).toHaveTextContent(en('scans.refused.damaged', { name: 'broken.pdf' })); });
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('a PDF made and not yet downloaded', () => {
  const madeNotDownloaded = async () => {
    await withPages();
    press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
  };
  it('says what was done and that the PDF must be made again when a page is moved', async () => {
    await madeNotDownloaded();
    press(onPage('earlier', 2));
    expect(screen.queryByRole('button', { name: en('scans.download') })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.moved', { n: 1 }));
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.changed'));
  });
  it('says what was done and that the PDF must be made again when a page is removed', async () => {
    await madeNotDownloaded();
    press(onPage('remove', 2));
    expect(screen.queryByRole('button', { name: en('scans.download') })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.removed', { n: 2 }));
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.changed'));
  });
  it('says what was done and that the PDF must be made again when a removed page is put back', async () => {
    await withPages();
    press(onPage('remove', 2));
    press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    press(en('scans.put_back'));
    expect(screen.queryByRole('button', { name: en('scans.download') })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.put_back_done'));
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.changed'));
  });
});

describe('putting a removed page back', () => {
  it('says the page was put back even when no PDF was made', async () => {
    await withPages();
    press(onPage('remove', 1));
    press(en('scans.put_back'));
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.put_back_done'));
  });
});

describe('the words that were missing', () => {
  it('ties the warning line to each page’s colour choices', async () => {
    await withPages();
    await waitFor(() => {
      expect(screen.getAllByRole('group', { name: en('scans.colour_page', { n: 1 }) })[0])
        .toHaveAccessibleDescription(en('scans.colour_compare'));
    });
  });
  it('reads Hindi digits in the size box as the same numbers', () => {
    expect(readLimit('२०')).toBe(20);
    expect(readLimit('१,५')).toBe(1.5);
  });
  it('shows the words for a file whose reader could not be loaded', async () => {
    show({ open: async () => ({ ok: false, reason: 'no_reader' }) });
    choose(file('scan.pdf'));
    await waitFor(() => { expect(screen.getByRole('alert')).toHaveTextContent(en('scans.refused.no_reader', { name: 'scan.pdf' })); });
  });
});

describe('prepared pages when leaving the draft', () => {
  it('tells the host that pages are held and holds the tab close, until the made PDF is downloaded', async () => {
    const held: boolean[] = [];
    await withPages({ onHeld: (value) => held.push(value) });
    expect(held.at(-1)).toBe(true);
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    press(en('scans.download'));
    await waitFor(() => { expect(held.at(-1)).toBe(false); });
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

describe('making waits for the pictures', () => {
  it('holds Make until every page’s chosen picture is drawn, even one never drawn before, and counts those still being prepared', async () => {
    const waiting: (() => void)[] = [];
    const picture: PagePicture = async (page, edits, colour) => {
      await new Promise<void>((done) => { waiting.push(done); });
      return `data:image/png;base64,${page.id}-${edits.turn}-${colour}`;
    };
    show({ picture });
    choose(file('one.pdf'));
    await waitFor(() => { expect(names()).toHaveLength(2); });
    const make = () => screen.getByRole('button', { name: en('scans.make') });
    expect(make()).toBeDisabled();
    expect(screen.getByText(en('scans.make_picture_wait', { n: 2, total: 2 }))).toBeInTheDocument();
    await act(async () => {
      for (let round = 0; round < 60; round += 1) {
        while (waiting.length > 0) waiting.shift()!();
        await Promise.resolve();
      }
    });
    await waitFor(() => { expect(make()).toBeEnabled(); });
  });
  it('waits for a turned page’s picture and keeps Grey pressable while it is drawn', async () => {
    const waiting: (() => void)[] = [];
    const picture: PagePicture = async (page, edits, colour) => {
      if (edits.turn === 90) await new Promise<void>((done) => { waiting.push(done); });
      return `data:image/png;base64,${page.id}-${edits.turn}-${colour}`;
    };
    await withPages({ picture });
    const make = () => screen.getByRole('button', { name: en('scans.make') });
    const first = screen.getAllByTestId('scan-page')[0]!;
    await waitFor(() => { expect(within(first).getByLabelText(en('scans.colour_bw'))).toBeEnabled(); });
    expect(make()).toBeEnabled();
    press(onPage('turn_right', 1));
    await waitFor(() => { expect(waiting.length).toBeGreaterThan(0); });
    expect(make()).toBeDisabled();
    const card = screen.getAllByTestId('scan-page')[0]!;
    expect(within(card).getByLabelText(en('scans.colour_grey'))).toBeEnabled();
    await act(async () => {
      for (let round = 0; round < 4; round += 1) {
        while (waiting.length > 0) waiting.shift()!();
        await Promise.resolve();
      }
    });
    await waitFor(() => { expect(make()).toBeEnabled(); });
  });
  it('names a page whose chosen picture failed, offers Grey, and makes after Grey is chosen', async () => {
    const picture: PagePicture = async (page, edits, colour) => {
      if (colour === 'black_white' && edits.turn === 90 && page.pageNumber === 2) throw new Error('no');
      return `data:image/png;base64,${page.id}-${edits.turn}-${colour}`;
    };
    const all = await withPages({ picture });
    const card = () => screen.getAllByTestId('scan-page')[1]!;
    const bw = within(card()).getByLabelText(en('scans.colour_bw'));
    await waitFor(() => { expect(bw).toBeEnabled(); });
    fireEvent.click(bw);
    press(onPage('turn_right', 2));
    await waitFor(() => { expect(screen.getByText(en('scans.make_picture_failed', { n: 2 }))).toBeInTheDocument(); });
    expect(screen.getByRole('button', { name: en('scans.make') })).toBeDisabled();
    const grey = within(card()).getByLabelText(en('scans.colour_grey'));
    expect(grey).toBeEnabled();
    fireEvent.click(grey);
    await waitFor(() => { expect(screen.getByRole('button', { name: en('scans.make') })).toBeEnabled(); });
    press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    expect(all.build.mock.calls[0]![0].map((p) => p.colour)).toEqual(['grey', 'grey']);
  });
  it('offers a retry when a page’s grey picture fails, and does not tell the advocate to choose Grey', async () => {
    let fails = true;
    const picture: PagePicture = async (page, edits, colour) => {
      if (colour === 'grey' && page.pageNumber === 2 && fails) throw new Error('no');
      return `data:image/png;base64,${page.id}-${edits.turn}-${colour}`;
    };
    show({ picture });
    choose(file('one.pdf'));
    await waitFor(() => { expect(screen.getByText(en('scans.make_picture_failed_grey', { n: 2 }))).toBeInTheDocument(); });
    expect(screen.queryByText(en('scans.make_picture_failed', { n: 2 }))).toBeNull();
    expect(screen.getByRole('button', { name: en('scans.make') })).toBeDisabled();
    fails = false;
    press(en('scans.on_page', { action: en('scans.retry_picture'), n: 2 }));
    await waitFor(() => { expect(screen.getByRole('button', { name: en('scans.make') })).toBeEnabled(); });
    expect(screen.queryByText(en('scans.make_picture_failed_grey', { n: 2 }))).toBeNull();
  });
  it('shows the loss warning beside All pages black and white', async () => {
    await withPages();
    expect(screen.getByText('Pale stamps and signatures can vanish in black and white. Look at each page.')).toBeInTheDocument();
  });
});
describe('making', () => {
  it('starts one making when Make is pressed twice', async () => {
    const build = vi.fn<BuildScanPdf>(() => new Promise(() => undefined));
    await withPages({ build });
    const make = screen.getByRole('button', { name: en('scans.make') });
    fireEvent.click(make);
    fireEvent.click(make);
    expect(build).toHaveBeenCalledTimes(1);
  });
});

it('finishing the PDF does not take the focus from the draft', async () => {
  let finish: (r: BuiltScan) => void = () => undefined;
  const area = document.body.appendChild(document.createElement('textarea'));
  await withPages({ build: () => new Promise((done) => { finish = done; }) });
  press(en('scans.make'));
  area.focus();
  await act(async () => { finish({ ok: true, bytes: PDF, facts: { bytes: 1, pages: [{ dpi: 300, hadText: false }], options: DEFAULT_OPTIONS } }); });
  expect(document.activeElement).toBe(area);
  area.remove();
});
