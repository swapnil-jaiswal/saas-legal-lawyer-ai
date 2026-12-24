// Accessibility of the PDF join panel: the open control names the region it shows, every "Filed with" select
// has its own label and points at its part heading, the per-application tick box has a label and a full touch
// target, the signing notice is a note, a blocked Make button names its reason, and no control takes a
// positive tabIndex.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
};
const A4 = { widthMm: 210, heightMm: 297 };
const facts = (key: string): SourceFacts => ({
  key, kind: 'pdf', pages: 1, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: [A4], rotated: [], textPages: [1], textChecked: true,
});
const a1: Annexure = { id: 'a1', label: 'Annexure A-1', description: 'Notice', date: null, attached: true, scanned: false };

function setup() {
  const onChange = vi.fn<(next: FilingSettings | null) => void>();
  const onAnnexureChange = vi.fn<(next: Annexure[]) => void>();
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1]) }]);
  render(<PdfJoinPanel t={makeT('en')} annexures={[a1]} settings={DEFAULTS} onChange={onChange}
    onAnnexureChange={onAnnexureChange} docType="petition" draftTitle="Petition, Zorvan"
    save={vi.fn()} read={vi.fn(async (key: string) => facts(key))} join={join} device="laptop" />);
  return { onChange, onAnnexureChange };
}

const open = async (): Promise<void> => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }));
const rowOf = (text: string): HTMLElement =>
  screen.getAllByRole('listitem').find((row) => within(row).queryByText(text) !== null)!;

describe('PdfJoinPanel accessibility', () => {
  it('names the open control, the hidden body and the region while open', async () => {
    setup();
    const toggle = screen.getByRole('button', { name: 'One PDF for e-filing' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const bodyId = toggle.getAttribute('aria-controls');
    expect(bodyId).not.toBeNull();
    expect(document.getElementById(bodyId!)).toHaveAttribute('hidden');
    await open();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'One PDF for e-filing' })).toBeInTheDocument();
    expect(document.getElementById(bodyId!)).not.toHaveAttribute('hidden');
  });

  it('labels each "Filed with" select and describes it with its part heading', async () => {
    setup();
    await open();
    for (const part of ['Petition, Zorvan', 'Annexure A-1']) {
      const row = rowOf(part);
      const select = within(row).getByRole('combobox', { name: 'Filed with' });
      expect(select.id).not.toBe('');
      expect(row.querySelector(`label[for="${select.id}"]`)).toHaveTextContent('Filed with');
      const describedBy = select.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      const heading = document.getElementById(describedBy!);
      expect(heading).not.toBeNull();
      expect(heading).toHaveTextContent(part);
    }
    const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('labels "One PDF per application", gives it a full touch target and toggles it by keyboard', async () => {
    const { onChange } = setup();
    await open();
    const box = screen.getByLabelText('One PDF per application') as HTMLInputElement;
    expect(box).not.toBeChecked();
    expect(document.querySelector(`label[for="${box.id}"]`)).toHaveTextContent('One PDF per application');
    expect((document.querySelector(`label[for="${box.id}"]`) as HTMLElement).style.minHeight)
      .toContain('var(--tap-min, 44px)');
    box.focus();
    await userEvent.keyboard(' ');
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ onePerApplication: true, oneFile: false }));
  });

  it('shows the digital-signature notice as a note and ties a blocked Make button to its reason', async () => {
    setup();
    await open();
    const notice = pdfJoinWords['pdf_join.sign_notice']!.en;
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent(notice);
    const make = screen.getByRole('button', { name: 'Make the PDF' });
    expect(make).toBeDisabled();
    const describedBy = make.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    // aria-describedby is a list of ids: the blocked line is one of them, and the reason for the missing file another.
    const reasons = describedBy!.split(' ').map((one) => document.getElementById(one));
    expect(reasons.every((node) => node !== null)).toBe(true);
    expect(reasons.map((node) => node?.textContent ?? '')).toContain(pdfJoinWords['pdf_join.blocked']!.en);
    expect(reasons.map((node) => node?.textContent ?? '')).toContain(pdfJoinWords['pdf_join.make_missing']!.en);
    // The reason sits in a live region that is already present when the panel opens.
    const reason = reasons.find((node) => node?.textContent === pdfJoinWords['pdf_join.make_missing']!.en);
    expect(reason).toHaveAttribute('role', 'status');
    expect(reason).toHaveAttribute('aria-live', 'polite');
  });

  it('keeps tab order natural with no positive tabIndex', async () => {
    setup();
    await open();
    const controls = Array.from(document.querySelectorAll<HTMLElement>('input, select, textarea, button'));
    for (const control of controls) {
      const tabIndex = control.getAttribute('tabindex');
      expect(tabIndex === null || Number(tabIndex) <= 0).toBe(true);
    }
  });
});

describe('PdfJoinPanel number boxes', () => {
  it('takes a first page number typed in Devanagari digits', async () => {
    const { onChange } = setup();
    await open();
    const box = screen.getByRole('textbox', { name: 'Number printed on the first page' });
    await userEvent.clear(box);
    await userEvent.type(box, '१०१');
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULTS, numberStart: 101 });
  });

  it('shows the number in force again when the box is left holding something else', async () => {
    const Kept = () => {
      const [settings, setSettings] = useState<FilingSettings | null>(DEFAULTS);
      return <PdfJoinPanel t={makeT('en')} annexures={[a1]} settings={settings} onChange={setSettings}
        onAnnexureChange={vi.fn()} docType="petition" draftTitle="Petition, Zorvan" save={vi.fn()}
        read={vi.fn(async (key: string) => facts(key))} join={vi.fn(async () => [])} device="laptop" />;
    };
    render(<Kept />);
    await open();
    const box = screen.getByRole('textbox', { name: 'Number printed on the first page' });
    await userEvent.clear(box);
    await userEvent.type(box, '5,5');
    await userEvent.tab();
    expect(box).toHaveValue('5');
  });
});
