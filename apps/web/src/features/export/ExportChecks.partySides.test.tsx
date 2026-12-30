// The check before download for the first and second party: plain words for a missing side, a button under it that
// opens Add party with that role chosen, and a one-press answer for a person already filed as Other person.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ExportGate, ExportGateItem } from '@arzi/core/export';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { definitionFor } from '@arzi/core/buildDocument';
import { translate } from '@arzi/core/i18n';
import { ExportChecks, SIDE_WORDS } from './ExportChecks';
import { PartyRegister } from '../matter/PartyRegister';
import type { Party } from '@arzi/core/matter';

const item = (id: ExportGateItem['id'], status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail });
const gate = (one: ExportGateItem): ExportGate => ({ canExport: false, items: [one], blockedBy: [one.id] });

describe('the first and second party check', () => {
  it('says the missing side in plain words and opens Add party with that role chosen', async () => {
    const onRepair = vi.fn();
    render(<ExportChecks gate={gate(item('party_side_missing', 'block', ['No respondent is named yet']))}
      gateText={() => ''} onRepair={onRepair} />);
    expect(screen.getAllByText('No respondent is named yet').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Add a respondent' }));
    expect(onRepair).toHaveBeenCalledWith('entry', 'parties', 'party-add:respondent');
  });

  it('asks about a person filed as Other person and answers with one press', async () => {
    const onRepair = vi.fn();
    render(<ExportChecks gate={gate(item('party_side_missing', 'block',
      ['No petitioner is named yet', 'Ram Prasad is filed as Other person. Is this the petitioner?']))}
      gateText={() => ''} onRepair={onRepair} />);
    expect(screen.getAllByText('Ram Prasad is filed as Other person. Is this the petitioner?').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Yes, petitioner' }));
    expect(onRepair).toHaveBeenCalledWith('entry', 'parties', 'party-set:petitioner:Ram Prasad');
  });

  it('says Add an applicant for a side that starts with a vowel', async () => {
    const onRepair = vi.fn();
    render(<ExportChecks gate={gate(item('party_side_missing', 'block', ['No applicant is named yet']))}
      gateText={() => ''} onRepair={onRepair} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add an applicant' }));
    expect(onRepair).toHaveBeenCalledWith('entry', 'parties', 'party-add:petitioner');
  });

  it('reads a side word by the paper\'s own definition when another paper uses that word first', async () => {
    const onRepair = vi.fn();
    const petition = definitionFor('petition')!;
    // A paper whose second side is another paper's first-side word: here "Petitioner" is the second side.
    const swapped: DocTypeDefinition = { ...petition, parties: [
      { role: 'petitioner', label: 'Applicant' }, { role: 'respondent', label: 'Petitioner' }] };
    render(<ExportChecks gate={gate(item('party_side_missing', 'block', ['No petitioner is named yet']))}
      definition={swapped} gateText={() => ''} onRepair={onRepair} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a petitioner' }));
    expect(onRepair).toHaveBeenCalledWith('entry', 'parties', 'party-add:respondent');
  });
});

describe('the side words of the check', () => {
  it('has a real word in both languages for every side it maps, and prints none as a raw key', () => {
    for (const key of Object.values(SIDE_WORDS)) {
      for (const lang of ['en', 'hi'] as const) {
        const word = translate(lang, key) as string;
        expect(word).not.toBe(key);
        expect(word.length).toBeGreaterThan(0);
      }
    }
    render(<ExportChecks definition={definitionFor('replication')}
      gate={gate(item('party_side_missing', 'block', ['No plaintiff is named yet', 'No defendant is named yet']))}
      gateText={() => ''} onRepair={vi.fn()} />);
    expect(document.body.textContent ?? '').not.toContain('parties.shown.');
  });
});

describe('the party register opens on a role pressed on the check', () => {
  it('adds a party with that role chosen, never waiting for a role', () => {
    const onChange = vi.fn();
    render(<PartyRegister parties={[]} onChange={onChange} addRoleRequest={{ role: 'respondent', nonce: 1 }} />);
    const added = (onChange.mock.calls[0]?.[0] as Party[] | undefined)?.[0];
    expect(added?.role).toBe('respondent');
    expect(added?.roleChosen).toBeUndefined();
  });

  it('gives the role to the named Other person in one press', () => {
    const onChange = vi.fn();
    const other: Party = { id: 'p1', role: 'other_person', order: 1, name: 'Ram Prasad', aliases: [], description: '' };
    render(<PartyRegister parties={[other]} onChange={onChange}
      addRoleRequest={{ role: 'petitioner', name: 'Ram Prasad', nonce: 1 }} />);
    const next = (onChange.mock.calls[0]?.[0] as Party[] | undefined)?.[0];
    expect(next?.role).toBe('petitioner');
  });
});
