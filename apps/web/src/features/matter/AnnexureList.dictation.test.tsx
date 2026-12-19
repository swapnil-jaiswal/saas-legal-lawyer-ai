// Dictate targets in the annexure list: one per annexure's Description box, labelled with the annexure's label on the
// Brief stage. The date box and the check boxes take none.
import type { RefObject } from 'react';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import { UiLangProvider } from '../../i18n/language';
import { AnnexureList } from './AnnexureList';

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
const boxFor = (boxKey: string): BoxProps => {
  const found = boxList().filter((box) => box.boxKey === boxKey);
  expect(found).toHaveLength(1);
  return found[0]!;
};

beforeEach(() => {
  boxes.clear();
});

const noop = vi.fn();
const TEMPLATE: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const ANNEXURES: Annexure[] = [
  { id: 'a1', label: 'Exhibit Q-1', description: 'Notice to Zorvan Quillfeather', date: '2025-03-01', attached: true, scanned: false },
  { id: 'a2', label: 'Exhibit Q-2', description: 'Reply of Mirel Tandakar', date: null, attached: false, scanned: false },
];

const withLang = (lang: 'en' | 'hi' = 'en') =>
  render(
    <UiLangProvider value={lang}>
      <AnnexureList annexures={ANNEXURES} onChange={noop} template={TEMPLATE} />
    </UiLangProvider>,
  );

describe('AnnexureList Dictate targets', () => {
  it('gives each annexure description a target labelled with the annexure, on the Brief stage', () => {
    withLang();
    expect(boxList().map((box) => box.boxKey)).toEqual(['annexure:a1:description', 'annexure:a2:description']);
    expect(boxList().map((box) => box.label)).toEqual(['Exhibit Q-1: Description', 'Exhibit Q-2: Description']);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
    for (const box of boxList()) {
      expect(box.tab).toBe('brief');
      expect(box.placement).toBeUndefined();
      expect((box.label ?? '').trim()).not.toBe('');
    }
    // Each target points at its own annexure's Description input.
    const items = screen.getAllByRole('listitem');
    expect(boxFor('annexure:a1:description').boxRef?.current).toBe(within(items[0]!).getByRole('textbox', { name: 'Description' }));
    expect(boxFor('annexure:a2:description').boxRef?.current).toBe(within(items[1]!).getByRole('textbox', { name: 'Description' }));
  });

  it('names the description box in Hindi after the annexure label', () => {
    withLang('hi');
    expect(boxList().map((box) => box.label)).toEqual(['Exhibit Q-1: विवरण', 'Exhibit Q-2: विवरण']);
  });
});
