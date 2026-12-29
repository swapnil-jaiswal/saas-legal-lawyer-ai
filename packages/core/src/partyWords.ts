import type { Party } from './matter'

/** Every name text a party goes by: its name and its aliases. The person a deponent signs for is a different
 *  person (casePeople.ts gives him an entry of his own), never one more name of the party. */
export const partyNameTexts = (party: Pick<Party, 'name' | 'aliases'>): string[] => {
  const aliases: readonly unknown[] = Array.isArray(party.aliases) ? party.aliases : []
  return [party.name, ...aliases]
    .filter((raw): raw is string => typeof raw === 'string')
    .map((raw) => raw.replace(/\s+/gu, ' ').trim())
    .filter((raw) => raw !== '')
}
