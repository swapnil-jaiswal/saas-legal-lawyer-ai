// The colour choices on the scans screen: every page is grey until black and white is chosen by hand, for one page
// or all; the one warning line with the grey picture is shown then; one press goes back to grey with the same
// original picture; the same choice made twice and a reopened draft give the same result. English and Hindi.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { ScanPage } from '@arzi/core/scans/contract';
import type { BuildScanPdf, OpenScanFile, PagePicture } from '../../scans/contractScans';
import { ScansPanel } from './ScansPanel';

const en = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
const LINE = 'Check faint print, stamps and signatures before you use black and white';
const LINE_HI = 'ब्लैक एंड व्हाइट चुनने से पहले हल्की छपाई, मुहर और हस्ताक्षर जाँच लें';
let made = 0;
const pagesOf = (fileName: string, count: number): ScanPage[] => Array.from({ length: count }, (_, i) => {
  made += 1;
  return { id: `p${made}`, fileName, pageNumber: i + 1, pagesInFile: count, kind: 'pdf', aspect: 0.6, nativeLongSide: 4200, hasText: false,
    render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }) };
});
const PDF = new Uint8Array([37, 80, 68, 70]);
const build: BuildScanPdf = async (pages, options) => ({ ok: true, bytes: PDF, facts: { bytes: 100, pages: pages.map(() => ({ dpi: 300, hadText: false })), options } });
const picture: PagePicture = async (page, _edits, colour) => `data:image/png;base64,${page.id}-${colour}`;
const t = (lang: 'en' | 'hi') => (lang === 'hi' ? hi : en);

const show = (lang: 'en' | 'hi' = 'en') => {
  const open = vi.fn<OpenScanFile>(async (file) => ({ ok: true, pages: pagesOf(file.name, 2), close: () => undefined }));
  const view = render(<ScansPanel t={t(lang)} title="Invented writ" save={vi.fn()} onClose={vi.fn()} open={open} build={build} picture={picture} safeTotalMb={30} />);
  return view;
};
const file = () => { const f = new File([new Uint8Array(4)], 'invented.pdf'); Object.defineProperty(f, 'size', { value: 4 }); return f; };
const withPages = async (lang: 'en' | 'hi' = 'en') => {
  const view = show(lang);
  fireEvent.change(screen.getByLabelText(t(lang)('scans.add')), { target: { files: [file()] } });
  await waitFor(() => { expect(screen.getAllByTestId('scan-page')).toHaveLength(2); });
  await waitFor(() => { expect(within(screen.getAllByTestId('scan-page')[0]!).getByLabelText(t(lang)('scans.colour_bw'))).toBeEnabled(); });
  return view;
};
const cards = () => screen.getAllByTestId('scan-page');
const greySrc = (card: HTMLElement) => card.querySelector('img[alt*="grey"], img[alt*="धूसर"]')?.getAttribute('src');

afterEach(cleanup);

describe.each(['en', 'hi'] as const)('the colour choice in %s', (lang) => {
  const line = lang === 'hi' ? LINE_HI : LINE;

  it('defaults every page to grey with no warning line', async () => {
    await withPages(lang);
    for (const card of cards()) {
      expect((within(card).getByLabelText(t(lang)('scans.colour_grey')) as HTMLInputElement).checked).toBe(true);
      expect(within(card).queryByTestId('scan-kept-grey')).toBeNull();
    }
  });

  it('choosing black and white for one page shows the line with the grey picture beside it; one press back gives the original grey picture again', async () => {
    await withPages(lang);
    const first = cards()[0]!;
    const original = greySrc(first);
    fireEvent.click(within(first).getByLabelText(t(lang)('scans.colour_bw')));
    const warning = await within(cards()[0]!).findByTestId('scan-kept-grey');
    expect(warning.textContent).toContain(line);
    expect(warning.querySelector('img')?.getAttribute('src')).toBe(original);
    expect(within(cards()[1]!).queryByTestId('scan-kept-grey')).toBeNull();
    fireEvent.click(within(cards()[0]!).getByLabelText(t(lang)('scans.colour_grey')));
    await waitFor(() => { expect(within(cards()[0]!).queryByTestId('scan-kept-grey')).toBeNull(); });
    expect(greySrc(cards()[0]!)).toBe(original);
  });

  it('choosing for all pages shows the line on every page and the same choice made twice is the same', async () => {
    await withPages(lang);
    const all = screen.getByRole('button', { name: t(lang)('scans.all_bw') });
    fireEvent.click(all);
    await waitFor(() => { expect(screen.getAllByTestId('scan-kept-grey')).toHaveLength(2); });
    for (const card of cards()) expect(within(card).getByTestId('scan-kept-grey').textContent).toContain(line);
    const before = cards().map((card) => greySrc(card));
    fireEvent.click(screen.getByRole('button', { name: t(lang)('scans.all_bw') }));
    expect(cards().map((card) => greySrc(card))).toEqual(before);
    expect(screen.getAllByTestId('scan-kept-grey')).toHaveLength(2);
  });

  it('a reopened draft gives the same default and the same choice', async () => {
    const first = await withPages(lang);
    fireEvent.click(within(cards()[0]!).getByLabelText(t(lang)('scans.colour_bw')));
    await within(cards()[0]!).findByTestId('scan-kept-grey');
    first.unmount();
    await withPages(lang);
    for (const card of cards()) expect((within(card).getByLabelText(t(lang)('scans.colour_grey')) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(cards()[0]!).getByLabelText(t(lang)('scans.colour_bw')));
    const warning = await within(cards()[0]!).findByTestId('scan-kept-grey');
    expect(warning.textContent).toContain(line);
  });
});
