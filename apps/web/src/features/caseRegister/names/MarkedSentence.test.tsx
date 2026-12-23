import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MarkedSentence } from './MarkedSentence';

const show = (text: string, marks: (readonly [number, number])[]) => {
  const { container } = render(<MarkedSentence piece={{ text, marks }} />);
  return { whole: container.textContent, marked: [...container.querySelectorAll('mark')].map((m) => m.textContent) };
};

it('marks each piece and shows the text whole, whatever order the marks come in', () => {
  expect(show('Mirel met Mirel.', [[10, 15], [0, 5]])).toEqual({ whole: 'Mirel met Mirel.', marked: ['Mirel', 'Mirel'] });
});
it('passes over a mark that does not fit and still shows the text once', () => {
  const text = 'मिरेल ने कहा।';
  expect(show(text, [[-1, 3], [2, 2], [4, 900], [6, 3], [Number.NaN, 2]])).toEqual({ whole: text, marked: [] });
});
it('never repeats text when two marks overlap', () => {
  expect(show('Tandakar came', [[0, 8], [4, 10]])).toEqual({ whole: 'Tandakar came', marked: ['Tandakar'] });
});
it('shows text that looks like markup as text', () => {
  expect(show('<b>Mirel</b>', [[3, 8]])).toEqual({ whole: '<b>Mirel</b>', marked: ['Mirel'] });
});
