// Piece Q2 (revealer contract): SectionCard registers revealers with useDictationRevealer for its paragraphs'
// 'paragraph:' boxKeys (opening that paragraph's editor) and for its 'section:<id>:instruction' box, so "Show
// <label>" can reopen a folded box.
import type { RefObject } from 'react';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { DictationTargetContext } from '../dictation/dictationBar';
import type { DictationRevealer, DictationTargetRegistry } from '../dictation/dictationBar';
import { SectionCard } from './SectionCard';

type BoxProps = {
  boxKey: string; label?: string; tab?: string; disabled?: boolean; placement?: string;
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

const revealers = new Map<string, DictationRevealer>();
const register = vi.fn(() => () => {});
const registry: DictationTargetRegistry = {
  register,
  targetKey: null,
  registerRevealer: (prefix, reveal) => {
    revealers.set(prefix, reveal);
    return () => {
      if (revealers.get(prefix) === reveal) revealers.delete(prefix);
    };
  },
};

beforeEach(() => {
  revealers.clear();
  boxes.clear();
  register.mockClear();
});

const SPEC: SectionSpec = {
  id: 'facts', document: 'petition', title: 'Facts', source: 'model', requiresFacts: false, contextFrom: [],
};
const DRAFT: SectionDraft = {
  sectionId: 'facts',
  status: 'drafted',
  currentRev: 1,
  staleBecause: null,
  revisions: [{
    rev: 1,
    createdAt: '2026-02-01T10:00:00.000Z',
    instruction: null,
    model: null,
    promptVersion: null,
    paragraphs: [
      { id: 'f1', text: 'First fact.', factIds: [], basis: null },
      { id: 'f2', text: 'Second fact.', factIds: [], basis: null },
    ],
  }],
};
const LABELS = new Map([['f1', '1'], ['f2', '2']]);
const noop = vi.fn();
const asText = (text: string): string => text;

const mount = (props: Partial<React.ComponentProps<typeof SectionCard>> = {}) =>
  render(
    <DictationTargetContext.Provider value={registry}>
      <SectionCard
        spec={SPEC}
        draft={DRAFT}
        labels={LABELS}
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
        {...props}
      />
    </DictationTargetContext.Provider>,
  );

describe('SectionCard dictation revealers', () => {
  it('registers a revealer for its paragraph boxes and one for its revision instruction box', () => {
    mount();
    expect([...revealers.keys()].sort()).toEqual(['paragraph:', 'section:facts:instruction']);
    expect(boxList()).toHaveLength(1);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
    expect(boxFor('section:facts:instruction')).toMatchObject({
      boxKey: 'section:facts:instruction',
      label: 'Facts: what to change',
      tab: 'draft',
      disabled: false,
    });
    expect(boxFor('section:facts:instruction').placement).toBeUndefined();
    // No per-box Dictate strip is drawn any more; the single bar owns the button.
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('opens that paragraph editor when the paragraph revealer is called with its boxKey', () => {
    mount();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
    const reveal = revealers.get('paragraph:')!;
    let opened = false;
    act(() => {
      opened = reveal('paragraph:facts:f2:text');
    });
    expect(opened).toBe(true);
    const box = screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
    expect(box.value).toBe('Second fact.');
    expect(screen.getAllByRole('textbox', { name: 'Paragraph text' })).toHaveLength(1);
  });

  it('opens no paragraph editor while the section is being drafted', () => {
    mount({ busy: true });
    const reveal = revealers.get('paragraph:')!;
    let opened = true;
    act(() => {
      opened = reveal('paragraph:facts:f2:text');
    });
    expect(opened).toBe(false);
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('refuses another section paragraph or a malformed key', () => {
    mount();
    const reveal = revealers.get('paragraph:')!;
    // Review 10 (X1, item 1): the key names the section too, as paragraph ids repeat across sections.
    expect(reveal('paragraph:z9:text')).toBe(false);
    expect(reveal('paragraph:facts:z9:text')).toBe(false);
    expect(reveal('paragraph:f2:basis')).toBe(false);
    expect(reveal('paragraph:facts:f2:basis')).toBe(false);
    // The same paragraph id in another section, and the older key without a section, are not this card's.
    expect(reveal('paragraph:grounds:f2:text')).toBe(false);
    expect(reveal('paragraph:f2:text')).toBe(false);
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('returns false for the paragraph revealer when onEditParagraph is absent', () => {
    const view = render(
      <DictationTargetContext.Provider value={registry}>
        <SectionCard
          spec={SPEC}
          draft={DRAFT}
          labels={LABELS}
          render={asText}
          busy={false}
          instruction=""
          onGenerate={noop}
          onRevise={noop}
          onInstruction={noop}
          onSelectRevision={noop}
          onApprove={noop}
          onSetBasis={noop}
        />
      </DictationTargetContext.Provider>,
    );
    const reveal = revealers.get('paragraph:')!;
    expect(reveal('paragraph:facts:f1:text')).toBe(false);
    view.unmount();
  });

  it('answers for the revision instruction box only when that box is shown', () => {
    const view = mount();
    const reveal = revealers.get('section:facts:instruction')!;
    expect(reveal('section:facts:instruction')).toBe(true);
    expect(reveal('section:other:instruction')).toBe(false);
    expect(reveal('section:facts:paragraph')).toBe(false);
    view.unmount();
    revealers.clear();
    render(
      <DictationTargetContext.Provider value={registry}>
        <SectionCard
          spec={SPEC}
          draft={undefined}
          labels={LABELS}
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
      </DictationTargetContext.Provider>,
    );
    expect(revealers.get('section:facts:instruction')!('section:facts:instruction')).toBe(false);
    // L1: the unmounted card's box is gone from the record, and a card with no draft registers none.
    expect(boxList()).toHaveLength(0);
  });
});
