// A page chosen black and white by hand always shows the one warning line with the grey picture beside it, in
// English and Hindi, whatever is on the page. No rule keeps a page grey by itself.
import { readFileSync } from 'node:fs';
// The stylesheet is read below because the test page does not lay out.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { NO_EDITS } from '@arzi/core/scans/contract';
import type { ScanPage } from '@arzi/core/scans/contract';
import { ScanPageCard } from './ScanPageCard';
import type { ColourPictures } from './usePagePictures';

const en = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
const page: ScanPage = {
  id: 'chosen-bw', fileName: 'invented-scan.jpg', pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: 0.6,
  nativeLongSide: 900, hasText: false, render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }),
};
const greyPic = 'data:image/png;base64,GREY';
const bwPic = 'data:image/png;base64,BW';
const pictures: ColourPictures = {
  grey: { status: 'ready', address: greyPic },
  black_white: { status: 'ready', address: bwPic },
};
const card = (colour: 'grey' | 'black_white', t = en, pics: ColourPictures = pictures) => (
  <ScanPageCard
    t={t}
    page={page}
    edits={NO_EDITS}
    n={1}
    first
    last
    pictures={pics}
    colour={colour}
    colourReady
    paper="legal"
    trimOpen={false}
    disabled={false}
    onColour={() => undefined}
    onTurn={() => undefined}
    onMove={() => undefined}
    onRemove={() => undefined}
    onTrim={() => undefined}
    onEdit={() => undefined}
    onReset={() => undefined}
    onRetry={() => undefined}
  />
);
const LINE = 'Check faint print, stamps and signatures before you use black and white';
const LINE_HI = 'ब्लैक एंड व्हाइट चुनने से पहले हल्की छपाई, मुहर और हस्ताक्षर जाँच लें';

afterEach(cleanup);

describe('a page chosen black and white by hand', () => {
  it('shows the one warning line with the grey picture beside it', () => {
    render(card('black_white'));
    const line = screen.getByTestId('scan-kept-grey');
    expect(line.textContent).toContain(LINE);
    expect(en('scans.kept_grey_warning')).toBe(LINE);
    const beside = line.querySelector('img');
    expect(beside?.getAttribute('src')).toBe(greyPic);
    expect((screen.getByRole('radio', { name: en('scans.colour_bw') }) as HTMLInputElement).checked).toBe(true);
  });

  it('shows the Hindi line when the screen is Hindi', () => {
    const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
    render(card('black_white', hi));
    expect(screen.getByTestId('scan-kept-grey').textContent).toContain(LINE_HI);
  });

  it('shows no such line for a grey page', () => {
    render(card('grey'));
    expect(screen.queryByTestId('scan-kept-grey')).toBeNull();
  });

  it('shows the line as soon as black and white is chosen, before the grey picture is ready, and adds the picture when it arrives', () => {
    const waiting: ColourPictures = { grey: { status: 'wait' }, black_white: { status: 'wait' } };
    const view = render(card('black_white', en, waiting));
    const line = screen.getByTestId('scan-kept-grey');
    expect(line.textContent).toContain(LINE);
    expect(line.querySelector('img')).toBeNull();
    view.rerender(card('black_white', en, pictures));
    const both = screen.getByTestId('scan-kept-grey');
    expect(both.textContent).toContain(LINE);
    expect(both.querySelector('img')?.getAttribute('src')).toBe(greyPic);
  });

  it('shows the Hindi line before the grey picture is ready too', () => {
    const waiting: ColourPictures = { grey: { status: 'wait' }, black_white: { status: 'wait' } };
    const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
    render(card('black_white', hi, waiting));
    const line = screen.getByTestId('scan-kept-grey');
    expect(line.textContent).toContain(LINE_HI);
    expect(line.querySelector('img')).toBeNull();
  });

  it('keeps the line when the grey picture failed, and drops it only when the page is back to grey', () => {
    const failed: ColourPictures = { grey: { status: 'failed' }, black_white: { status: 'ready', address: bwPic } };
    const waiting: ColourPictures = { grey: { status: 'wait' }, black_white: { status: 'wait' } };
    const view = render(card('black_white', en, failed));
    expect(screen.getByTestId('scan-kept-grey').textContent).toContain(LINE);
    expect(screen.getByTestId('scan-kept-grey').querySelector('img')).toBeNull();
    view.rerender(card('grey', en, waiting));
    expect(screen.queryByTestId('scan-kept-grey')).toBeNull();
  });

  it('shows the line and the grey picture beside it on one line', () => {
    render(card('black_white'));
    const line = screen.getByTestId('scan-kept-grey');
    expect(line.tagName).toBe('DIV');
    expect(line.className).toContain('scans__kept-grey');
    const pic = line.querySelector('img');
    expect(pic?.className).toContain('scans__kept-grey-pic');
    // The stylesheet is read because the test page does not lay out: one flex line, with a small picture beside the words.
    const css = readFileSync(`${process.cwd()}/apps/web/src/features/scans/scans.css`, 'utf8');
    expect(/\.scans__kept-grey\s*\{[^}]*display:\s*flex/.test(css)).toBe(true);
    expect(/\.scans__kept-grey-pic\s*\{[^}]*width:\s*auto/.test(css)).toBe(true);
    expect(/\.scans__kept-grey-pic\s*\{[^}]*max-width:\s*\d+px/.test(css)).toBe(true);
  });
});
