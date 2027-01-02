// The questions whose answers print in a new draft only are not asked in an old draft: words typed there would be in no
// paper and nothing would say so. Invented data only.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { DocQuestionsPanel } from './DocQuestionsPanel';
import { DocTypeLabels } from './DocTypeLabels';

const CASES = [
  { id: 'criminal_application', fresh: [/special Act invoked/, /^Notice to the Public Prosecutor/], kept: [/^FIR number and date/, /^Who swears the affidavit/] },
  { id: 'substitution_application', fresh: [/^Which side was the deceased party on/, /^Does the right to sue survive/, /^What is the reason for the delay/],
    kept: [/^Which party has died/, /^Who should take the place of that party/, /^Is setting aside of abatement also sought/] },
] as const;
const show = (id: string, newDraft: boolean, more: Record<string, string> = {}): string => {
  render(<DocQuestionsPanel definition={definitionFor(id) as DocTypeDefinition} newDraft={newDraft} onChange={() => undefined}
    answers={{ setting_aside_abatement: true, ...more }} />);
  return screen.getByRole('region').textContent ?? '';
};
const has = (text: string, label: RegExp): boolean => new RegExp(label.source.replace('^', '')).test(text);

afterEach(cleanup);

describe.each(CASES)('the questions of $id', ({ id, fresh, kept }) => {
  it('an old draft is not asked the questions of the new table', () => {
    const text = show(id, false);
    for (const label of fresh) expect(has(text, label), String(label)).toBe(false);
    for (const label of kept) expect(has(text, label), String(label)).toBe(true);
  });
  it('a new draft is asked all of them', () => {
    const text = show(id, true);
    for (const label of [...fresh, ...kept]) expect(has(text, label), String(label)).toBe(true);
  });
});

it('the list of questions on the Check step follows the same rule', () => {
  const definition = definitionFor('substitution_application') as DocTypeDefinition;
  const { container, rerender } = render(<DocTypeLabels definition={definition} newDraft={false} />);
  expect(container.textContent).not.toContain('Which side was the deceased party on');
  rerender(<DocTypeLabels definition={definition} newDraft />);
  expect(container.textContent).toContain('Which side was the deceased party on');
});

it('an answer that an old draft already holds stays on the screen', () => {
  expect(show('substitution_application', false, { deceased_side: 'Invented words' })).toContain('Which side was the deceased party on');
});
