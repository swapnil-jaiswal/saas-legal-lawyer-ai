// Expects export SectionsScreen: React component taking SectionsScreenProps (apps/web/src/contract.ts) from './SectionsScreen'.
// Labels: tabs "Petition" and "Stay application" (document switch); one region per section of the current document,
// named by SectionSpec.title and holding a heading with that title, in catalogue order; a "Draft this section" button only on
// model-built sections (disabled while busy is that section); a "Check for contradictions" button; error text in an
// element with role alert. Per-section card labels are listed in SectionCard.test.tsx.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { SectionsScreenProps } from '../../contract';
import type { SectionSpec } from '@arzi/core/matter';

const modPath = './SectionsScreen';
// The screen also takes the workspace's instruction map (finding 6); the contract type does not name it yet.
type ScreenProps = SectionsScreenProps & {
  instructions?: Readonly<Record<string, string>>;
  onInstruction?(id: string, text: string): void;
  focusParagraph?: { sectionId: string; paragraphId: string; nonce: number } | null;
};
const { SectionsScreen } = (await import(/* @vite-ignore */ modPath)) as { SectionsScreen: ComponentType<ScreenProps> };

const spec = (id: SectionSpec['id'], document: SectionSpec['document'], title: string, source: SectionSpec['source']): SectionSpec =>
  ({ id, document, title, source, requiresFacts: false, contextFrom: [] });
const catalogue: SectionSpec[] = [spec('cause_title', 'petition', 'Cause title', 'code'), spec('synopsis', 'petition', 'Synopsis', 'model'),
  spec('list_of_dates', 'petition', 'List of dates', 'code'), spec('grounds', 'petition', 'Grounds', 'model'),
  spec('stay_application', 'stay', 'Stay application', 'model')];

function setup(over: Partial<ScreenProps> = {}) {
  const props: ScreenProps = { catalogue, document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(),
    render: (t) => t, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over };
  render(<SectionsScreen {...props} />);
  return props;
}
const region = (name: string) => screen.getByRole('region', { name });

describe('SectionsScreen', () => {
  it('answers the contradiction check beside its button, with the way to the findings', async () => {
    const onOpenQuestions = vi.fn();
    const more = { contradictionsFound: 2, onOpenQuestions } as Partial<ScreenProps>;
    setup(more);
    expect(screen.getByText('2 contradictions found')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'See them in the questions in the Draft stage' }));
    expect(onOpenQuestions).toHaveBeenCalledTimes(1);
  });

  it('says the check does not cover a document type it cannot read', () => {
    setup({ contradictionsFound: 0, contradictionCoverage: 'partial' } as Partial<ScreenProps>);
    expect(screen.getByText(/reads only some sections of this draft/)).toBeInTheDocument();
    expect(screen.queryByText('No contradictions found in the drafted paragraphs')).not.toBeInTheDocument();
  });

  it('says the check reads nothing of a document none of whose sections it knows', () => {
    setup({ contradictionsFound: 0, contradictionCoverage: 'none' } as Partial<ScreenProps>);
    expect(screen.getByText(/reads none of the sections of this draft/)).toBeInTheDocument();
    expect(screen.queryByText(/only some sections/)).not.toBeInTheDocument();
    expect(screen.queryByText('No contradictions found in the drafted paragraphs')).not.toBeInTheDocument();
  });

  it('says the answer again on a second press, a moment after clearing it', () => {
    vi.useFakeTimers();
    try {
      setup({ contradictionsFound: 0, contradictionCoverage: 'full' } as Partial<ScreenProps>);
      const status = () => document.querySelector('p[role="status"].visually-hidden');
      fireEvent.click(screen.getByRole('button', { name: 'Check for contradictions' }));
      act(() => { vi.advanceTimersByTime(150); });
      expect(status()?.textContent).toBe('No contradictions found in the drafted paragraphs');
      fireEvent.click(screen.getByRole('button', { name: 'Check for contradictions' }));
      expect(status()?.textContent).toBe('');
      act(() => { vi.advanceTimersByTime(150); });
      expect(status()?.textContent).toBe('No contradictions found in the drafted paragraphs');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the count and the way to the findings on a document checked in part', () => {
    setup({ contradictionsFound: 2, contradictionCoverage: 'partial', onOpenQuestions: () => {} } as Partial<ScreenProps>);
    expect(screen.getByText(/2 contradictions found/)).toBeInTheDocument();
    expect(screen.getByText(/reads only some sections/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See them in the questions in the Draft stage' })).toBeInTheDocument();
  });

  it('says nothing about contradictions before the check is pressed', () => {
    setup();
    expect(screen.queryByText(/contradictions? found/i)).not.toBeInTheDocument();
  });

  it('lists the current document\'s sections in catalogue order', () => {
    setup();
    const titles = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(titles.filter((t) => ['Cause title', 'Synopsis', 'List of dates', 'Grounds'].includes(t ?? '')))
      .toEqual(['Cause title', 'Synopsis', 'List of dates', 'Grounds']);
    expect(screen.queryByRole('region', { name: 'Stay application' })).not.toBeInTheDocument();
  });

  it('shows the stay document when it is current', () => {
    setup({ document: 'stay' });
    expect(region('Stay application')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Grounds' })).not.toBeInTheDocument();
  });

  it('the document switch reaches onDocument', async () => {
    const p = setup();
    await userEvent.click(screen.getByRole('tab', { name: 'Stay application' }));
    expect(p.onDocument).toHaveBeenCalledWith('stay');
  });

  it('the document tab list moves with the arrow keys, Home and End, and keeps one tab stop', () => {
    const p = setup();
    const list = screen.getByRole('tablist', { name: 'Document' });
    expect(screen.getByRole('tab', { name: 'Petition' }).getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('tab', { name: 'Stay application' }).getAttribute('tabindex')).toBe('-1');

    // The screen is controlled: the document stays 'petition' here, so the moves start from index 0.
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(p.onDocument).toHaveBeenCalledWith('stay');
    fireEvent.keyDown(list, { key: 'End' });
    expect(p.onDocument).toHaveBeenLastCalledWith('stay');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(p.onDocument).toHaveBeenLastCalledWith('petition');
  });

  it('code-built sections have no Draft this section', () => {
    setup();
    expect(within(region('Cause title')).queryByRole('button', { name: /^Draft this section / })).not.toBeInTheDocument();
    expect(within(region('List of dates')).queryByRole('button', { name: /^Draft this section / })).not.toBeInTheDocument();
  });

  it('Draft this section on a model section calls onGenerate with its id', async () => {
    const p = setup();
    await userEvent.click(within(region('Grounds')).getByRole('button', { name: /^Draft this section / }));
    expect(p.onGenerate).toHaveBeenCalledWith('grounds');
  });

  it('Draft this section is disabled while that section is busy', () => {
    setup({ busy: 'synopsis' });
    expect(within(region('Synopsis')).getByRole('button', { name: /^Draft this section / })).toBeDisabled();
  });

  it('shows the error', () => {
    setup({ error: 'The model did not answer' });
    expect(screen.getByRole('alert')).toHaveTextContent('The model did not answer');
  });

  it('asks for a contradiction check', async () => {
    const p = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Check for contradictions' }));
    expect(p.onAnalyzeContradictions).toHaveBeenCalledTimes(1);
  });
});

// Finding 6: the pending instruction is the workspace's, for each section, so a card that is unmounted and mounted
// again (another document, another tab) reads it back, and every keystroke leaves through onInstruction.
describe('SectionsScreen: the revision instruction', () => {
  const at = '2026-12-13T10:00:00.000Z';
  const grounds = { sectionId: 'grounds' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g1', text: 'The notice was served.', factIds: [], basis: null }] }] };
  const props = (over: Partial<ScreenProps> = {}): ScreenProps => ({ catalogue, document: 'petition', onDocument: vi.fn(),
    sections: { grounds }, labels: new Map(), render: (t) => t, baseParagraphs: () => [], busy: null, error: null,
    onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), onInstruction: vi.fn(), ...over });
  const box = () => within(region('Grounds')).getByRole('textbox', { name: 'Tell Arzi what to change' });

  it('reports every keystroke to the workspace', () => {
    const p = props();
    render(<SectionsScreen {...p} instructions={{}} />);
    fireEvent.change(box(), { target: { value: 'Say the notice was posted' } });
    expect(p.onInstruction).toHaveBeenCalledWith('grounds', 'Say the notice was posted');
  });

  it('reads the instruction back after the document is switched away and back', () => {
    const p = props();
    const held = { grounds: 'Say the notice was posted' };
    const { rerender } = render(<SectionsScreen {...p} instructions={held} />);
    expect(box()).toHaveValue('Say the notice was posted');
    rerender(<SectionsScreen {...p} instructions={held} document="stay" />);
    expect(screen.queryByRole('region', { name: 'Grounds' })).not.toBeInTheDocument();
    rerender(<SectionsScreen {...p} instructions={held} />);
    expect(box()).toHaveValue('Say the notice was posted');
  });
});

// Decision 5: a contradiction's button brings the advocate to its paragraph, scrolled into view and focused.
describe('SectionsScreen: opening a paragraph', () => {
  const at = '2026-12-13T10:00:00.000Z';
  const grounds = { sectionId: 'grounds' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g1', text: 'The notice was served.', factIds: [], basis: null },
        { id: 'g2', text: 'The order followed.', factIds: [], basis: null }] }] };
  const stay = { sectionId: 'stay_application' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 's1', text: 'Stay is sought.', factIds: [], basis: null }] }] };
  const props = (over: Partial<ScreenProps> = {}): ScreenProps => ({ catalogue, document: 'petition', onDocument: vi.fn(),
    sections: { grounds, stay_application: stay }, labels: new Map(), render: (t) => t, baseParagraphs: () => [],
    busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over });

  it('scrolls the asked paragraph into view and gives it the focus when the request changes', () => {
    const scrolled: Element[] = [];
    const original = HTMLElement.prototype.scrollIntoView;
    const had = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'scrollIntoView');
    const spy = vi.fn(function (this: HTMLElement) { scrolled.push(this); });
    HTMLElement.prototype.scrollIntoView = spy as unknown as typeof original;
    try {
      const p = props();
      const { rerender } = render(<SectionsScreen {...p}
        focusParagraph={{ sectionId: 'grounds', paragraphId: 'g1', nonce: 1 }} />);
      const first = document.getElementById('paragraph-g1');
      expect(first).not.toBeNull();
      expect(first?.tabIndex).toBe(-1);
      expect(document.activeElement).toBe(first);
      expect(scrolled).toEqual([first]);

      rerender(<SectionsScreen {...p}
        focusParagraph={{ sectionId: 'grounds', paragraphId: 'g2', nonce: 2 }} />);
      const second = document.getElementById('paragraph-g2');
      expect(document.activeElement).toBe(second);
      expect(scrolled).toEqual([first, second]);

      // The same nonce is the same request: a re-render does not drag the focus back.
      rerender(<SectionsScreen {...p}
        focusParagraph={{ sectionId: 'grounds', paragraphId: 'g1', nonce: 2 }} />);
      expect(document.activeElement).toBe(second);
    } finally {
      if (had) HTMLElement.prototype.scrollIntoView = original;
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });

  it('scrolls the section card into view and focuses its heading when the paragraph id is empty', () => {
    const scrolled: Element[] = [];
    const original = HTMLElement.prototype.scrollIntoView;
    const had = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'scrollIntoView');
    const spy = vi.fn(function (this: HTMLElement) { scrolled.push(this); });
    HTMLElement.prototype.scrollIntoView = spy as unknown as typeof original;
    try {
      const p = props();
      render(<SectionsScreen {...p} focusParagraph={{ sectionId: 'grounds', paragraphId: '', nonce: 4 }} />);
      const heading = document.querySelector('#section-grounds h2');
      expect(heading).not.toBeNull();
      expect(document.activeElement).toBe(heading);
      expect(scrolled).toEqual([heading]);
    } finally {
      if (had) HTMLElement.prototype.scrollIntoView = original;
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });

  it('asks for the paragraph\'s own document when another document is shown', () => {
    const p = props({ document: 'petition' });
    const { rerender } = render(<SectionsScreen {...p}
      focusParagraph={{ sectionId: 'stay_application', paragraphId: 's1', nonce: 3 }} />);
    expect(p.onDocument).toHaveBeenCalledWith('stay');
    rerender(<SectionsScreen {...p} document="stay"
      focusParagraph={{ sectionId: 'stay_application', paragraphId: 's1', nonce: 3 }} />);
    expect(document.activeElement).toBe(document.getElementById('paragraph-s1'));
  });
});

describe('SectionsScreen: a refused draft at its card', () => {
  it('shows the red line once, inside that section card, focused; none at the top of the page', () => {
    setup({ sectionError: { sectionId: 'grounds', text: 'A sworn section needs a basis.' } } as Partial<ScreenProps>);
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    const grounds = region('Grounds');
    expect(grounds).toContainElement(alerts[0]!);
    expect(alerts[0]).toHaveTextContent('A sworn section needs a basis.');
    expect(document.activeElement).toBe(alerts[0]);
  });
});
