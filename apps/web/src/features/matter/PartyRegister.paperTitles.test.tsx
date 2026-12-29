// A notice and an appeal title the two sides in the paper's own words, not a writ petition's.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Party } from '@arzi/core/matter';
import { PartyRegister } from './PartyRegister';

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {},
    removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; });

const Register = ({ paper }: { paper: string }) => {
  const [parties, setParties] = useState<Party[]>([]);
  return <PartyRegister parties={parties} onChange={setParties} paper={paper} />;
};

const rolesFor = (paper: string): string[] => {
  render(<Register paper={paper} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add party' }));
  const select = screen.getByLabelText('Choose the role');
  return within(select).getAllByRole('option').map((option) => option.textContent ?? '');
};

describe('the words of the paper', () => {
  it.each([
    ['notice_ni_138', 'Sender', 'Addressee'], ['notice_tpa_106', 'Sender', 'Addressee'],
    ['first_appeal', 'Appellant', 'Respondent'], ['second_appeal', 'Appellant', 'Respondent'],
    ['counter_affidavit', 'Petitioner', 'Respondent'], ['misc_application', 'Petitioner', 'Respondent'],
    ['petition', 'Petitioner', 'Respondent'],
  ])('%s titles the two sides %s and %s', (paper, first, second) => {
    expect(rolesFor(paper).slice(1, 3)).toEqual([first, second]);
  });

  it('numbers a row by the same title', () => {
    render(<Register paper="notice_ni_138" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add party' }));
    fireEvent.change(screen.getByLabelText('Choose the role'), { target: { value: 'petitioner' } });
    expect(screen.getByText('Sender 1')).toBeTruthy();
  });
});
