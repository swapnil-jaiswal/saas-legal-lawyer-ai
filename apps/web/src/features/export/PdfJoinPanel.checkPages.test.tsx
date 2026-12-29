// In "One PDF per application" a check's page numbers must name the made file and that file's own pages, never
// joined numbers that no made file has. Single-file mode keeps the words it had.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join';
import type { Annexure } from '@arzi/core/matter';
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat';
import type { T } from '../../contractNext';
import { PdfJoinPanel } from './PdfJoinPanel';

const makeT = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = pdfJoinWords[key];
  const text = entry === undefined ? key : entry[lang];
  if (params === undefined) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
};

const A4 = { widthMm: 210, heightMm: 297 };
const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
};

const a1: Annexure = {
  id: 'a1', label: 'Annexure A-1', description: 'Notice to Zorvan Quillfeather', date: null, attached: true,
  scanned: false, application: 'stay',
};

const factsOf = (key: string): SourceFacts => {
  const pages = key === 'main' ? 2 : key === 'a1' ? 2 : 1;
  const rotated = key === 'main' ? [1] : key === 'a1' ? [2] : [];
  return {
    key, kind: 'pdf', pages, bytes: 1000, encrypted: false, damaged: false, signed: false,
    pageSizes: Array.from({ length: pages }, () => A4), rotated,
    textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true,
  };
};

const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' });

async function mount(settings: FilingSettings, lang: 'en' | 'hi' = 'en'): Promise<void> {
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'petition-zorvan-1.pdf', bytes: new Uint8Array([1]) }]);
  const read = vi.fn(async (key: string) => factsOf(key));
  render(<PdfJoinPanel t={makeT(lang)} annexures={[a1]} settings={settings} onChange={vi.fn()}
    draftTitle="Petition, Zorvan" save={vi.fn()} read={read} join={join} device="laptop" />);
  await userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']![lang] }))
}

describe('PdfJoinPanel, check pages name the file when one PDF is made per application', () => {
  it('names each file and its own page numbers in English', async () => {
    await mount({ ...DEFAULTS, oneFile: false, onePerApplication: true });
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.en), file('matter.pdf'));
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.annexure_file']!.en.replace('{label}', 'Annexure A-1')),
      file('a1.pdf'));
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.principal_file']!.en
      .replace('{application}', pdfJoinWords['pdf_join.application.stay']!.en)), file('stay.pdf'));
    const first = await screen.findByText('petition-zorvan-1.pdf: Pages 1');
    expect(first).toBeTruthy();
    expect(screen.getByText('petition-zorvan-2.pdf: Pages 3')).toBeTruthy();
    expect(screen.queryByText('Pages 1, 5')).toBeNull();
    cleanup();
  });

  it('names the file and its own pages in Hindi', async () => {
    await mount({ ...DEFAULTS, oneFile: false, onePerApplication: true }, 'hi');
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.hi), file('matter.pdf'));
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.annexure_file']!.hi.replace('{label}', 'Annexure A-1')),
      file('a1.pdf'));
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.principal_file']!.hi
      .replace('{application}', pdfJoinWords['pdf_join.application.stay']!.hi)), file('stay.pdf'));
    const first = await screen.findByText('petition-zorvan-1.pdf: पृष्ठ 1');
    expect(first).toBeTruthy();
    expect(screen.getByText('petition-zorvan-2.pdf: पृष्ठ 3')).toBeTruthy();
    cleanup();
  });

  it('keeps the words as they are for one file for the whole filing', async () => {
    await mount(DEFAULTS);
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.en), file('matter.pdf'));
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.annexure_file']!.en.replace('{label}', 'Annexure A-1')),
      file('a1.pdf'));
    const line = await screen.findByText('Pages 1, 4');
    expect(line).toBeTruthy();
    expect(screen.queryByText(/petition-zorvan-1\.pdf:/)).toBeNull();
  });
});
