// Names a reading found in the text, on the Parties step itself: each name stands with its role buttons, one tap
// per role (the likely role first, Someone else last), and "Add another person" sits below them for anyone else.
// Nothing is filed until a role is pressed, and the plain "Add party" button stays when no names were found.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { PartyRegister } from './PartyRegister';

const FOUND = 'Mirel Tandakar';
const TEXT = 'Mirel Tandakar is the petitioner in this petition.';

describe('PartyRegister found names', () => {
  it('shows each found name with its role buttons right away, likely role first, and Add another person below', async () => {
    const onChange = vi.fn<(p: Party[]) => void>();
    const onAddNameRole = vi.fn();
    render(<PartyRegister parties={[]} onChange={onChange} paper="petition"
      suggestedNames={[FOUND]} foundText={TEXT} onAddNameRole={onAddNameRole} />);
    const group = screen.getByRole('group', { name: `Role of ${FOUND}` });
    const roles = within(group).getAllByRole('button').map((button) => button.textContent);
    expect(roles).toEqual(['Petitioner', 'Respondent', 'Proforma respondent', 'Someone else']);
    // The found names are the way to add a party: the plain Add party label gives way to Add another person.
    const another = screen.getByRole('button', { name: 'Add another person' });
    expect(another).toHaveAttribute('id', 'party-register-add');
    expect(screen.queryByRole('button', { name: 'Add party' })).toBeNull();
    // Add another person stands below the found names.
    expect(group.compareDocumentPosition(another) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // Nothing is filed until a role is pressed.
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(within(group).getByRole('button', { name: 'Petitioner' }));
    expect(onAddNameRole).toHaveBeenCalledTimes(1);
    expect(onAddNameRole).toHaveBeenCalledWith(FOUND, 'petitioner');
  });

  it('names the application sides for a new application draft, and keeps the old words for an old draft', () => {
    const view = render(<PartyRegister parties={[]} onChange={vi.fn()} paper="misc_application"
      suggestedNames={[FOUND]} foundText={TEXT} onAddNameRole={vi.fn()} />);
    const group = screen.getByRole('group', { name: `Role of ${FOUND}` });
    const roles = within(group).getAllByRole('button').map((button) => button.textContent);
    expect(roles).toContain('Applicant');
    expect(roles).toContain('Opposite party');
    view.unmount();
    render(<PartyRegister parties={[]} onChange={vi.fn()} paper="misc_application" applicationSides={false}
      suggestedNames={[FOUND]} foundText={TEXT} onAddNameRole={vi.fn()} />);
    const oldGroup = screen.getByRole('group', { name: `Role of ${FOUND}` });
    const oldRoles = within(oldGroup).getAllByRole('button').map((button) => button.textContent);
    expect(oldRoles).toContain('Petitioner');
    expect(oldRoles).toContain('Respondent');
  });

  it('keeps Add party where no reading found names', () => {
    render(<PartyRegister parties={[]} onChange={vi.fn()} paper="petition" />);
    expect(screen.getByRole('button', { name: 'Add party' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add another person' })).toBeNull();
  });

  it('speaks Hindi for the found names and Add another person', () => {
    const { container } = renderHindi(<PartyRegister parties={[]} onChange={vi.fn()} paper="petition"
      suggestedNames={[FOUND]} foundText={TEXT} onAddNameRole={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'एक और व्यक्ति जोड़ें' })).toHaveAttribute('id', 'party-register-add');
    expect(screen.getByRole('group', { name: `${FOUND} की भूमिका` })).toBeInTheDocument();
    expect(englishLeft(container, [FOUND])).toEqual([]);
  });
});
