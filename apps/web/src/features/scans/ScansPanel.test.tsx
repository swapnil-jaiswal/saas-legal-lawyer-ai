// The screen of "Prepare scans for filing". The drawing and the PDF are tested on their own; here they are stood in for.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { DEFAULT_OPTIONS, NO_EDITS } from '@arzi/core/scans/contract';
import type { BuiltScan, OpenedScan, ScanPage } from '@arzi/core/scans/contract';
import type { BuildScanPdf, OpenScanFile, PagePicture, ScansPanelProps } from '../../scans/contractScans';
import { ScansPanel } from './ScansPanel';
import { readScansSetting } from './scansSetting';

const en = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
let made = 0;
const pagesOf = (fileName: string, count: number): ScanPage[] => Array.from({ length: count }, (_, i) => {
  made += 1;
  return { id: `p${made}`, fileName, pageNumber: i + 1, pagesInFile: count, kind: 'pdf', aspect: 0.6, nativeLongSide: 4200, hasText: false,
    render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }) };
});
const PDF = new Uint8Array([37, 80, 68, 70]);
const good: BuildScanPdf = async (pages, options) => ({ ok: true, bytes: PDF, facts: { bytes: 18_000_000, pages: pages.map(() => ({ dpi: 300, hadText: false })), options } });
const picture: PagePicture = async (page, edits) => `data:image/png;base64,${page.id}-${edits.turn}`;

const show = (over: Partial<ScansPanelProps> = {}) => {
  const closed: string[] = [];
  const open = vi.fn<OpenScanFile>(async (file) => ({ ok: true, pages: pagesOf(file.name, 2), close: () => { closed.push(file.name); } }));
  const build = vi.fn<BuildScanPdf>(good);
  const save = vi.fn();
  const onClose = vi.fn();
  const view = render(<ScansPanel t={en} title="Invented writ" save={save} onClose={onClose} open={open} build={build} picture={picture} safeTotalMb={30} {...over} />);
  return { save, onClose, open, build, closed, unmount: view.unmount };
};
const choose = (...files: File[]) => { fireEvent.change(screen.getByLabelText(en('scans.add')), { target: { files } }); };
const file = (name: string, size = 4) => { const f = new File([new Uint8Array(4)], name); Object.defineProperty(f, 'size', { value: size }); return f; };
const press = (name: string) => { fireEvent.click(screen.getByRole('button', { name })); };
const onPage = (action: string, n: number) => en('scans.on_page', { action: en(`scans.${action}`), n });
const names = () => screen.queryAllByTestId('scan-page').map((card) => within(card).getByTestId('scan-page-from').textContent);
const withPages = async (over: Partial<ScansPanelProps> = {}) => {
  const all = show(over);
  choose(file('one.pdf'));
  await waitFor(() => { expect(names()).toHaveLength(2); });
  return all;
};

afterEach(cleanup);

describe('the switch', () => {
  it('is off unless it says on', () => {
    expect(readScansSetting({}).enabled).toBe(false);
    expect(readScansSetting({ VITE_COURT_SCANS: 'yes' }).enabled).toBe(false);
    expect(readScansSetting({ VITE_COURT_SCANS: ' ON ' }).enabled).toBe(true);
  });
});

describe('choosing files', () => {
  it('says first that nothing leaves the browser and that the pages are not kept', () => {
    show();
    expect(screen.getByRole('heading', { name: en('scans.open') })).toBeInTheDocument();
    expect(screen.getByText(en('scans.intro'))).toBeInTheDocument();
    expect(screen.getByText(en('scans.not_kept'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en('scans.make') })).toBeNull();
  });
  it('adds the pages of several files in the order chosen, and more files after them', async () => {
    show();
    choose(file('one.pdf'), file('two.pdf'));
    await waitFor(() => { expect(names()).toHaveLength(4); });
    choose(file('three.pdf'));
    await waitFor(() => { expect(names()).toHaveLength(6); });
    expect(names()[0]).toBe('one.pdf, page 1 of 2');
    expect(names()[2]).toBe('two.pdf, page 1 of 2');
    expect(names()[5]).toBe('three.pdf, page 2 of 2');
  });
  it('names a refused file and keeps the good ones', async () => {
    const open: OpenScanFile = async (f) => (f.name === 'bad.heic' ? { ok: false, reason: 'heic' } : { ok: true, pages: pagesOf(f.name, 1), close: () => undefined });
    show({ open });
    choose(file('bad.heic'), file('good.jpg'));
    await waitFor(() => { expect(names()).toEqual(['good.jpg, page 1 of 1']); });
    expect(screen.getByRole('alert')).toHaveTextContent(en('scans.refused.heic', { name: 'bad.heic' }));
  });
  it('refuses a file that would pass the safe total before it reads it, and tells the reader how much room is left', async () => {
    const all = show();
    choose(file('big.pdf', 20_000_000), file('second.pdf', 11_000_000), file('small.pdf', 1_000_000));
    await waitFor(() => { expect(names()).toHaveLength(4); });
    expect(all.open.mock.calls.map(([f]) => f.name)).toEqual(['big.pdf', 'small.pdf']);
    expect(all.open.mock.calls.map(([, room]) => room)).toEqual([300, 298]);
    expect(screen.getByRole('alert')).toHaveTextContent(en('scans.refused.too_large', { name: 'second.pdf', max: 30 }));
  });
  it('shows a picture of each page, and says so when one can’t be drawn', async () => {
    let first = '';
    await withPages({ picture: async (page) => { if (first === '' || first === page.id) { first = page.id; throw new Error('no'); } return 'data:image/png;base64,ok'; } });
    expect(await screen.findByRole('img', { name: en('scans.picture_alt', { n: 2 }) })).toHaveAttribute('src', 'data:image/png;base64,ok');
    expect(screen.getByText(en('scans.picture_failed'))).toBeInTheDocument();
  });
});

describe('the pages', () => {
  it('moves a page, says where it went and stops at the ends', async () => {
    await withPages();
    expect(screen.getByRole('button', { name: onPage('earlier', 1) })).toBeDisabled();
    expect(screen.getByRole('button', { name: onPage('later', 2) })).toBeDisabled();
    press(onPage('earlier', 2));
    expect(names()).toEqual(['one.pdf, page 2 of 2', 'one.pdf, page 1 of 2']);
    expect(screen.getByRole('status')).toHaveTextContent(en('scans.moved', { n: 1 }));
  });
  it('removes a page and puts it back where it was with its changes', async () => {
    const all = await withPages();
    press(onPage('turn_right', 1));
    press(onPage('remove', 1));
    expect(names()).toEqual(['one.pdf, page 2 of 2']);
    press(en('scans.put_back'));
    expect(names()).toEqual(['one.pdf, page 1 of 2', 'one.pdf, page 2 of 2']);
    press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    expect(all.build.mock.calls[0]![0].map((p) => p.edits.turn)).toEqual([90, 0]);
  });
  it('turns both ways, straightens and cuts, and gives these to the maker', async () => {
    const all = await withPages();
    press(onPage('turn_left', 1));
    press(onPage('trim', 2));
    fireEvent.change(screen.getByLabelText(en('scans.tilt')), { target: { value: '-2.5' } });
    fireEvent.change(screen.getByLabelText(en('scans.cut_top')), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(en('scans.cut_left')), { target: { value: '5' } });
    press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    const [pages, options] = all.build.mock.calls[0]!;
    expect(pages.map((p) => p.edits)).toEqual([{ ...NO_EDITS, turn: 270 }, { turn: 0, tilt: -2.5, crop: { top: 0.1, right: 0, bottom: 0, left: 0.05 } }]);
    expect(options).toEqual(DEFAULT_OPTIONS);
    press(en('scans.trim_reset'));
    expect(screen.getByLabelText(en('scans.tilt'))).toHaveValue('0');
  });
  it('drops the picture of a removed page, and draws it again when the page is put back', async () => {
    const drawn: string[] = [];
    const picture: PagePicture = async (page) => { drawn.push(page.id); return `data:image/png;base64,${page.id}-${drawn.length}`; };
    await withPages({ picture });
    await waitFor(() => { expect(drawn).toHaveLength(2); });
    press(onPage('remove', 1));
    press(en('scans.put_back'));
    await waitFor(() => { expect(drawn).toHaveLength(3); });
    expect(drawn[2]).toBe(drawn[0]);
  });
  it('stops saying that a file is being read once it is added', async () => {
    await withPages();
    expect(screen.getByRole('status').textContent).toBe('');
  });
  it('never shows an old picture for a page that was changed since', async () => {
    const waiting: ((address: string) => void)[] = [];
    show({ open: async (f) => ({ ok: true, pages: pagesOf(f.name, 1), close: () => undefined }), picture: () => new Promise((done) => { waiting.push(done); }) });
    choose(file('one.jpg'));
    await waitFor(() => { expect(waiting).toHaveLength(1); });
    press(onPage('turn_right', 1));
    await act(async () => { waiting[0]!('data:old'); });
    await waitFor(() => { expect(waiting).toHaveLength(2); });
    expect(screen.queryByRole('img')).toBeNull();
    await act(async () => { waiting[1]!('data:new'); });
    expect(screen.getByRole('img')).toHaveAttribute('src', 'data:new');
  });
});

describe('the finished PDF', () => {
  it('makes it with the chosen settings, shows the list and downloads it', async () => {
    const all = await withPages();
    fireEvent.click(screen.getByLabelText(en('scans.colour_grey')));
    fireEvent.click(screen.getByLabelText(en('scans.paper_a4')));
    fireEvent.change(screen.getByLabelText(en('scans.limit')), { target: { value: '20' } });
    press(en('scans.make'));
    expect(await screen.findByText(en('scans.ready', { pages: 2, size: '18' }))).toBeInTheDocument();
    expect(all.build.mock.calls[0]![1]).toEqual({ colour: 'grey', paper: 'a4', sizeLimitMb: 20 });
    expect(screen.getByText(en('scans.report.size_under', { size: '18', limit: '20' }))).toBeInTheDocument();
    expect(screen.getByText(en('scans.report.check_rule'))).toBeInTheDocument();
    press(en('scans.download'));
    expect(all.save).toHaveBeenCalledExactlyOnceWith('invented-writ-scans.pdf', PDF);
  });
  it.each(['0', '-3', 'abc', '501'])('makes nothing with a limit of %s', async (value) => {
    const all = await withPages();
    fireEvent.change(screen.getByLabelText(en('scans.limit')), { target: { value } });
    press(en('scans.make'));
    expect(all.build).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(en('scans.limit_bad', { min: 1, max: 500 }));
  });
  it('takes the finished PDF away as soon as a page or a setting changes', async () => {
    await withPages();
    press(en('scans.make'));
    await screen.findByRole('button', { name: en('scans.download') });
    press(onPage('turn_right', 1));
    expect(screen.queryByRole('button', { name: en('scans.download') })).toBeNull();
    expect(screen.getByText(en('scans.changed'))).toBeInTheDocument();
  });
  it('shows each page as it is made, can be stopped, and nothing can be changed meanwhile', async () => {
    let finish: (r: BuiltScan) => void = () => undefined;
    let asked: () => boolean = () => false;
    await withPages({ build: (_pages, _options, progress) => { progress.onPage(1); asked = () => progress.isCancelled(); return new Promise((done) => { finish = done; }); } });
    press(en('scans.make'));
    expect(await screen.findByText(en('scans.making', { n: 1, total: 2 }))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: onPage('remove', 1) })).toBeDisabled();
    expect(asked()).toBe(false);
    press(en('scans.cancel'));
    expect(asked()).toBe(true);
    await act(async () => { finish({ ok: false, reason: 'cancelled' }); });
    expect(screen.getByText(en('scans.cancelled'))).toBeInTheDocument();
    expect(names()).toHaveLength(2);
  });
  it('names a page that failed, and says so when all of it failed', async () => {
    await withPages({ build: async () => ({ ok: false, reason: 'page_failed', page: 2 }) });
    press(en('scans.make'));
    expect(await screen.findByText(en('scans.failed', { n: 2 }))).toBeInTheDocument();
    cleanup();
    await withPages({ build: async () => { throw new Error('no memory'); } });
    press(en('scans.make'));
    expect(await screen.findByText(en('scans.failed_whole'))).toBeInTheDocument();
  });
});

describe('closing', () => {
  it('honours a leave asked while the tool was still loading', () => {
    const all = show({ leaveAsked: 1 });
    expect(all.onClose).toHaveBeenCalled();
  });
  it('asks before leaving when the workspace asks while pages are held, and honours either answer', async () => {
    const onClose = vi.fn();
    const onStay = vi.fn();
    const open: OpenScanFile = async (f) => ({ ok: true, pages: pagesOf(f.name, 1), close: () => undefined });
    const base = { t: en, title: 'Invented writ', save: vi.fn(), onClose, open, build: good, picture, safeTotalMb: 30, onStay };
    const view = render(<ScansPanel {...base} leaveAsked={0} />);
    choose(file('one.pdf'));
    await waitFor(() => { expect(names()).toHaveLength(1); });
    // The leave asked from the menu: the pages that would be lost are asked about first.
    view.rerender(<ScansPanel {...base} leaveAsked={1} />);
    expect(screen.getByText(en('scans.close_ask'))).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    press(en('scans.close_no'));
    expect(onStay).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(en('scans.close_ask'))).toBeNull();
    // Asked again, the other answer closes the panel.
    view.rerender(<ScansPanel {...base} leaveAsked={2} />);
    expect(screen.getByText(en('scans.close_ask'))).toBeInTheDocument();
    press(en('scans.close_yes'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('closes at once when there is nothing to lose', () => {
    const all = show();
    press(en('scans.close'));
    expect(all.onClose).toHaveBeenCalledTimes(1);
  });
  it('asks before the pages are lost, and does not ask once the PDF was downloaded', async () => {
    const all = await withPages();
    press(en('scans.close'));
    expect(all.onClose).not.toHaveBeenCalled();
    expect(screen.getByText(en('scans.close_ask'))).toBeInTheDocument();
    press(en('scans.close_no'));
    expect(screen.queryByText(en('scans.close_ask'))).toBeNull();
    press(en('scans.make'));
    fireEvent.click(await screen.findByRole('button', { name: en('scans.download') }));
    press(en('scans.close'));
    expect(all.onClose).toHaveBeenCalledTimes(1);
  });
  it('asks before leaving when a new file is still being read after the PDF was downloaded', async () => {
    const late = new Promise<OpenedScan>(() => undefined);
    const open: OpenScanFile = async (f) => (f.name === 'late.pdf' ? late
      : { ok: true, pages: pagesOf(f.name, 2), close: () => undefined });
    const all = await withPages({ open });
    press(en('scans.make'));
    fireEvent.click(await screen.findByRole('button', { name: en('scans.download') }));
    choose(file('late.pdf'));
    await waitFor(() => { expect(screen.getByText(en('scans.reading', { name: 'late.pdf' }))).toBeInTheDocument(); });
    press(en('scans.close'));
    expect(all.onClose).not.toHaveBeenCalled();
    expect(screen.getByText(en('scans.close_ask'))).toBeInTheDocument();
    press(en('scans.close_no'));
    expect(screen.queryByText(en('scans.close_ask'))).toBeNull();
    press(en('scans.close'));
    expect(screen.getByText(en('scans.close_ask'))).toBeInTheDocument();
    press(en('scans.close_yes'));
    expect(all.onClose).toHaveBeenCalledTimes(1);
  });
  it('closes the files it opened when it goes away, also one that finished opening too late', async () => {
    let late: (r: OpenedScan) => void = () => undefined;
    const closed: string[] = [];
    const open: OpenScanFile = (f) => (f.name === 'late.pdf' ? new Promise((done) => { late = done; })
      : Promise.resolve({ ok: true, pages: pagesOf(f.name, 1), close: () => { closed.push(f.name); } }));
    const { unmount } = show({ open });
    choose(file('one.pdf'), file('late.pdf'));
    await waitFor(() => { expect(names()).toHaveLength(1); });
    unmount();
    expect(closed).toEqual(['one.pdf']);
    await act(async () => { late({ ok: true, pages: pagesOf('late.pdf', 1), close: () => { closed.push('late.pdf'); } }); });
    expect(closed).toEqual(['one.pdf', 'late.pdf']);
  });
});

it('speaks Hindi', async () => {
  show({ t: hi });
  expect(screen.getByRole('heading', { name: hi('scans.open') })).toBeInTheDocument();
});
