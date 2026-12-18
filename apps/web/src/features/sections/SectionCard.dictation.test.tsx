// Dictate in the section card and the paragraph editor: first in the box's own action row, just before Revise or
// Save, with the bar placement and a label naming the box.
import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Paragraph, SectionDraft, SectionSpec } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { SectionCard } from './SectionCard';
import { ParagraphEditor } from './ParagraphEditor';

vi.mock('../dictation/BoxDictation', () => ({
  BoxDictation: (props: { placement?: string; label?: string; maxLength?: number }) =>
    createElement(
      'div',
      {
        className: props.placement === 'bar' ? 'box-dictation box-dictation--bar' : 'box-dictation',
        'data-placement': props.placement ?? 'under',
        'data-label': props.label ?? '',
        'data-max': props.maxLength === undefined ? '' : String(props.maxLength),
      },
      createElement('button', { type: 'button' }, 'Dictate'),
    ),
}));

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

const card = (
  <SectionCard
    spec={SPEC}
    draft={DRAFT}
    labels={LABELS}
    render={renderText}
    busy={false}
    instruction="Make it short"
    onGenerate={noop}
    onRevise={noop}
    onInstruction={noop}
    onSelectRevision={noop}
    onApprove={noop}
    onSetBasis={noop}
  />
);

describe('SectionCard Dictate placement', () => {
  it('puts Dictate first in the Revise row, before Revise, with the bar placement and the box label', () => {
    withLang(card);
    const revise = screen.getByRole('button', { name: 'Revise' });
    const row = revise.parentElement!;
    const dictation = row.firstElementChild!;
    expect(dictation).toHaveClass('box-dictation', 'box-dictation--bar');
    expect(dictation).toHaveAttribute('data-placement', 'bar');
    expect(dictation).toHaveAttribute('data-label', 'Revision instruction');
    expect(revise.previousElementSibling).toBe(dictation);
    const box = screen.getByRole('textbox', { name: 'Revision instruction' });
    expect(box.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false);
  });

  it('names the box in Hindi', () => {
    withLang(card, 'hi');
    const revise = screen.getByRole('button', { name: 'संशोधित करें' });
    expect(revise.parentElement!.firstElementChild).toHaveAttribute('data-label', 'संस्करण के लिए निर्देश');
  });
});

const editor = (
  <ParagraphEditor paragraph={PARAGRAPH} label="1" render={renderText} disabled={false} onSave={noop} />
);

describe('ParagraphEditor Dictate placement', () => {
  it('puts Dictate first in the Save/Cancel row, before Save, with the bar placement and the box label', () => {
    withLang(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const save = screen.getByRole('button', { name: 'Save' });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const row = save.parentElement!;
    const dictation = row.firstElementChild!;
    expect(dictation).toHaveClass('box-dictation', 'box-dictation--bar');
    expect(dictation).toHaveAttribute('data-placement', 'bar');
    expect(dictation).toHaveAttribute('data-label', 'Paragraph text');
    expect(Array.from(row.children)).toEqual([dictation, save, cancel]);
    const box = screen.getByRole('textbox', { name: 'Paragraph text' });
    expect(box.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false);
  });

  it('names the box in Hindi', () => {
    withLang(editor, 'hi');
    fireEvent.click(screen.getByRole('button', { name: 'संपादित करें' }));
    const save = screen.getByRole('button', { name: 'सहेजें' });
    expect(save.parentElement!.firstElementChild).toHaveAttribute('data-label', 'अनुच्छेद का पाठ');
  });
});
