// A page whose picture in the colour that is NOT chosen could not be made: the card says so and offers Try again, so
// that black and white can still be chosen. Before, the card said "wait" for a picture that was never asked for again.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { ScanColour, ScanPage } from '@arzi/core/scans/contract';
import type { BuildScanPdf, OpenScanFile, PagePicture } from '../../scans/contractScans';
import { ScansPanel } from './ScansPanel';

const PAGE = (fileName: string, n: number): ScanPage => ({ id: `q${n}`, fileName, pageNumber: n, pagesInFile: 2, kind: 'pdf',
  aspect: 0.6, nativeLongSide: 4200, hasText: false, render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }) });
const open: OpenScanFile = async (file) => ({ ok: true, pages: [PAGE(file.name, 1), PAGE(file.name, 2)], close: () => undefined });

const show = async (lang: 'en' | 'hi', fails: Set<ScanColour>) => {
  const t = (key: string, params?: Record<string, string | number>): string => translate(lang, key, params);
  const picture = vi.fn<PagePicture>(async (page, edits, colour) => {
    if (page.pageNumber === 1 && fails.has(colour)) throw new Error('no');
    return `data:image/png;base64,${page.id}-${edits.turn}-${colour}`;
  });
  render(<ScansPanel t={t} title="Invented writ" save={vi.fn()} onClose={vi.fn()} open={open} build={vi.fn<BuildScanPdf>()} picture={picture} safeTotalMb={30} />);
  fireEvent.change(screen.getByLabelText(t('scans.add')), { target: { files: [new File([new Uint8Array(4)], 'one.pdf')] } });
  await waitFor(() => { expect(screen.getAllByTestId('scan-page')).toHaveLength(2); });
  const card = (n: number) => within(screen.getAllByTestId('scan-page')[n - 1]!);
  await waitFor(() => { expect(card(2).getByLabelText(t('scans.colour_bw'))).toBeEnabled(); });
  return { t, card, picture };
};
afterEach(cleanup);

describe.each(['en', 'hi'] as const)('a picture of the other colour that could not be made (%s)', (lang) => {
  it('black and white failed: the card says so, Try again draws it, and it can then be chosen', async () => {
    const fails = new Set<ScanColour>(['black_white']);
    const { t, card, picture } = await show(lang, fails);
    await waitFor(() => { expect(card(1).getByText(t('scans.other_failed_bw'))).toBeInTheDocument(); });
    expect(card(1).queryByText(t('scans.colour_wait'))).toBeNull();
    expect(card(1).getByLabelText(t('scans.colour_bw'))).toBeDisabled();
    expect(card(2).queryByText(t('scans.other_failed_bw'))).toBeNull();
    // Grey is chosen and ready, so the PDF can still be made.
    expect(screen.getByRole('button', { name: t('scans.make') })).toBeEnabled();
    fails.clear(); picture.mockClear();
    fireEvent.click(card(1).getByRole('button', { name: t('scans.retry_other_bw', { n: 1 }) }));
    await waitFor(() => { expect(card(1).getByLabelText(t('scans.colour_bw'))).toBeEnabled(); });
    expect(picture.mock.calls.map(([page, , colour]) => `${page.id} ${colour}`)).toEqual(['q1 black_white']);
    expect(card(1).queryByText(t('scans.other_failed_bw'))).toBeNull();
    expect(screen.getByRole('button', { name: t('scans.all_bw') })).toBeEnabled();
  });
  it('it fails again: the same words and the same button stay', async () => {
    const { t, card } = await show(lang, new Set<ScanColour>(['black_white']));
    const again = await waitFor(() => card(1).getByRole('button', { name: t('scans.retry_other_bw', { n: 1 }) }));
    fireEvent.click(again);
    await waitFor(() => { expect(card(1).getByRole('button', { name: t('scans.retry_other_bw', { n: 1 }) })).toBeEnabled(); });
  });
  it('both failed: each has its own button, and both can be drawn again', async () => {
    const fails = new Set<ScanColour>(['grey', 'black_white']);
    const { t, card } = await show(lang, fails);
    await waitFor(() => { expect(screen.getByText(t('scans.make_picture_failed_grey', { n: 1 }))).toBeInTheDocument(); });
    fails.clear();
    fireEvent.click(screen.getByRole('button', { name: t('scans.on_page', { action: t('scans.retry_picture'), n: 1 }) }));
    await waitFor(() => { expect(card(1).getByRole('button', { name: t('scans.retry_other_bw', { n: 1 }) })).toBeEnabled(); });
    fireEvent.click(card(1).getByRole('button', { name: t('scans.retry_other_bw', { n: 1 }) }));
    await waitFor(() => { expect(card(1).getByLabelText(t('scans.colour_bw'))).toBeEnabled(); });
  });
  it('black and white is chosen and the grey picture fails after a turn: its button is there', async () => {
    const fails = new Set<ScanColour>();
    const { t, card } = await show(lang, fails);
    await waitFor(() => { expect(card(1).getByLabelText(t('scans.colour_bw'))).toBeEnabled(); });
    fireEvent.click(card(1).getByLabelText(t('scans.colour_bw')));
    fails.add('grey');
    fireEvent.click(card(1).getByRole('button', { name: t('scans.on_page', { action: t('scans.turn_right'), n: 1 }) }));
    const again = await waitFor(() => card(1).getByRole('button', { name: t('scans.retry_other_grey', { n: 1 }) }));
    expect(card(1).getByText(t('scans.other_failed_grey'))).toBeInTheDocument();
    fails.clear(); fireEvent.click(again);
    await waitFor(() => { expect(card(1).queryByText(t('scans.other_failed_grey'))).toBeNull(); });
  });
});
