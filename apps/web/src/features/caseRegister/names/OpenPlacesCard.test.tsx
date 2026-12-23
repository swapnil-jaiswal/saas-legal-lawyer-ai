// A request that was held back: each place where a name can still be read, and what may be done with it.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../../contractNext';
import { englishLeft, renderHindi } from '../../../i18n/testing';
import { t } from '../testWords';
import type { OpenPlace, OpenPlacesCardProps } from './contract';
import { OpenPlacesCard } from './OpenPlacesCard';

const own: OpenPlace = { id: 'x1', where: 'Facts, item 3', piece: { text: 'Mirel Tandakar came home.', marks: [[0, 14]] }, own: true, answer: null };
const other: OpenPlace = { id: 'x2', where: 'Read document, page 2', piece: { text: 'Heard Mirel.', marks: [[6, 11]] }, own: false, answer: null };
const setup = (over: Partial<Pick<OpenPlacesCardProps, 'places' | 'busy'>> = {}) => {
  const spies = { onAnswer: vi.fn(), onContinue: vi.fn(), onCancel: vi.fn() };
  return { ...spies, ...render(<OpenPlacesCard t={t} places={[own, other]} busy={false} {...spies} {...over} />) };
};
const group = (where: string) => screen.getByRole('group', { name: `What to do with this place: ${where}` });
const choices = (where: string) => within(group(where)).getAllByRole('radio').map((one) => (one as HTMLInputElement).labels?.[0]?.textContent);

it('says that nothing was sent and shows each place with its text whole and the piece marked', () => {
  const { container } = setup();
  expect(screen.getByText(/^Nothing was sent\./)).toBeInTheDocument();
  expect(container.textContent).toContain('Mirel Tandakar came home.');
  expect([...container.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['Mirel Tandakar', 'Mirel']);
});
it('offers to hide the words in own text only, and to hide all or leave out in any other text', () => {
  const { onAnswer } = setup();
  expect(choices('Facts, item 3')).toEqual(['Hide these words here']);
  expect(choices('Read document, page 2')).toEqual(['Hide this whole text', 'Leave this out of the request']);
  expect(screen.getAllByText(/^These words are not your own/)).toHaveLength(1);
  fireEvent.click(within(group('Facts, item 3')).getByRole('radio'));
  fireEvent.click(within(group('Read document, page 2')).getByRole('radio', { name: 'Leave this out of the request' }));
  expect(onAnswer.mock.calls).toEqual([['x1', 'hide_words'], ['x2', 'leave_out']]);
});
it('does not go on while a place is open and moves to the first open one', () => {
  const { onContinue } = setup({ places: [{ ...own, answer: 'hide_words' }, other] });
  expect(screen.getByText('One answer is still needed.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(onContinue).not.toHaveBeenCalled();
  expect(group('Read document, page 2')).toContainElement(document.activeElement as HTMLElement);
});
it('counts an answer that the place does not offer as no answer', () => {
  const { onContinue } = setup({ places: [{ ...other, answer: 'hide_words' }] });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(onContinue).not.toHaveBeenCalled();
});
it('goes on when every place is answered, and takes no press except Cancel while the host works', () => {
  const places: OpenPlace[] = [{ ...own, answer: 'hide_words' }, { ...other, answer: 'hide_value' }];
  const { onContinue, onCancel, rerender } = setup({ places });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(onContinue).toHaveBeenCalledTimes(1);
  rerender(<OpenPlacesCard t={t} places={places} busy onAnswer={() => {}} onContinue={onContinue} onCancel={onCancel} />);
  fireEvent.click(screen.getByRole('button', { name: 'Working…' }));
  expect(onContinue).toHaveBeenCalledTimes(1);
  for (const one of screen.getAllByRole('radio')) expect(one).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});
it('has an empty state, takes the focus when it opens and Escape cancels it', () => {
  const { onCancel } = setup({ places: [] });
  expect(screen.getByText('Nothing is left to choose here.')).toBeInTheDocument();
  const card = screen.getByRole('region', { name: 'A name can still be read' });
  expect(card).toHaveFocus();
  fireEvent.keyDown(card, { key: 'Escape' });
  expect(onCancel).toHaveBeenCalledTimes(1);
});
it('leaves no English on the Hindi screen', () => {
  const hi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
  const { container } = renderHindi(<OpenPlacesCard t={hi} busy={false} onAnswer={() => {}} onContinue={() => {}} onCancel={() => {}}
    places={[{ ...other, where: 'पृष्ठ 2', piece: { text: 'मिरेल आया।', marks: [] } }, { ...own, where: 'तथ्य 3', piece: { text: 'मिरेल गया।', marks: [] } }]} />);
  expect(englishLeft(container)).toEqual([]);
});
it('ties the text to its question for a screen reader', () => {
  setup();
  expect(group('Facts, item 3')).toHaveAccessibleDescription(expect.stringContaining('Mirel Tandakar came home.'));
});
