// A party counts only once it has a name: a blank row never enables "Review masked text" (decision 6.5).
import type { Party } from '@arzi/core/matter';

export const hasNamedParty = (parties: readonly Party[]): boolean => parties.some((party) => party.name.trim() !== '');
