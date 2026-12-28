import { describe, expect, it } from 'vitest';
import { partiesLineOf } from './partiesLine';

type Party = Parameters<typeof partiesLineOf>[0][number];
const party = (name: string, role: Party['role'], order: number, extra: Partial<Party> = {}): Party =>
  ({ id: `${role}-${order}`, name, role, order, aliases: [], description: '', ...extra });

describe('the Overview line of names', () => {
  it('puts the word between the two sides only, in the register order', () => {
    expect(partiesLineOf([
      party('Kavren Solwick', 'respondent', 2), party('Zorvan Quillfeather', 'petitioner', 1),
      party('Mirel Tandakar', 'respondent', 1), party('Tovin Ashgrove', 'proforma_respondent', 1),
    ], 'versus', false)).toBe('Zorvan Quillfeather versus Mirel Tandakar, Kavren Solwick, Tovin Ashgrove');
  });

  it('puts a deponent on neither side, and another person only where the paper has that side', () => {
    const list = [party('Zorvan Quillfeather', 'petitioner', 1), party('Mirel Tandakar', 'respondent', 1),
      party('Kavren Solwick', 'deponent', 1), party('Tovin Ashgrove', 'other_person', 1)];
    expect(partiesLineOf(list, 'versus', false)).toBe('Zorvan Quillfeather versus Mirel Tandakar');
    expect(partiesLineOf(list, 'versus', true)).toBe('Zorvan Quillfeather versus Mirel Tandakar, Tovin Ashgrove');
  });

  it('claims no side while none is chosen, and says nothing without a name', () => {
    expect(partiesLineOf([party('Zorvan Quillfeather', 'petitioner', 1, { roleChosen: false }),
      party('Mirel Tandakar', 'petitioner', 2, { roleChosen: false })], 'versus', false))
      .toBe('Zorvan Quillfeather, Mirel Tandakar');
    expect(partiesLineOf([party('Zorvan Quillfeather', 'petitioner', 1), party('Mirel Tandakar', 'respondent', 1),
      party('Kavren Solwick', 'petitioner', 2, { roleChosen: false })], 'versus', false))
      .toBe('Zorvan Quillfeather versus Mirel Tandakar; Kavren Solwick');
    expect(partiesLineOf([party('  ', 'petitioner', 1)], 'versus', false)).toBeNull();
    expect(partiesLineOf([party('Zorvan Quillfeather', 'petitioner', 1)], 'versus', false)).toBe('Zorvan Quillfeather');
  });
});
