// hasNamedParty: a party counts only once it has a name, so a blank row never enables "Review masked text".
import { describe, expect, it } from 'vitest';
import type { Party } from '@arzi/core/matter';
import { hasNamedParty } from './partyNames';

const party = (id: string, name: string): Party => ({ id, role: 'petitioner', order: 1, name, aliases: [], description: '' });

describe('hasNamedParty', () => {
  it('is false with no parties at all', () => {
    expect(hasNamedParty([])).toBe(false);
  });

  it('is false when every party is blank or only spaces', () => {
    expect(hasNamedParty([party('p1', ''), party('p2', '')])).toBe(false);
    expect(hasNamedParty([party('p1', '   '), party('p2', ' \t ')])).toBe(false);
  });

  it('is true when at least one party has a name, also beside blank rows', () => {
    expect(hasNamedParty([party('p1', 'Zorvan Quillfeather')])).toBe(true);
    expect(hasNamedParty([party('p1', '   '), party('p2', 'Zorvan Quillfeather')])).toBe(true);
  });
});
