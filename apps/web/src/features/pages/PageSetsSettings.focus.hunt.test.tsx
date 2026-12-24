// Keyboard focus stays on the page-set card while renaming or removing it, and goes to the new-name field when
// the set being removed is gone.
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loadCatalogue } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { PageSetLibrary } from '@arzi/core/pageFormat';
import { PageSetsSettings } from './PageSetsSettings';

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1;
const t = (key: string): string => `[${key}]`;
const T1 = '2026-12-01T10:00:00.000Z';
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {}, sets: [
  { id: 'set-a', name: 'Invented Bench', values: {}, updatedAt: T1 },
] };
const docTypes = [{ id: 'petition', title: 'Writ petition', confirmed: true, family: 'writ' }];
const base = { t, library: lib, standard, paperSize: 'A4' as const, docTypes,
  newId: () => 'new-id', now: () => T1 };

describe('PageSetsSettings keyboard focus', () => {
  it('moves focus into the rename field and returns it to Rename on cancel', async () => {
    const user = userEvent.setup();
    render(<PageSetsSettings {...base} onChange={() => undefined} />);
    const card = screen.getByRole('region', { name: 'Invented Bench' });
    const rename = within(card).getByRole('button', { name: '[pages_sets.rename]' });
    await user.click(rename);
    expect(within(card).getByLabelText('[pages_sets.rename_label]')).toHaveFocus();
    await user.click(within(card).getByRole('button', { name: '[pages_sets.cancel]' }));
    expect(rename).toHaveFocus();
  });

  it('moves focus into the remove question and back to Remove on cancel', async () => {
    const user = userEvent.setup();
    render(<PageSetsSettings {...base} onChange={() => undefined} />);
    const card = screen.getByRole('region', { name: 'Invented Bench' });
    const remove = within(card).getByRole('button', { name: '[pages_sets.remove]' });
    await user.click(remove);
    expect(within(card).getByRole('button', { name: '[pages_sets.remove_confirm]' })).toHaveFocus();
    await user.click(within(card).getByRole('button', { name: '[pages_sets.cancel]' }));
    expect(remove).toHaveFocus();
  });

  it('focuses the new-name field when the removed set is gone', async () => {
    const user = userEvent.setup();
    const onChange = (_next: PageSetLibrary): void => undefined;
    const { rerender } = render(<PageSetsSettings {...base} onChange={onChange} />);
    const card = screen.getByRole('region', { name: 'Invented Bench' });
    await user.click(within(card).getByRole('button', { name: '[pages_sets.remove]' }));
    await user.click(within(card).getByRole('button', { name: '[pages_sets.remove_confirm]' }));
    rerender(<PageSetsSettings {...base} library={{ ...lib, sets: [] }} onChange={onChange} />);
    expect(screen.getByLabelText('[pages_sets.new_name]')).toHaveFocus();
  });
});
