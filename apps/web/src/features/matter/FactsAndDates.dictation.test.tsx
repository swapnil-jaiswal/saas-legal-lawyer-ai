// Dictate in the facts and dates editor, the paste screen and the interview: the placement decision, box by box.
// Each fact and each chronology event puts Dictate first in its own action row, before Confirm, with its number in
// the label; the pasted order has no Dictate; bare facts, interview answers and interim relief keep it under the box.
import { createElement } from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChronologyEntry, Fact, InterviewAnswer } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import type { FactsAndDatesProps, InterviewProps, PasteEntryProps } from '../../contract';
import { FactsAndDates } from './FactsAndDates';
import { PasteEntry } from './PasteEntry';
import { Interview } from './Interview';

vi.mock('../dictation/BoxDictation', () => ({
  BoxDictation: (props: { placement?: string; label?: string; tab?: string; maxLength?: number }) =>
    createElement(
      'div',
      {
        className: props.placement === 'bar' ? 'box-dictation box-dictation--bar' : 'box-dictation',
        'data-placement': props.placement ?? 'under',
        'data-label': props.label ?? '',
        'data-tab': props.tab ?? '',
        'data-max': props.maxLength === undefined ? '' : String(props.maxLength),
      },
      createElement('button', { type: 'button' }, 'Dictate'),
    ),
}));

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

describe('FactsAndDates Dictate placement', () => {
  it('puts one Dictate per fact and per event first in its own row before Confirm, numbered and bar placed', () => {
    withLang(<FactsAndDates {...factsProps()} />);
    const lists = screen.getAllByRole('list');
    const factItems = within(lists[0]!).getAllByRole('listitem');
    expect(factItems).toHaveLength(2);
    expect(factItems.map((li) => li.querySelector('.box-dictation')?.getAttribute('data-label')))
      .toEqual(['Fact 1', 'Fact 2']);
    for (const li of factItems) {
      const row = li.querySelector('.box-dictation')!.parentElement!;
      const confirm = within(row).getByRole('button', { name: 'Confirm' });
      expect(row.firstElementChild).toHaveClass('box-dictation', 'box-dictation--bar');
      expect(row.firstElementChild).toHaveAttribute('data-placement', 'bar');
      expect(confirm.previousElementSibling).toBe(row.firstElementChild);
    }
    const eventItems = within(lists[1]!).getAllByRole('listitem');
    expect(eventItems).toHaveLength(1);
    expect(eventItems[0]!.querySelector('.box-dictation')).toHaveAttribute('data-label', 'Event 1');
    const eventRow = eventItems[0]!.querySelector('.box-dictation')!.parentElement!;
    expect(eventRow.firstElementChild).toHaveClass('box-dictation', 'box-dictation--bar');
    expect(within(eventRow).getByRole('button', { name: 'Confirm' }).previousElementSibling)
      .toBe(eventRow.firstElementChild);
    const eventBox = screen.getByRole('textbox', { name: 'Event' });
    expect(eventBox.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false);
    // DDEC 2: every box on the facts step names the stage it lives on, and its label is never empty or repeated.
    const all = Array.from(document.querySelectorAll('.box-dictation'));
    const labels = all.map((el) => el.getAttribute('data-label') ?? '');
    expect(labels).toEqual(['Fact 1', 'Fact 2', 'Event 1']);
    for (const el of all) expect(el).toHaveAttribute('data-tab', 'brief');
    expect(new Set(labels).size).toBe(labels.length);
    for (const label of labels) expect(label.trim()).not.toBe('');
  });

  it('names facts and events with their numbers in Hindi', () => {
    withLang(<FactsAndDates {...factsProps()} />, 'hi');
    const labels = Array.from(document.querySelectorAll('.box-dictation')).map((el) => el.getAttribute('data-label'));
    expect(labels).toEqual(['तथ्य 1', 'तथ्य 2', 'घटना 1']);
  });
});

const pasteProps = (): PasteEntryProps => ({
  orderText: 'Order passed', bareFacts: 'Facts', suggestedNames: EMPTY_NAMES, registerHasParty: true,
  changedSinceSnapshot: false, stalePreview: false, onChange: noop, onAddName: noop, onSubmit: noop,
  onRefreshPreview: noop, busy: false,
});

describe('PasteEntry Dictate placement', () => {
  it('draws no Dictate for the pasted order and keeps one under the bare facts box', () => {
    withLang(<PasteEntry {...pasteProps()} />);
    const order = screen.getByRole('textbox', { name: 'Impugned order' });
    const orderField = order.parentElement!;
    expect(orderField.querySelector('.box-dictation')).toBeNull();
    expect(within(orderField).queryByRole('button', { name: 'Dictate' })).toBeNull();
    expect(order.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false);

    const facts = screen.getByRole('textbox', { name: 'Bare facts' });
    const dictation = facts.nextElementSibling!;
    expect(dictation).toHaveClass('box-dictation');
    expect(dictation).not.toHaveClass('box-dictation--bar');
    expect(dictation).toHaveAttribute('data-placement', 'under');
    expect(dictation).toHaveAttribute('data-label', 'Bare facts');
    expect(dictation).toHaveAttribute('data-tab', 'brief');
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(1);
  });

  it('names the bare facts box in Hindi', () => {
    withLang(<PasteEntry {...pasteProps()} />, 'hi');
    expect(document.querySelector('.box-dictation')).toHaveAttribute('data-label', 'मूल तथ्य');
  });
});

const interviewProps = (): InterviewProps => ({
  answers: [] as InterviewAnswer[], mode: 'full_form', onModeChange: noop, onAnswer: noop,
  stay: { sought: false, interimRelief: '' }, onStayChange: noop,
});

describe('Interview Dictate placement', () => {
  it('keeps Dictate under each answer box and under interim relief, labelled with the box name', () => {
    withLang(<Interview {...interviewProps()} />);
    const answer = screen.getByRole('textbox', { name: 'Territorial jurisdiction' });
    expect(answer.nextElementSibling).toHaveClass('box-dictation');
    expect(answer.nextElementSibling).not.toHaveClass('box-dictation--bar');
    expect(answer.nextElementSibling).toHaveAttribute('data-placement', 'under');
    expect(answer.nextElementSibling).toHaveAttribute('data-label', 'Territorial jurisdiction');

    const relief = screen.getByRole('textbox', { name: 'Interim relief' });
    expect(relief.nextElementSibling).toHaveClass('box-dictation');
    expect(relief.nextElementSibling).toHaveAttribute('data-label', 'Interim relief');
    const all = Array.from(document.querySelectorAll('.box-dictation'));
    expect(all).toHaveLength(8);
    const labels = all.map((el) => el.getAttribute('data-label') ?? '');
    for (const el of all) expect(el).toHaveAttribute('data-tab', 'brief');
    expect(new Set(labels).size).toBe(labels.length);
    for (const label of labels) expect(label.trim()).not.toBe('');
  });

  it('names the answer and relief boxes in Hindi', () => {
    withLang(<Interview {...interviewProps()} />, 'hi');
    const labels = Array.from(document.querySelectorAll('.box-dictation')).map((el) => el.getAttribute('data-label'));
    expect(labels[0]).toBe('क्षेत्रीय अधिकारिता');
    expect(labels[7]).toBe('अंतरिम राहत');
  });
});
