// C6b repair: the whole changed content on both sides, the words for a changed standing, and focus after "Take this fact out".
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { factOf, linkOf, orderOf, versionOf } from '@arzi/core/caseFixtures';
import type { CaseFlag } from '@arzi/core/caseFlags';
import type { EntryContent } from '@arzi/core/caseTypes';
import { FlagList } from './FlagList';
import { t } from './testWords';

const flag = (over: Partial<CaseFlag>): CaseFlag => ({ link: linkOf('f1', 'e1', versionOf('v1', { content: factOf('X') })), reason: 'corrected',
  paperWords: factOf('X'), registerWords: factOf('X'), versionId: 'v2', choices: ['use_new', 'keep'], decided: false, considerCorrection: false, ...over });
const show = (f: CaseFlag) => render(<FlagList t={t} flags={[f]} filed={false} onChoose={vi.fn()} onOpenRegister={vi.fn()} onOwnWords={vi.fn()} />);
const date = (dateText: string): EntryContent => ({ kind: 'date', text: 'Notice served', date: null, dateText, asOn: null });

it('shows a changed date', () => {
  const { container } = show(flag({ paperWords: date('1 May 2026'), registerWords: date('9 June 2026') }));
  expect(container.textContent).toContain('9 June 2026');
});

it('says the register words are now disputed', () => {
  const { container } = show(flag({ reason: 'standing', choices: ['take_out', 'keep'] }));
  expect(container.textContent).toMatch(/Disputed|other side/i);
});

it('says the standing words, in the catalogue', () => {
  show(flag({ reason: 'standing', choices: ['take_out', 'keep'] }));
  expect(screen.getByText(t('case_register.flag.standing'))).toBeVisible();
});

it('keeps focus when asking to take out', () => {
  show(flag({ reason: 'withdrawn', choices: ['take_out', 'keep'] }));
  const b = screen.getByRole('button', { name: 'Take this fact out of the paper' });
  b.focus(); fireEvent.click(b);
  expect(document.activeElement).not.toBe(document.body);
});

it('moves the focus to the question that replaces the take out button', () => {
  show(flag({ reason: 'withdrawn', choices: ['take_out', 'keep'] }));
  const b = screen.getByRole('button', { name: 'Take this fact out of the paper' });
  b.focus(); fireEvent.click(b);
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Take this fact out of the paper' }));
});

it('shows the court, date, reference, finality and state of a changed order on both sides', () => {
  const order = (over: Partial<ReturnType<typeof orderOf>>) => ({ ...orderOf('The shop shall stay shut.'), ...over });
  const { container } = show(flag({ reason: 'varied_by_order', choices: ['add_new', 'keep'],
    paperWords: order({ court: 'Court A', date: '2031-01-05', reference: 'Ref 1', finality: 'interim', state: 'stayed' }),
    registerWords: order({ court: 'Court B', date: '2031-02-06', reference: 'Ref 2', finality: 'final', state: 'set_aside' }) }));
  const text = container.textContent ?? '';
  for (const word of ['Court A', 'Court B', '2031-01-05', '2031-02-06', 'Ref 1', 'Ref 2']) expect(text).toContain(word);
  expect(text).toContain(t('case_register.order_finality.interim'));
  expect(text).toContain(t('case_register.order_finality.final'));
  expect(text).toContain(t('case_register.order_state.stayed'));
  expect(text).toContain(t('case_register.order_state.set_aside'));
  expect(text).toContain(t('case_register.field.court'));
  expect(text).toContain(t('case_register.field.reference'));
  expect(text).toContain(t('case_register.field.finality'));
  expect(text).toContain(t('case_register.field.order_state'));
});
