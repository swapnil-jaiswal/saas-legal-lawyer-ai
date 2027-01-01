// A page chosen black and white by hand while the safe rule keeps it grey: one line and the grey picture beside it.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { NO_EDITS } from '@arzi/core/scans/contract';
import type { ScanPage } from '@arzi/core/scans/contract';
import { ScanPageCard } from './ScanPageCard';

const en = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
const page: ScanPage = {
  id: 'kept-grey', fileName: 'invented-scan.jpg', pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: 0.6,
  nativeLongSide: 900, hasText: false, render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }),
};
const same = 'data:image/png;base64,KEEPGREY';
const card = (colour: 'grey' | 'black_white') => (
  <ScanPageCard
    t={en}
    page={page}
    edits={NO_EDITS}
    n={1}
    first
    last
    pictures={{ grey: { status: 'ready', address: same }, black_white: { status: 'ready', address: same } }}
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
  />
);

afterEach(cleanup);

describe('a page chosen black and white by hand while kept grey', () => {
  it('shows one warning line with the grey picture beside it, and the choice stays theirs', () => {
    render(card('black_white'));
    const line = screen.getByTestId('scan-kept-grey');
    expect(line.textContent).toContain(en('scans.kept_grey_warning'));
    expect(en('scans.kept_grey_warning')).toBe('Faint print or a stamp may be lost');
    const beside = line.querySelector('img');
    expect(beside?.getAttribute('src')).toBe(same);
    expect((screen.getByRole('radio', { name: en('scans.colour_bw') }) as HTMLInputElement).checked).toBe(true);
  });

  it('shows the Hindi line when the screen is Hindi', () => {
    const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
    render(
      <ScanPageCard
        t={hi}
        page={page}
        edits={NO_EDITS}
        n={1}
        first
        last
        pictures={{ grey: { status: 'ready', address: same }, black_white: { status: 'ready', address: same } }}
        colour="black_white"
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
      />,
    );
    expect(screen.getByTestId('scan-kept-grey').textContent).toContain('हल्की छपाई या मुहर मिट सकती है');
  });

  it('shows no such line for a grey page', () => {
    render(card('grey'));
    expect(screen.queryByTestId('scan-kept-grey')).toBeNull();
  });
});
