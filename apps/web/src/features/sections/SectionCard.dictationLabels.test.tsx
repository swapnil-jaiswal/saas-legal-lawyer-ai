// Piece Q2 (Opus M1 / DeepSeek M2): a paragraph's Dictate label names its section, so two editors open on one Draft
// screen (Facts and Affidavit both number from 1) never carry the same label, and an unnumbered paragraph names its
// section and its position (or closing paragraph) instead of a bare "Paragraph text".
import type { ReactElement, RefObject } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { SectionCard } from './SectionCard';

type BoxProps = {
  boxKey: string; label?: string; tab?: string; placement?: string;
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
const uniqueKeys = (): void => {
  const keys = boxList().map((box) => box.boxKey);
  expect(new Set(keys).size).toBe(keys.length);
};
const paragraphLabels = (): string[] =>
  boxList().filter((box) => box.boxKey.startsWith('paragraph:')).map((box) => box.label ?? '');

beforeEach(() => {
  boxes.clear();
});

const noop = vi.fn();
const asText = (text: string): string => text;

const spec = (id: SectionSpec['id'], title: string, document: SectionSpec['document'] = 'petition'): SectionSpec => ({
  id, document, title, source: 'model', requiresFacts: false, contextFrom: [],
});

const draftOf = (sectionId: string, paragraphs: readonly { id: string; text: string }[]): SectionDraft => ({
  sectionId,
  status: 'drafted',
  currentRev: 1,
  staleBecause: null,
  revisions: [{
    rev: 1,
    createdAt: '2026-02-01T10:00:00.000Z',
    instruction: null,
    model: null,
    promptVersion: null,
    paragraphs: paragraphs.map((p) => ({ id: p.id, text: p.text, factIds: [], basis: null })),
  }],
});

const withLang = (ui: ReactElement, lang: 'en' | 'hi' = 'en') =>
  render(<UiLangProvider value={lang}>{ui}</UiLangProvider>);

const openAllEditors = async (sectionId: string, count: number, editName = 'Edit'): Promise<void> => {
  const card = document.getElementById(`section-${sectionId}`);
  expect(card).not.toBeNull();
  for (let i = 0; i < count; i += 1) {
    await userEvent.click(within(card as HTMLElement).getAllByRole('button', { name: editName })[0]!);
  }
};

const card = (
  sectionSpec: SectionSpec,
  sectionDraft: SectionDraft,
  labels: ReadonlyMap<string, string>,
) => (
  <SectionCard
    spec={sectionSpec}
    draft={sectionDraft}
    labels={labels}
    render={asText}
    busy={false}
    instruction=""
    onGenerate={noop}
    onRevise={noop}
    onInstruction={noop}
    onSelectRevision={noop}
    onApprove={noop}
    onSetBasis={noop}
    onEditParagraph={noop}
  />
);

describe('ParagraphEditor Dictate labels on one Draft screen', () => {
  it('names the section for Facts and Affidavit editors open together, and no label repeats', async () => {
    const labels = new Map([['f1', '1'], ['f2', '2'], ['a1', '1']]);
    withLang(
      <>
        {card(spec('facts', 'Facts'), draftOf('facts', [
          { id: 'f1', text: 'First fact.' },
          { id: 'f2', text: 'Second fact.' },
        ]), labels)}
        {card(spec('affidavit', 'Affidavit'), draftOf('affidavit', [
          { id: 'a1', text: 'First sworn fact.' },
        ]), labels)}
      </>,
    );
    await openAllEditors('facts', 2);
    await openAllEditors('affidavit', 1);

    expect(screen.getAllByRole('textbox', { name: 'Paragraph text' })).toHaveLength(3);
    uniqueKeys();
    const textboxLabels = new Map(boxList().map((box) => [box.boxKey, box.label ?? '']));
    expect(textboxLabels.get('paragraph:facts:f1:text')).toBe('Facts: paragraph 1');
    expect(textboxLabels.get('paragraph:facts:f2:text')).toBe('Facts: paragraph 2');
    expect(textboxLabels.get('paragraph:affidavit:a1:text')).toBe('Affidavit: paragraph 1');
    const all = boxList().map((box) => box.label ?? '');
    expect(new Set(all).size).toBe(all.length);
    for (const box of boxList()) expect(box.placement).toBeUndefined();
    // No per-box Dictate strip is drawn any more; the single bar owns the button.
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('names the section in Hindi', async () => {
    const labels = new Map([['f1', '1'], ['a1', '1']]);
    withLang(
      <>
        {card(spec('facts', 'Facts'), draftOf('facts', [{ id: 'f1', text: 'First fact.' }]), labels)}
        {card(spec('affidavit', 'Affidavit'), draftOf('affidavit', [{ id: 'a1', text: 'First sworn fact.' }]), labels)}
      </>,
      'hi',
    );
    await openAllEditors('facts', 1, 'संपादित करें');
    await openAllEditors('affidavit', 1, 'संपादित करें');
    expect(paragraphLabels()).toEqual(expect.arrayContaining([
      'तथ्य: अनुच्छेद 1',
      'शपथपत्र: अनुच्छेद 1',
    ]));
    uniqueKeys();
  });

  it('uses the section title and position for an unnumbered section such as Synopsis', async () => {
    const labels = new Map<string, string>();
    withLang(card(spec('synopsis', 'Synopsis'), draftOf('synopsis', [
      { id: 's1', text: 'First synopsis paragraph.' },
      { id: 's2', text: 'Second synopsis paragraph.' },
    ]), labels));
    await openAllEditors('synopsis', 2);
    expect(paragraphLabels()).toEqual(expect.arrayContaining([
      'Synopsis: paragraph 1', 'Synopsis: paragraph 2',
    ]));
    expect(paragraphLabels()).not.toContain('Paragraph text');
    uniqueKeys();
  });

  it('calls the unnumbered last paragraph of a numbered section its closing paragraph', async () => {
    const labels = new Map([['s1', '1']]);
    withLang(card(spec('stay_application', 'Application for stay', 'stay'), draftOf('stay_application', [
      { id: 's1', text: 'First numbered paragraph.' },
      { id: 's2', text: 'Closing prayer.' },
    ]), labels));
    await openAllEditors('stay_application', 2);
    expect(paragraphLabels()).toEqual(expect.arrayContaining([
      'Application for stay: paragraph 1', 'Application for stay: closing paragraph',
    ]));
    uniqueKeys();
  });
});
