import type { Party } from './matter'

/** Every name text a party goes by: its name, its aliases and the person it signs for. */
export const partyNameTexts = (party: Pick<Party, 'name' | 'aliases' | 'signingFor'>): string[] => {
  const aliases: readonly unknown[] = Array.isArray(party.aliases) ? party.aliases : []
  const signingFor = typeof party.signingFor === 'string' ? [party.signingFor] : []
  return [party.name, ...aliases, ...signingFor]
    .filter((raw): raw is string => typeof raw === 'string')
    .map((raw) => raw.replace(/\s+/gu, ' ').trim())
    .filter((raw) => raw !== '')
}
