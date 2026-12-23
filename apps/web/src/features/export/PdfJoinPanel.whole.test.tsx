// A whole number only: the number boxes take a page number and a size limit in whole MB, and a fraction typed into
// either is cut to a whole number so the box never shows a value the filing does not keep. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join';
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form';
import type { FilingSettings } from '@arzi/core/pdfJoinFormat';
import type { UiCatalogue } from '@arzi/core/signaturesNext';
import type { PdfJoinPanelProps } from '../../contractS3B';
import type { T } from '../../contractNext';
import { PdfJoinPanel } from './PdfJoinPanel';

const ALL_WORDS: UiCatalogue = { ...pagesFormWords, ...pdfJoinWords };
const makeT = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = ALL_WORDS[key];
  const text = entry === undefined ? key : entry[lang];
  if (params === undefined) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
};

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
};

const setup = () => {
  const onChange = vi.fn<(next: FilingSettings | null) => void>();
  const props: PdfJoinPanelProps = {
    t: makeT('en'), annexures: [], settings: DEFAULTS, onChange, draftTitle: 'Petition, Zorvan',
    save: vi.fn(), read: vi.fn(), join: vi.fn(), device: 'laptop',
  };
  render(<PdfJoinPanel {...props} />);
  return { onChange };
};

const openPanel = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }));
};

describe('a whole number only in the number boxes', () => {
  it('cuts a fraction in the first page number to a whole number', async () => {
    const { onChange } = setup();
    await openPanel();
    const box = screen.getByLabelText('Number printed on the first page') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '2.5' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, numberStart: 2 });
    expect(box.value).toBe('2');
    cleanup();
  });

  it('cuts a fraction in the size limit to whole MB', async () => {
    const { onChange } = setup();
    await openPanel();
    const box = screen.getByLabelText('Size limit in MB') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '1.5' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, sizeLimitMb: 1 });
    expect(box.value).toBe('1');
    cleanup();
  });
});
