import { describe, expect, it } from 'vitest'
import type { CasePerson } from '@arzi/core/caseTypes'
import type { MatterBodyV1, Party } from '@arzi/core/matter'
import { matterOf, personOf, stampOf } from '@arzi/core/caseFixtures'
import { buildMaskMapFromParties, findUnmasked, mask, maskDeep, unmask } from '@arzi/core/masking'
import { withLeave, type PaperLeaves } from '@arzi/core/caseNameDecisions'
import { emptyNameChoices, withWordChoice, type CaseNameChoices } from '@arzi/core/nameChoices'
import { guardRequest } from './caseNameGuard'
import { guardLinkedRequest } from './caseGuardRequest'

const visible = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }
const linkedMatter = () => matterOf({
  docTypeId: 'petition',
  parties: [{ ...visible }],
  caseRegister: { version: 1, state: 'in', links: [] },
} as unknown as Partial<MatterBodyV1>)

const PEOPLE: [string, string][] = [
  ['Orsolin Vantrepp', 'ओर्सोलिन वांट्रेप'],
  ['Mirel Tandakar', 'मिरेल टंडाकर'],
  ['Quenby Sorvath', 'क्वेन्बी सोरवाथ'],
  ['Daxil Pemberly', 'डैक्सिल पेम्बर्ली'],
  ['Noraline Fennwick', 'नोरालिन फेनविक'],
  ['Bramwell Ostrova', 'ब्रामवेल ओस्त्रोवा'],
]
const people: CasePerson[] = PEOPLE.map(([latin, dev], i) => personOf(`p${i}`, latin, [dev]))

const formsOf = (person: CasePerson): string[] => [person.name, ...person.aliases]

const petition = (kind: 'en' | 'hi' | 'mixed'): string => {
  const paragraphs: string[] = []
  for (let page = 1; page <= 10; page += 1) {
    for (let row = 0; row < 8; row += 1) {
      const [latin, dev] = PEOPLE[(page + row) % PEOPLE.length] as [string, string]
      const useLatin = kind === 'en' || (kind === 'mixed' && (page + row) % 2 === 0)
      const name = useLatin ? latin : dev
      const words = name.split(' ')
      const first = words[0] as string
      const second = words[1] as string
      if (kind === 'hi' || !useLatin) {
        paragraphs.push(`पृष्ठ ${page} में ${name} ने कहा। इसे ${name} को सौंपा गया।`)
        paragraphs.push(`पहले ${first} बोला। फिर ${second} रुका। ${name} के साथ दो लोग और थे।`)
      } else if (kind === 'mixed' && page % 3 === 0) {
        const other = people[(page + row + 1) % people.length] as CasePerson
        const otherName = kind === 'mixed' && (page + row + 1) % 2 === 0 ? other.aliases[0] as string : other.name
        paragraphs.push(`The record names ${name} and ${otherName} as parties.`)
        paragraphs.push(`Earlier ${first} spoke. Later ${second} waited with ${name}'s papers.`)
      } else {
        paragraphs.push(`The notice was served on ${name} at the office. It was read by ${name}.`)
        paragraphs.push(`Earlier ${first} spoke alone. Later ${second} waited. The statement of ${name} was filed.`)
      }
    }
    paragraphs.push(`The clerk read the note again for page ${page} and signed it in the margin with the date and place.`)
  }
  return paragraphs.join('\n')
}

const choicesNone: CaseNameChoices | null = null

describe('guardRequest with names', () => {
  it('leaves a paper without a case link byte-identical and adds nothing', () => {
    const matter = matterOf({ docTypeId: 'petition', parties: [{ ...visible }], reliefSought: 'Direct Mirel Tandakar to open.' } as unknown as Partial<MatterBodyV1>)
    const built = { text: 'Direct Mirel Tandakar to open.' }
    const guarded = guardRequest({ matter, people, build: () => built, newId: stampOf('g').newId,
      names: { choices: choicesNone, leaves: {} } })
    expect(guarded.matter).toBe(matter)
    expect(guarded.request).toBe(built)
    expect(guarded.added).toEqual([])
    expect(guarded.open).toEqual([])
    expect(guarded.leave).toEqual([])
  })

  it('adds whole forms as guard words and gives no form readable after masking', () => {
    for (const kind of ['en', 'hi', 'mixed'] as const) {
      const text = petition(kind)
      expect(text.length).toBeGreaterThan(10_000)
      const guarded = guardRequest({ matter: linkedMatter(), people, build: () => ({ texts: [text] }),
        newId: stampOf('g').newId, names: { choices: choicesNone, leaves: {} } })
      expect(guarded.open.length).toBeGreaterThan(0)
      expect(guarded.open.length).toBeLessThanOrEqual(12)
      const map = buildMaskMapFromParties(guarded.matter.parties)
      const masked = mask(text, map)
      for (const person of people) {
        for (const form of formsOf(person)) {
          const pieces = form.split(/\s+/)
          const pattern = new RegExp(pieces.map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'u')
          expect(pattern.test(masked), `${kind}: ${form}`).toBe(false)
        }
      }
      expect(unmask(masked, map)).toBe(text)

      let leaves: PaperLeaves = {}
      for (const row of guarded.open) leaves = withLeave(leaves, row)
      const again = guardRequest({ matter: linkedMatter(), people, build: () => ({ texts: [text] }),
        newId: stampOf('g').newId, names: { choices: choicesNone, leaves } })
      expect(again.open, kind).toEqual([])
    }
  })

  it('passes choices and leaves through the linked request guard', () => {
    const matter = matterOf({ docTypeId: 'petition', parties: [{ ...visible }],
      caseLink: { root: 'c1', sourceDraftId: 'c1' } } as unknown as Partial<MatterBodyV1>)
    const text = 'Notice to Mirel Tandakar was served. Tandakar signed it.'
    const guarded = guardLinkedRequest({ matter, people, build: () => ({ texts: [text] }), newId: stampOf('g').newId,
      names: { choices: choicesNone, leaves: {} } })
    expect(guarded.added).toContain('Mirel Tandakar')
    expect(guarded.open.some((row) => row.word === 'tandakar')).toBe(true)
    const leaves = withLeave({}, guarded.open.find((row) => row.word === 'tandakar')!)
    const answered = guardLinkedRequest({ matter, people, build: () => ({ texts: [text] }), newId: stampOf('g').newId,
      names: { choices: choicesNone, leaves } })
    expect(answered.open.some((row) => row.word === 'tandakar')).toBe(false)
  })
})

describe('repairs from the opus check', () => {
  const linked = (parties: readonly Party[] = [visible]) => matterOf({ docTypeId: 'petition', parties: [...parties],
    caseRegister: { version: 1, state: 'in', links: [] } } as unknown as Partial<MatterBodyV1>)
  const hideAll = (rows: ReturnType<typeof guardRequest>['open'], people: CasePerson[],
    hideWords: string[], choices: CaseNameChoices): { hideWords: string[]; choices: CaseNameChoices } => {
    let nextChoices = choices
    const nextHide = [...hideWords]
    const at = '2031-03-01T10:00:00.000Z'
    for (const row of rows) {
      for (const joined of row.joined) if (joined !== '' && !nextHide.includes(joined)) nextHide.push(joined)
      for (const person of people) {
        if (!row.people.includes(person.name)) continue
        nextChoices = withWordChoice(nextChoices, person.id, row.word, 'hide', at)
      }
    }
    return { hideWords: nextHide, choices: nextChoices }
  }

  it('gives a row for the other script in both directions and never sends it without an answer', () => {
    const latin: CasePerson[] = [personOf('p1', 'Mirel Tandakar')]
    const first = guardRequest({ matter: linked(), people: latin, build: () => ({ text: 'मिरेल टंडाकर ने कहा।' }),
      newId: stampOf('g').newId, names: { choices: null, leaves: {} } })
    expect(first.open.some((row) => row.shown.includes('मिरेल') || row.shown.includes('टंडाकर'))).toBe(true)
    const answered = hideAll(first.open, latin, [], emptyNameChoices('c1'))
    const { choices, hideWords } = answered
    const second = guardRequest({ matter: linked(), people: latin, build: () => ({ text: 'मिरेल टंडाकर ने कहा।' }),
      newId: stampOf('g').newId, names: { choices, leaves: {}, hideWords } })
    expect(second.open).toEqual([])
    const map = buildMaskMapFromParties(second.matter.parties)
    const masked = mask('मिरेल टंडाकर ने कहा।', map)
    expect(masked).not.toContain('मिरेल')
    expect(masked).not.toContain('टंडाकर')
    expect(findUnmasked(masked, map)).toEqual([])

    const dev: CasePerson[] = [personOf('p1', 'मिरेल टंडाकर')]
    const reverse = guardRequest({ matter: linked(), people: dev, build: () => ({ text: 'Mirel Tandakar signed.' }),
      newId: stampOf('g').newId, names: { choices: null, leaves: {} } })
    expect(reverse.open.some((row) => row.shown.toLowerCase().includes('mirel'))).toBe(true)
  })

  it('honours an explicit hide of initials in the request', () => {
    const people = [personOf('p1', 'R.K. Tandakar')]
    const choices = withWordChoice(emptyNameChoices('c1'), 'p1', 'rk', 'hide', '2031-03-01T10:00:00.000Z')
    const out = guardRequest({ matter: linked(), people, build: () => ({ text: 'R.K. came. RK left.' }),
      newId: stampOf('g').newId, names: { choices, leaves: {} } })
    expect(out.open).toEqual([])
    const map = buildMaskMapFromParties(out.matter.parties)
    const masked = mask('R.K. came. RK left.', map)
    expect(masked).not.toMatch(/R\.?K/i)
    expect(findUnmasked(masked, map)).toEqual([])
  })

  it('shows the place the last check refuses with Hide these words here, and Hide clears it', () => {
    const hidden = { id: 'ph', role: 'other_person' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: 'hidden', hidden: true as const }
    const party = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Tandakar Rao', aliases: [], description: '' }
    const people = [personOf('p1', 'Mirel Tandakar')]
    const matter = linked([party, hidden])
    const first = guardRequest({ matter, people, build: () => ({ text: 'Mirel Tandakar Rao came.' }),
      newId: stampOf('g').newId, names: { choices: null, leaves: {} } })
    expect(first.open.length).toBeGreaterThan(0)
    expect(first.open.some((row) => row.place !== undefined)).toBe(true)
    const hideWords = [...new Set(first.open.flatMap((row) => row.joined))]
    const second = guardRequest({ matter, people, build: () => ({ text: 'Mirel Tandakar Rao came.' }),
      newId: stampOf('g').newId, names: { choices: null, leaves: {}, hideWords } })
    expect(second.open).toEqual([])
    const map = buildMaskMapFromParties(second.matter.parties)
    expect(findUnmasked(mask('Mirel Tandakar Rao came.', map), map)).toEqual([])
    expect(findUnmasked(JSON.stringify(maskDeep({ text: 'Mirel Tandakar Rao came.' }, map)), map)).toEqual([])
  })

  it('says how many places a word has in one long sentence', () => {
    const pad = 'lorem ipsum dolor sit amet '.repeat(20)
    const text = `${pad}Tandakar ${pad}Tandakar ${pad}Tandakar.`
    const people = [personOf('p1', 'Mirel Tandakar')]
    const out = guardRequest({ matter: linked(), people, build: () => ({ text }), newId: stampOf('g').newId,
      names: { choices: null, leaves: {} } })
    const row = out.open.find((one) => one.word === 'tandakar')
    expect(row?.sentenceCounts).toEqual([3])
  })
})

describe('the card sentence shows the advocate\'s own words', () => {
  it('puts party names back on the card and never in the request', () => {
    const party = { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Mohan Lal', aliases: [], description: '' }
    const matter = matterOf({ docTypeId: 'petition', parties: [party],
      caseRegister: { version: 1, state: 'in', links: [] } } as unknown as Partial<MatterBodyV1>)
    const people = [personOf('p1', 'Janaki Verma')]
    const raw = 'Janaki came to the rented shop and met Mohan Lal there on a Tuesday.'
    const masked = maskDeep(raw, buildMaskMapFromParties(matter.parties)) as string
    expect(masked).toContain('[[PARTY_')
    const request = { maskedText: masked }
    const out = guardRequest({ matter, people, build: () => request, newId: stampOf('g').newId,
      names: { choices: null, leaves: {} } })
    const row = out.open.find((one) => one.word.includes('janaki'))
    expect(row).toBeDefined()
    expect(row?.sentences.some((sentence) => sentence.includes('Mohan Lal') && !sentence.includes('[['))).toBe(true)
    expect(out.request).toBe(request)
    expect(out.request.maskedText).toContain('[[PARTY_')
  })
})
