// C4-1: the people list of a case. Waits for PR 98. Imports masking.ts and never edits it.
// The list holds every name of a case: a person marked hidden is never offered or left uncovered. Hiding is the
// default: a person with no change at all, or any in-force change that is not an express 'false', stays hidden.
import type { CasePerson, CaseStamp } from './caseTypes'
import type { Party } from './matter'
import type { MaskEntry, MaskMap } from './masking'
import { compareForm, mask, suggestNames } from './masking'
import { changesInForce } from './caseState'
import { isHiddenWord } from './hiddenWords'
import { partyNameTexts } from './partyWords'

const fold = (text: string): string => (typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim() : '')

// The person a deponent signs for (a ward, a minor, a firm) is a different person from the deponent: an entry of
// his own on the list, with an id that is the same from paper to paper and after a reload.
const signedForId = (name: string): string => `signed-for:${compareForm(name)}`

const nameKeys = (person: CasePerson): string[] => {
  const raws = [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]
  const keys: string[] = []
  for (const raw of raws) {
    const key = compareForm(typeof raw === 'string' ? raw : '')
    if (key !== '' && !keys.includes(key)) keys.push(key)
  }
  return keys
}

/** A person stays hidden when no change is in force, or any change in force is not an express 'false'. Damaged
 *  history hides rather than shows. */
const isHidden = (person: CasePerson): boolean => {
  const inForce = changesInForce(person.hide)
  if (inForce.length === 0) return true
  return inForce.some((change) => change.value !== false)
}

/** The list with every party and hidden word of a paper on it. A name already there gains only the new spellings.
 *  Never removes and never turns hiding back on for a name the advocate took off. Same array back when nothing is new. */
export const peopleWithParties = (people: readonly CasePerson[], parties: readonly Party[], stamp: CaseStamp): readonly CasePerson[] => {
  const next: CasePerson[] = people.map((person) => ({
    ...person,
    aliases: Array.isArray(person.aliases) ? [...person.aliases] : [],
    hide: Array.isArray(person.hide) ? person.hide : [],
  }))
  let changed = false
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object') continue
    const typed = fold(party.name ?? '')
    if (typed !== '') {
      const rawAliases = partyNameTexts(party).slice(1).map((alias) => fold(alias)).filter((alias) => alias !== '')
      const key = compareForm(typed)
      const held = next.find((person) => nameKeys(person).includes(key))
      if (held !== undefined) {
        const known = new Set(nameKeys(held))
        const aliases = Array.isArray(held.aliases) ? [...held.aliases] : []
        for (const alias of rawAliases) {
          const aliasKey = compareForm(alias)
          if (aliasKey === '' || known.has(aliasKey)) continue
          known.add(aliasKey)
          aliases.push(alias)
          changed = true
        }
        if (aliases.length !== held.aliases.length) held.aliases = aliases
      } else {
        const aliases: string[] = []
        const known = new Set<string>([key])
        for (const alias of rawAliases) {
          const aliasKey = compareForm(alias)
          if (aliasKey === '' || known.has(aliasKey)) continue
          known.add(aliasKey)
          aliases.push(alias)
        }
        next.push({ id: stamp.newId(), name: typed, aliases, kind: isHiddenWord(party) ? 'word' : 'party', hide: [] })
        changed = true
      }
    }
    const signedFor = fold(typeof party.signingFor === 'string' ? party.signingFor : '')
    if (signedFor !== '') {
      const forKey = compareForm(signedFor)
      if (!next.some((person) => nameKeys(person).includes(forKey))) {
        next.push({ id: signedForId(signedFor), name: signedFor, aliases: [], kind: 'party', hide: [] })
        changed = true
      }
    }
  }
  return changed ? next : people
}

/** The people whose names are hidden now (CasePerson.hide). */
export const hiddenPeople = (people: readonly CasePerson[]): CasePerson[] =>
  (Array.isArray(people) ? people : []).filter(isHidden)

/** Takes a word off the list or puts it back, as a change after every change in force. */
export const setPersonHidden = (people: readonly CasePerson[], personId: string, hide: boolean, stamp: CaseStamp): CasePerson[] => {
  const list = Array.isArray(people) ? people : []
  if (!list.some((person) => person.id === personId)) return [...list]
  return list.map((person) => {
    if (person.id !== personId) return person
    const before = Array.isArray(person.hide) ? person.hide : []
    const after = changesInForce(before).map((change) => change.id)
    return { ...person, hide: [...before, { id: stamp.newId(), value: hide !== false, after, at: stamp.at, device: stamp.device }] }
  })
}

/** The names suggested in typed words that are not on the list yet (suggestNames of masking.ts). */
export const namesToOffer = (texts: readonly string[], people: readonly CasePerson[]): string[] => {
  const known = new Set<string>()
  const entries: MaskEntry[] = []
  for (const person of Array.isArray(people) ? people : []) {
    if (person === null || typeof person !== 'object') continue
    const raws = [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]
    for (const raw of raws) {
      const text = fold(raw ?? '')
      const key = compareForm(text)
      if (key === '' || known.has(key)) continue
      known.add(key)
      entries.push({ original: text, token: `[[PARTY_${entries.length + 1}]]` })
    }
  }
  const map: MaskMap = { entries }
  const offered: string[] = []
  const seen = new Set<string>()
  for (const text of Array.isArray(texts) ? texts : []) {
    if (typeof text !== 'string' || text === '') continue
    for (const name of suggestNames(text)) {
      const key = compareForm(name)
      if (key === '' || seen.has(key) || known.has(key)) continue
      // Any other spelling the map already hides, whole or within a possessive, holds a listed name: stay off it.
      if (entries.length > 0 && mask(name, map) !== name) continue
      seen.add(key)
      offered.push(name)
    }
  }
  return offered
}
