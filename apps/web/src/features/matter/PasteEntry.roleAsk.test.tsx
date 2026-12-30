// The role question beside a name found in the text: pressing "Add <name> to register" asks for the role in place,
// with the paper's own sides, the likely role first when the facts say it, and Someone else last. Nothing is filed
// until a role is pressed, and the party is filed under that role.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PasteEntry } from './PasteEntry';
import { likelyRole } from './roleAsk';

const base = {
  orderText: 'Invented order text.', bareFacts: '', suggestedNames: ['Mirel Tandakar'], registerHasParty: true,
  changedSinceSnapshot: false, stalePreview: false, onChange: vi.fn(), onAddName: vi.fn(), onSubmit: vi.fn(),
  onRefreshPreview: vi.fn(), busy: false,
};

describe('a suggested name asks for its role in place', () => {
  it('offers the paper\'s roles and Someone else last, and files nothing until one is pressed', async () => {
    const onAddNameRole = vi.fn();
    const onAddName = vi.fn();
    render(<PasteEntry {...base} paper="petition" onAddName={onAddName} onAddNameRole={onAddNameRole} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(onAddName).not.toHaveBeenCalled();
    expect(onAddNameRole).not.toHaveBeenCalled();
    const group = screen.getByRole('group', { name: 'Role of Mirel Tandakar' });
    expect(Array.from(group.querySelectorAll('button')).map((one) => one.textContent))
      .toEqual(['Petitioner', 'Respondent', 'Proforma respondent', 'Someone else']);
    await userEvent.click(screen.getAllByRole('button', { name: 'Petitioner' })[0]!);
    expect(onAddNameRole).toHaveBeenCalledWith('Mirel Tandakar', 'petitioner');
  });

  it('offers the likely role first when the facts say it', async () => {
    render(<PasteEntry {...base} paper="petition" bareFacts="Mirel Tandakar is the respondent in the invented case." />);
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    const group = screen.getByRole('group', { name: 'Role of Mirel Tandakar' });
    expect(group.querySelectorAll('button')[0]?.textContent).toBe('Respondent');
  });

  it('names a notice\'s sides Sender and Addressee', async () => {
    render(<PasteEntry {...base} paper="notice_tpa_106" />);
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    const group = screen.getByRole('group', { name: 'Role of Mirel Tandakar' });
    expect(Array.from(group.querySelectorAll('button')).map((one) => one.textContent))
      .toEqual(['Sender', 'Addressee', 'Someone else']);
  });

  it('reads the likely role from the sentence holding the name only', () => {
    const sides = [{ role: 'petitioner' as const, label: 'Petitioner' }, { role: 'respondent' as const, label: 'Respondent' }];
    expect(likelyRole('Ram Prasad', 'The petitioner Mirel Tandakar sued. Ram Prasad signed the sale deed.', sides))
      .toBeNull();
    expect(likelyRole('Ram Prasad', 'The petitioner Mirel Tandakar sued Ram Prasad, the respondent.', sides))
      .toBe('respondent');
  });
});
