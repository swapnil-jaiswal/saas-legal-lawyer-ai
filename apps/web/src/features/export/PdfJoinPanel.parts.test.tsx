// The parts limit counts every part the filing can hold: the paper, each annexure, and each application's principal
// paper slot. A paper slot not counted lets the button offer a filing the join refuses. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join';
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form';
import type { Annexure } from '@arzi/core/matter';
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

const annexure = (id: string): Annexure => ({
  id, label: `Annexure ${id}`, description: `Notice to Zorvan Quillfeather ${id}`, date: null, attached: true, scanned: false,
});

const setup = () => {
  const many: Annexure[] = Array.from({ length: 59 }, (_, at) => annexure(`a${at + 1}`));
  // One annexure names the stay application, so the panel shows a principal-paper slot for it: 1 paper + 59
  // annexures + 1 stay paper = 61 parts.
  many[0] = { ...many[0]!, application: 'stay' };
  const props: PdfJoinPanelProps = {
    t: makeT('en'), annexures: many, settings: DEFAULTS, onChange: vi.fn(), draftTitle: 'Petition, Zorvan',
    save: vi.fn(), read: vi.fn(), join: vi.fn(), device: 'laptop',
  };
  render(<PdfJoinPanel {...props} />);
};

describe('the parts limit counts the application paper slots', () => {
  it('names the filing as 61 parts and blocks it before any file is chosen', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }));
    expect(screen.getByText('This filing has 61 parts. This version joins at most 60.')).toBeInTheDocument();
    expect(screen.getByText('This filing is over a limit of this version, so it cannot be made here. Remove a part or fewer pages and try again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make the PDF' })).toBeDisabled();
    cleanup();
  });
});
