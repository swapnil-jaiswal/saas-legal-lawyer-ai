// Final design check, item 2: the paragraph editor's notes are one 14 px block under the box and its list of
// citations, above Save, on a laptop and a phone alike. The box itself holds the stored words, full marks and all.
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Paragraph } from '@arzi/core/matter';
import { ParagraphEditor, resetPendingParagraphEdits } from './ParagraphEditor';

const MARK = '{{cite:au1#p1}}';
const renderText = (text: string): string => text.replace(MARK, '(2001) 1 INV 1');
const onSave = (): void => {};
const paragraph = (text: string): Paragraph => ({ id: 'p1', text, factIds: [], basis: null });

function Editor({ text }: { text: string }) {
  return (
    <ParagraphEditor paragraph={paragraph(text)} label="1" sectionId="facts" render={renderText} disabled={false}
      onSave={onSave} open />
  );
}

const box = () => screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
const follows = (a: Node, b: Node): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
const NOTES = [
  'A blank line starts a new numbered paragraph.',
  'Marks of an authority and of a paragraph stay in the text.',
  'New words lapse the approval and the citation checks made on this paragraph.',
];

beforeEach(() => {
  resetPendingParagraphEdits();
});

describe('the notes under the box', () => {
  it('are one 14 px block under the box and the citation list, above Save', () => {
    const stored = `The appeal failed as held ${MARK}.`;
    render(<Editor text={stored} />);
    // The box shows the stored words, the full mark in them.
    expect(box().value).toBe(stored);
    const block = document.querySelector('[data-editor-notes]') as HTMLElement;
    expect(block).not.toBeNull();
    expect(block.style.fontSize).toBe('0.875rem');
    const notes = [...block.querySelectorAll('p')];
    expect(notes.map((p) => p.textContent)).toEqual(NOTES);
    for (const note of notes) {
      expect(note.style.fontSize).toBe('0.875rem');
      expect(note.className).toContain('paragraph-editor__note');
    }
    // No note is left anywhere else in the editor: the block's three, the list of citations and the read-only status
    // line, which stays mounted and empty while the box can be typed in.
    const status = document.querySelector('[data-drafting-note]') as HTMLElement;
    expect(status.textContent).toBe('');
    expect(document.querySelectorAll('.paragraph-editor__note')).toHaveLength(notes.length + 2);
    expect(document.querySelectorAll('[data-cites].paragraph-editor__note')).toHaveLength(1);
    const list = screen.getByRole('list', { name: 'Citations in this paragraph:' });
    expect(follows(box(), list)).toBe(true);
    expect(follows(list, block)).toBe(true);
    expect(follows(block, screen.getByRole('button', { name: 'Save' }))).toBe(true);
  });

  it('stand right under the box when the paragraph holds no citation', () => {
    render(<Editor text="The petitioner was appointed." />);
    expect(screen.queryByRole('list', { name: 'Citations in this paragraph:' })).toBeNull();
    const block = document.querySelector('[data-editor-notes]') as HTMLElement;
    expect([...block.querySelectorAll('p')].map((p) => p.textContent)).toEqual(NOTES);
    // Only the empty read-only status line stands between the box and the block.
    const status = box().nextElementSibling as HTMLElement;
    expect(status.dataset.draftingNote).toBe('');
    expect(status.textContent).toBe('');
    expect(status.nextElementSibling).toBe(block);
    expect(follows(block, screen.getByRole('button', { name: 'Save' }))).toBe(true);
    expect(document.querySelectorAll('.paragraph-editor__note')).toHaveLength(4);
  });
});
