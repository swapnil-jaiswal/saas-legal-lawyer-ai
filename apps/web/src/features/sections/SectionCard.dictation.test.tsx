// Dictate targets in the section card and the paragraph editor: in the box's own action row, before Revise or
// Save. Piece PB1 (the single Dictate bar): the label says which box it is (a numbered paragraph,
// '<section title>: what to change') and the box gives the Draft stage as its tab, so the bar can bring it on screen.
import type { RefObject } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Paragraph, SectionDraft, SectionSpec } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { SectionCard } from './SectionCard';
import { ParagraphEditor } from './ParagraphEditor';

type BoxProps = {
  boxKey: string; label?: string; tab?: string; maxLength?: number; disabled?: boolean; placement?: string;
  boxRef?: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
};
const boxes = vi.hoisted(() => new Map<string, BoxProps>());

// L1: keyed by mounted instance, not boxKey, so a repeated box (or a repeated key) is never collapsed into one entry.
vi.mock('../dictation/BoxDictation', async () => {
  const { useEffect, useId } = await import('react');
  const BoxDictation = (props: BoxProps) => {
    const id = useId();
    boxes.set(id, props);
    useEffect(() => () => { boxes.delete(id); }, [id]);
    return null;
  };
  return { BoxDictation };
});

const boxList = (): BoxProps[] => [...boxes.values()];
const boxFor = (boxKey: string): BoxProps => {
  const found = boxList().filter((box) => box.boxKey === boxKey);
  expect(found).toHaveLength(1);
  return found[0]!;
};

beforeEach(() => {
  boxes.clear();
});

const SPEC: SectionSpec = {
  id: 'grounds', document: 'petition', title: 'Grounds', source: 'model', requiresFacts: false, contextFrom: [],
};
const DRAFT: SectionDraft = {
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{
    rev: 1, createdAt: '2026-02-01T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'Some ground.', factIds: [], basis: null }],
  }],
};
const PARAGRAPH: Paragraph = { id: 'g1', text: 'Hello', factIds: [], basis: null };
const LABELS = new Map<string, string>();
const noop = vi.fn();
const renderText = (text: string): string => text;

const withLang = (ui: React.ReactElement, lang: 'en' | 'hi' = 'en') =>
  render(<UiLangProvider value={lang}>{ui}</UiLangProvider>);

const card = (busy: boolean) => (
  <SectionCard
    spec={SPEC}
    draft={DRAFT}
    labels={LABELS}
    render={renderText}
    busy={busy}
    instruction="Make it short"
    onGenerate={noop}
    onRevise={noop}
    onInstruction={noop}
    onSelectRevision={noop}
    onApprove={noop}
    onSetBasis={noop}
  />
);

describe('SectionCard Dictate targets', () => {
  it('gives the revision instruction box a target named for the section on the Draft stage', () => {
    withLang(card(false));
    expect(boxList()).toHaveLength(1);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
    expect(boxList()[0]).toMatchObject({
      boxKey: 'section:grounds:instruction',
      // Piece PB1: the label names the section's box, and the box names the Draft stage as its tab.
      label: 'Grounds: what to change',
      tab: 'draft',
      disabled: false,
    });
    expect(boxList()[0]!.placement).toBeUndefined();
    // L2: the section instruction's label is tied to the card's own instruction textbox.
    expect(boxFor('section:grounds:instruction').boxRef?.current)
      .toBe(screen.getByRole('textbox', { name: 'Tell Arzi what to change' }));
    expect(screen.getByRole('textbox', { name: 'Tell Arzi what to change' })).toBeInTheDocument();
    // No per-box Dictate strip is drawn any more; the single bar owns the button.
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('marks the instruction box disabled while the section is busy', () => {
    withLang(card(true));
    expect(boxList()).toHaveLength(1);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
    expect(boxList()[0]!.disabled).toBe(true);
  });

  it('names the box in Hindi', () => {
    withLang(card(false), 'hi');
    // Piece PB1: the section title as the card shows it, in the interface language.
    expect(boxList()[0]).toMatchObject({ label: 'आधार: क्या बदलना है', tab: 'draft' });
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
  });
});

const editor = (
  <ParagraphEditor paragraph={PARAGRAPH} label="4" render={renderText} disabled={false} onSave={noop} />
);

describe('ParagraphEditor Dictate targets', () => {
  it('gives the paragraph box a numbered target on the Draft stage', () => {
    withLang(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(boxList()).toHaveLength(1);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
    expect(boxList()[0]).toMatchObject({
      boxKey: 'paragraph:g1:text',
      // Piece PB1: the label names the paragraph by the number the draft shows, and the box names its tab.
      label: 'Paragraph 4',
      tab: 'draft',
      disabled: false,
    });
    expect(boxList()[0]!.placement).toBeUndefined();
    // L2: Paragraph 4's label is tied to the editor's own paragraph textbox.
    expect(boxFor('paragraph:g1:text').boxRef?.current)
      .toBe(screen.getByRole('textbox', { name: 'Paragraph text' }));
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('names the box in Hindi', () => {
    withLang(editor, 'hi');
    fireEvent.click(screen.getByRole('button', { name: 'संपादित करें' }));
    expect(boxList()[0]).toMatchObject({ boxKey: 'paragraph:g1:text', label: 'अनुच्छेद 4', tab: 'draft' });
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
  });
});
