// The Overview's one line of names: "A versus B". The word stands between the two sides only; the names of one side are
// joined by commas, in the register's order. A deponent is on neither side.
import type { MatterBodyV1 } from '@arzi/core/matter';

type Party = MatterBodyV1['parties'][number];

export const partiesLineOf = (parties: readonly Party[], versus: string, otherPersonIsASide: boolean): string | null => {
  const named = parties.filter((party) => party.name.trim() !== '').slice()
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const side = (roles: readonly Party['role'][]): string => roles
    .flatMap((role) => named.filter((party) => party.role === role && party.roleChosen !== false))
    .map((party) => party.name.trim())
    .join(', ');
  const sides = [
    side(['petitioner']),
    side(otherPersonIsASide ? ['respondent', 'proforma_respondent', 'other_person'] : ['respondent', 'proforma_respondent']),
  ].filter((names) => names !== '');
  // A party whose side is still to be chosen stands apart: the line claims no side for it, and does not hide it.
  const unchosen = named.filter((party) => party.roleChosen === false).map((party) => party.name.trim()).join(', ');
  if (sides.length > 0) return `${sides.join(` ${versus} `)}${unchosen === '' ? '' : `; ${unchosen}`}`;
  // No side is chosen yet: the names alone, which claim no side.
  return named.length === 0 ? null : named.map((party) => party.name.trim()).join(', ');
};
