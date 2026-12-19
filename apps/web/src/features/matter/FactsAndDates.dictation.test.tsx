// Dictate targets in the facts and dates editor, the paste screen and the interview, box by box.
// Each fact and each chronology event gets its own target, labelled with its number; the impugned order and the bare
// facts, the interview answers and the interim relief have theirs, each named for its box.
import type { RefObject } from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChronologyEntry, Fact, InterviewAnswer } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import type { FactsAndDatesProps, InterviewProps, PasteEntryProps } from '../../contract';
import { FactsAndDates } from './FactsAndDates';
import { PasteEntry } from './PasteEntry';
import { Interview } from './Interview';

type BoxProps = {
  boxKey: string; label?: string; tab?: string; maxLength?: number; placement?: string;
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
const EMPTY_NAMES: string[] = [];
const EMPTY_CONTRADICTIONS: [] = [];

const withLang = (ui: React.ReactElement, lang: 'en' | 'hi' = 'en') =>
  render(<UiLangProvider value={lang}>{ui}</UiLangProvider>);

const FACTS: Fact[] = [
  { id: 'f1', text: 'First fact', source: 'advocate', status: 'proposed', quote: null, createdAt: '2026-01-05T09:00:00.000Z' },
  { id: 'f2', text: 'Second fact', source: 'advocate', status: 'proposed', quote: null, createdAt: '2026-01-05T09:00:00.000Z' },
];
const CHRONOLOGY: ChronologyEntry[] = [
  { id: 'c1', date: null, dateText: '10 April 2025', event: 'The event', factIds: [], annexureId: null, quote: null, status: 'proposed' },
];
const factsProps = (): FactsAndDatesProps => ({
  facts: FACTS, chronology: CHRONOLOGY, contradictions: EMPTY_CONTRADICTIONS, onChange: noop,
});

describe('FactsAndDates Dictate targets', () => {
  it('gives each fact and event a numbered target on the Brief stage', () => {
    withLang(<FactsAndDates {...factsProps()} />);
    const all = boxList();
    expect(all.map((box) => box.boxKey)).toEqual(['fact:f1:text', 'fact:f2:text', 'event:c1:event']);
    expect(new Set(all.map((box) => box.boxKey)).size).toBe(all.length);
    expect(all.map((box) => box.label)).toEqual(['Fact 1', 'Fact 2', 'Event 1']);
    // L2: Fact 1's label is tied to the first fact's textbox, not to another box's.
    const factBoxes = screen.getAllByRole('textbox', { name: 'Fact' });
    expect(factBoxes).toHaveLength(2);
    expect(boxFor('fact:f1:text').boxRef?.current).toBe(factBoxes[0]);
    // DDEC 2: every box on the facts step names the stage it lives on, and its label is never empty or repeated.
    for (const box of all) {
      expect(box.tab).toBe('brief');
      expect(box.placement).toBeUndefined();
    }
    const labels = all.map((box) => box.label ?? '');
    expect(new Set(labels).size).toBe(labels.length);
    for (const label of labels) expect(label.trim()).not.toBe('');
    // No per-box Dictate strip is drawn any more; the single bar owns the button.
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('names facts and events with their numbers in Hindi', () => {
    withLang(<FactsAndDates {...factsProps()} />, 'hi');
    expect(boxList().map((box) => box.label)).toEqual(['तथ्य 1', 'तथ्य 2', 'घटना 1']);
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
  });
});

const pasteProps = (): PasteEntryProps => ({
  orderText: 'Order passed', bareFacts: 'Facts', suggestedNames: EMPTY_NAMES, registerHasParty: true,
  changedSinceSnapshot: false, stalePreview: false, onChange: noop, onAddName: noop, onSubmit: noop,
  onRefreshPreview: noop, busy: false,
});

describe('PasteEntry Dictate targets', () => {
  it('gives the impugned order and the bare facts boxes their own targets on the Brief stage', () => {
    withLang(<PasteEntry {...pasteProps()} />);
    const order = screen.getByRole('textbox', { name: 'Impugned order' });
    const facts = screen.getByRole('textbox', { name: 'Bare facts' });
    const all = boxList();
    expect(all.map((box) => box.boxKey)).toEqual(['paste:impugned_order', 'paste:bare_facts']);
    expect(new Set(all.map((box) => box.boxKey)).size).toBe(all.length);
    expect(boxFor('paste:impugned_order')).toMatchObject({
      boxKey: 'paste:impugned_order', label: 'Impugned order', tab: 'brief',
    });
    expect(boxFor('paste:impugned_order').boxRef?.current).toBe(order);
    expect(boxFor('paste:bare_facts')).toMatchObject({ boxKey: 'paste:bare_facts', label: 'Bare facts', tab: 'brief' });
    expect(boxFor('paste:bare_facts').boxRef?.current).toBe(facts);
    for (const box of all) expect(box.placement).toBeUndefined();
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('names the impugned order and the bare facts boxes in Hindi', () => {
    withLang(<PasteEntry {...pasteProps()} />, 'hi');
    expect(boxList().map((box) => box.label)).toEqual(['आक्षेपित आदेश', 'मूल तथ्य']);
  });
});

const interviewProps = (): InterviewProps => ({
  answers: [] as InterviewAnswer[], mode: 'full_form', onModeChange: noop, onAnswer: noop,
  stay: { sought: false, interimRelief: '' }, onStayChange: noop,
});

describe('Interview Dictate targets', () => {
  it('gives each answer box and interim relief a target labelled with the box name', () => {
    withLang(<Interview {...interviewProps()} />);
    const all = boxList();
    expect(all).toHaveLength(8);
    expect(new Set(all.map((box) => box.boxKey)).size).toBe(all.length);
    expect(all[0]).toMatchObject({
      boxKey: 'interview:territorial_jurisdiction:answer', label: 'Territorial jurisdiction', tab: 'brief',
    });
    expect(all[7]).toMatchObject({
      boxKey: 'interview:stay:interim_relief', label: 'Interim relief', tab: 'brief',
    });
    for (const box of all) {
      expect(box.tab).toBe('brief');
      expect(box.placement).toBeUndefined();
    }
    const labels = all.map((box) => box.label ?? '');
    expect(new Set(labels).size).toBe(labels.length);
    for (const label of labels) expect(label.trim()).not.toBe('');
  });

  it('names the answer and relief boxes in Hindi', () => {
    withLang(<Interview {...interviewProps()} />, 'hi');
    const labels = boxList().map((box) => box.label);
    expect(labels[0]).toBe('क्षेत्रीय अधिकारिता');
    expect(labels[7]).toBe('अंतरिम राहत');
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
  });
});
