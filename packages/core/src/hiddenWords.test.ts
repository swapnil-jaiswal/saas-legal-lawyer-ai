// V6A-MASKCORE: a word the advocate hides from the model. It is kept in the register as a Party with role
// 'other_person' and hidden: true, so the one mask map covers it on every path, and it is never a party anywhere else.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter'
import type { AnnexureReport, ExportGateInput, PartValues } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import { addHiddenWord, hiddenWordsOf, isHiddenWord, realParties, removeHiddenWord, suggestPlaces, withRealParties }
  from './hiddenWords'
import { buildMaskMapFromParties, findUnmasked, mask, maskDeep, suggestNames, unmaskDeep, visibleNameParts }
  from './masking'
import { buildSectionRequest } from './sections'
import { causeTitle, emptyMatter } from './matterOps'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { exportGate } from './exportGate'
import { deponentEntry, deponentOnRegister } from './filingChoices'
import { printedTexts } from './printedTexts'
import { findContradictions } from './consistency'
import { sha256Hex } from './hash'
import { COURT_TEMPLATE_DATA } from './templateData'
import { DEFAULT_TEMPLATE } from './template'

const NOW = '2031-04-05T09:00:00.000Z'
const HIDDEN_DESCRIPTION = 'A word or name the advocate chose to hide. It is not a party to the case.'

const ids = (): (() => string) => { let n = 0; return () => `h-${String(++n)}` }
const party = (id: string, role: Party['role'], order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role, order, name, aliases, description: '' })

// Two registered parties: the register every hidden word is added to.
const REGISTER: readonly Party[] = [
  party('p1', 'petitioner', 1, 'Zorvan Quillfeather', ['Z. Quillfeather']),
  party('p2', 'respondent', 2, 'Mirel Tandakar'),
]
const hidden = (id: string, order: number, name: string, role: Party['role'] = 'other_person'): Party =>
  ({ id, role, order, name, aliases: [], description: '', hidden: true })

/** The register after hiding one phrase (the test fails loudly if the phrase is refused). */
const hide = (text: string, parties: readonly Party[] = REGISTER): Party[] => {
  const added = addHiddenWord(parties, text, ids())
  if (!added.ok) throw new Error(`hidden word refused: ${added.problem}`)
  return added.parties
}
const mapOf = (parties: readonly Party[]): ReturnType<typeof buildMaskMapFromParties> => buildMaskMapFromParties([...parties])
const tokenIn = (parties: readonly Party[], original: string): string | undefined =>
  mapOf(parties).entries.find((entry) => entry.original === original)?.token

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: ['f1'], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

// A matter with two parties, written before hidden words existed: no party carries the flag.
const oldMatter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form',
  impugnedOrder: { text: 'Invented order text, passed at Zentapur.', date: '2030-01-15', authority: 'Invented Authority', reference: 'Inv-1' },
  bareFacts: 'Zorvan Quillfeather lives at Zentapur.',
  reliefSought: 'Quash the invented order.',
  stay: { sought: true, interimRelief: 'Stay the invented order.' },
  parties: [{ ...REGISTER[0]!, description: 'the petitioner' }, { ...REGISTER[1]!, description: 'the respondent' }],
  facts: [{ id: 'f1', text: 'Zorvan Quillfeather served notice on Mirel Tandakar.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: NOW }],
  chronology: [{ id: 'c1', date: '2030-01-15', dateText: '15.01.2030', event: 'The order was passed against Zorvan Quillfeather.',
    factIds: ['f1'], annexureId: 'a1', quote: null, status: 'confirmed' }],
  annexures: [{ id: 'a1', label: 'Annexure 1', description: 'The invented order', date: '2030-01-15', attached: true, scanned: false }],
  interview: [], questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Inv. No. 42', advocateName: 'Invented Advocate',
    advocateEnrolment: 'ENR-1', counselFor: 'Zorvan Quillfeather', deponent: 'Zorvan Quillfeather', place: 'Zentapur', date: '1 of Month, 2030' },
  sections: {
    facts: sec('facts', [para('f-1', 'Zorvan Quillfeather says the order is wrong.')]),
    grounds: sec('grounds', [para('g-1', 'Mirel Tandakar acted without power.')]),
  },
})

// The day the request is built for is fixed here: the body carries `today` (1109c87c: the India day the draft is
// asked on), read from the clock when the caller passes none, so a fixed day keeps the byte digest the same each run.
const TODAY = '2031-04-05'
const request = (m: MatterBodyV1) => buildSectionRequest({ m, matterId: 'mat-1', sectionId: 'facts', instruction: null,
  requestId: 'req-1', passageText: () => null, today: TODAY })
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const buildDoc = (m: MatterBodyV1): ReturnType<typeof buildCaseDocument> => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'petition', template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented matter', labels: new Map([['a1', 'Annexure 1']]),
    values, now: NOW, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

describe('addHiddenWord', () => {
  it('trims the phrase, folds its inner spaces and puts it last with the next order number and a new id', () => {
    const out = hide('  Zentapur   school ')
    expect(out).toHaveLength(3)
    expect(out[2]).toEqual({ id: 'h-1', role: 'other_person', order: 3, name: 'Zentapur school', aliases: [], description: '',
      hidden: true })
    // The register it was given is left as it was.
    expect(REGISTER.map((one) => one.name)).toEqual(['Zorvan Quillfeather', 'Mirel Tandakar'])
    expect(REGISTER.some(isHiddenWord)).toBe(false)
  })

  it('folds a phrase typed with a line break, a tab or a no-break space between its words', () => {
    const out = hide('Zentapur\n\tschool')
    expect(out[2]?.name).toBe('Zentapur school')
  })

  it.each(['a', 'A', 'z 9', '', '   '])('refuses the phrase %j as too_short', (text) => {
    expect(addHiddenWord(REGISTER, text, ids())).toEqual({ ok: false, problem: 'too_short' })
  })

  it.each(['the', 'The', 'and', 'of', 'march', 'March', 'october', 'teacher', 'Assistant Teacher', 'District Officer',
    'Principal Secretary', 'Executive Engineer', 'Chief Medical Officer', 'Station House Officer', 'High Court'])(
    'refuses the phrase %j as common_word', (text) => {
      expect(addHiddenWord(REGISTER, text, ids())).toEqual({ ok: false, problem: 'common_word' })
    })

  it.each(['[[PARTY_1]]', 'PARTY', 'party', 'PARTY_2', 'party_12', '{{para:f1}}', 'Zentapur ]]', '[[Zentapur'])(
    'refuses the phrase %j as looks_like_code', (text) => {
      expect(addHiddenWord(REGISTER, text, ids())).toEqual({ ok: false, problem: 'looks_like_code' })
    })

  it.each(['1', '12', '1234', '2018', '01.02.2024', '123456', '98,76,54,32,100'])(
    'refuses the short number %j and says that it is a number', (text) => {
      expect(addHiddenWord(REGISTER, text, ids())).toEqual({ ok: false, problem: 'looks_like_code' })
    })

  it.each([['+91 98765', '43210'], ['98765', '43210'], ['(0522)', '2345678'], ['2345 6789', '0123']])(
    'hides the long number %j %j in every way it is written', (first, second) => {
      const typed = [first, second].join(' ')
      const out = addHiddenWord(REGISTER, typed, ids())
      expect(out.ok).toBe(true)
      if (!out.ok) return
      const map = buildMaskMapFromParties(out.parties)
      for (const written of [typed, typed.replace(/ /g, ''), typed.replace(/ /g, '-')]) {
        const text = `Call ${written} about the rent in 2018.`
        const masked = mask(text, map)
        expect(masked).not.toMatch(/\d{4}.*\d{4}/)
        expect(masked).toContain('in 2018.')
      }
      expect(addHiddenWord(out.parties, typed.replace('+91 ', ''), ids())).toEqual({ ok: false, problem: 'already_hidden' })
    })

  it('refuses a name, an alias or a hidden word it already holds, ignoring case and spacing', () => {
    const withHidden = hide('Zentapur school')
    for (const text of ['zorvan quillfeather', 'Zorvan  Quillfeather', 'Z. Quillfeather', 'z.  quillfeather',
      'ZENTAPUR SCHOOL', 'zentapur   school']) {
      expect(addHiddenWord(withHidden, text, ids())).toEqual({ ok: false, problem: 'already_hidden' })
    }
  })

  it('takes a phrase of one long word, a name and a place as it is given', () => {
    for (const text of ['Zentapur', 'Zentapur school', 'Zentapur Public School', 'the gate of Zentapur school']) {
      const added = addHiddenWord(REGISTER, text, ids())
      expect(added.ok).toBe(true)
      if (added.ok) expect(added.parties[2]?.name).toBe(text)
    }
  })
})

describe('realParties', () => {
  it('gives the same array back when nothing is hidden', () => {
    expect(realParties(REGISTER)).toBe(REGISTER)
  })

  it('leaves the hidden words out and keeps the real parties in register order', () => {
    const parties = hide('Zentapur school')
    expect(realParties(parties).map((one) => one.name)).toEqual(['Zorvan Quillfeather', 'Mirel Tandakar'])
    expect(hiddenWordsOf(parties).map((one) => one.name)).toEqual(['Zentapur school'])
  })

  it('puts the hidden words after the real parties when the register is rebuilt, and removes one by its id', () => {
    const parties = hide('Zentapur school')
    const rebuilt = withRealParties(parties, [party('p9', 'petitioner', 9, 'Lysa Brenwick')])
    expect(rebuilt.map((one) => one.name)).toEqual(['Lysa Brenwick', 'Zentapur school'])
    expect(removeHiddenWord(parties, 'h-1').map((one) => one.name)).toEqual(['Zorvan Quillfeather', 'Mirel Tandakar'])
    // An id of a real party removes nothing.
    expect(removeHiddenWord(parties, 'p1')).toHaveLength(3)
  })
})

describe('the mask map', () => {
  it('keeps every token of the real parties as it was', () => {
    const before = mapOf(REGISTER)
    const after = mapOf(hide('Zentapur school'))
    for (const name of ['Zorvan Quillfeather', 'Mirel Tandakar']) {
      expect(after.entries.find((entry) => entry.original === name))
        .toEqual(before.entries.find((entry) => entry.original === name))
    }
    expect(tokenIn(hide('Zentapur school'), 'Zorvan Quillfeather')).toBe('[[PARTY_1]]')
    expect(tokenIn(hide('Zentapur school'), 'Mirel Tandakar')).toBe('[[PARTY_2]]')
    expect(tokenIn(hide('Zentapur school'), 'Zentapur school')).toBe('[[PARTY_3]]')
  })

  // The stored order of a hidden word says nothing: the map numbers the real parties first, so adding a hidden word
  // never moves a real party's number, and the numbers the role check reads are the numbers the masker writes.
  it('numbers the real parties first even when a hidden word is stored with a lower order', () => {
    const stored: Party[] = [hidden('h-1', 1, 'Zentapur school'), party('p1', 'petitioner', 2, 'Zorvan Quillfeather'),
      party('p2', 'respondent', 3, 'Mirel Tandakar')]
    expect(tokenIn(stored, 'Zorvan Quillfeather')).toBe('[[PARTY_1]]')
    expect(tokenIn(stored, 'Mirel Tandakar')).toBe('[[PARTY_2]]')
    expect(tokenIn(stored, 'Zentapur school')).toBe('[[PARTY_3]]')
  })

  it('replaces the whole phrase and leaves a single word of it alone', () => {
    const map = mapOf(hide('Zentapur school'))
    expect(mask('Zorvan Quillfeather wrote about the Zentapur school.', map)).toBe('[[PARTY_1]] wrote about the [[PARTY_3]].')
    // A word of the phrase standing on its own is not the phrase: it is no party and is not masked.
    expect(mask('The school bell rang for Mirel Tandakar.', map)).toBe('The school bell rang for [[PARTY_2]].')
  })
})

describe('send and return', () => {
  // The one defect a hidden word could bring: a token that comes back as the wrong name, or a phrase that survives.
  it('masks, sends and returns the same text for a matter with two parties and a hidden phrase', () => {
    const base = oldMatter()
    const parties = hide('Zentapur school', base.parties)
    const m: MatterBodyV1 = { ...base, parties, sections: { ...base.sections,
      facts: sec('facts', [para('f-1', 'The Zentapur school gate was shut on Zorvan Quillfeather.')]) } }
    const map = mapOf(parties)
    const sent = maskDeep(request(m), map)
    const sentText = JSON.stringify(sent)
    expect(sentText).toContain('[[PARTY_3]]')
    expect(sentText).not.toContain('Zentapur school')
    expect(sentText).not.toContain('Zorvan Quillfeather')
    expect(sentText).not.toContain('Mirel Tandakar')
    // The model is told what the token is, and that it is no party.
    const hiddenEntry = sent.matter.parties.find((one) => one.name === '[[PARTY_3]]')
    expect(hiddenEntry).toEqual({ name: '[[PARTY_3]]', role: 'other_person', description: HIDDEN_DESCRIPTION })
    // Back again: every word of the advocate's own text returns exactly as it was.
    expect(unmaskDeep(sent, map)).toEqual(request(m))
  })

  it('refuses a body in which the hidden phrase still stands', () => {
    const map = mapOf(hide('Zentapur school'))
    const masked = mask('Zorvan Quillfeather wrote about the Zentapur school.', map)
    expect(findUnmasked(masked, map)).toEqual([])
    expect(findUnmasked(`${masked} The Zentapur school shut.`, map)).toContain('Zentapur school')
    // A single word of the phrase is no name of its own and is never refused.
    expect(findUnmasked(`${masked} The school shut.`, map)).toEqual([])
  })

  it('never offers a word of a hidden phrase as a visible part of a name', () => {
    const parties = hide('Zentapur Vidyalaya')
    const map = mapOf(parties)
    const masked = mask('The Zentapur Vidyalaya gate was open; the Vidyalaya bell rang.', map)
    expect(masked).toBe('The [[PARTY_3]] gate was open; the Vidyalaya bell rang.')
    expect(visibleNameParts(masked, parties)).toEqual([])
    // A real party's surname is still named, so the check that matters still works.
    expect(visibleNameParts(mask('Shri Tandakar replied.', map), parties)).toEqual([{ partyId: 'p2', word: 'Tandakar' }])
  })
})

describe('a hidden word is no party anywhere else', () => {
  // A register whose hidden word carries a role the cause title prints: a body that reached the register by an edit, or
  // a word hidden before the roles were settled. It is still no party, so nothing that prints a party prints it.
  const withHiddenDoc = (): MatterBodyV1 => ({ ...oldMatter(),
    parties: [...oldMatter().parties, hidden('h-1', 3, 'Zentapur school', 'respondent')] })

  it('stays out of the cause title', () => {
    const title = causeTitle(withHiddenDoc())
    expect(title.petitioners.map((one) => one.name)).toEqual(['Zorvan Quillfeather'])
    expect(title.respondents.map((one) => one.name)).toEqual(['Mirel Tandakar'])
    expect(JSON.stringify(title)).not.toContain('Zentapur school')
  })

  it('is never chosen as the deponent and never names a deponent entry', () => {
    const parties: Party[] = [party('d1', 'deponent', 1, 'Zorvan Quillfeather'), hidden('h-1', 2, 'Zentapur school', 'deponent')]
    expect(deponentOnRegister({ parties })?.id).toBe('d1')
    const m: MatterBodyV1 = { ...oldMatter(), parties }
    expect(deponentEntry(m, 'Zentapur school')).toBeNull()
    // The real deponent's entry is still found by the name the file prints.
    expect(deponentEntry(m, 'Zorvan Quillfeather')?.id).toBe('d1')
  })

  it('is in no text the file prints', () => {
    const m = withHiddenDoc()
    const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    expect(printedTexts(m, 'petition', template).map((one) => one.text)).not.toContain('Zentapur school')
    const doc = buildDoc(m)
    expect(JSON.stringify(doc)).not.toContain('Zentapur school')
    // The parties themselves are still printed.
    expect(JSON.stringify(doc)).toContain('Zorvan Quillfeather')
    expect(JSON.stringify(doc)).toContain('Mirel Tandakar')
  })

  it('is left out of the count of parties whose role is not printed', () => {
    const input = (parties: Party[]): ExportGateInput => ({
      matter: { ...emptyMatter(), parties },
      // The gate only needs a valid template, never its values.
      template: { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1,
      unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true } as AnnexureReport, importPending: false, defects: [],
    })
    const detailOf = (parties: Party[]): readonly string[] =>
      exportGate(input(parties)).items.find((one) => one.id === 'details_missing')?.detail ?? []
    // A party whose role is not printed is counted, in the singular.
    expect(detailOf([...REGISTER, party('x1', 'other_person', 3, 'An Invented Third Person')]))
      .toContain('1 party whose role is not printed')
    // Hidden, the same register says nothing to the advocate: it is not a party.
    expect(detailOf(hide('Zentapur school').map((one) => one))).not.toContain('1 party whose role is not printed')
  })

  it('takes no place number in the role check', () => {
    // The first real party is the petitioner. The paragraph calls the token the masker writes "respondent", so the
    // check must answer with the petitioner's own role: the hidden word holds no number of its own.
    const m: MatterBodyV1 = { ...emptyMatter(),
      parties: [hidden('h-1', 1, 'Zentapur school'), party('p1', 'petitioner', 2, 'Zorvan Quillfeather'),
        party('p2', 'respondent', 3, 'Mirel Tandakar')],
      sections: { facts: sec('facts', [para('f1', 'The respondent [[PARTY_1]] ignored the order.')]) } }
    const found = findContradictions(m, DEFAULT_TEMPLATE, ids())
    expect(found).toHaveLength(1)
    expect(found[0]?.message).toContain('the petitioner')
  })

  it('is listed for the model as a word the advocate hid, and as no party', () => {
    const m = withHiddenDoc()
    const prompt = buildSectionRequest({ m, matterId: 'mat-1', sectionId: 'facts', instruction: null, requestId: 'req-1',
      passageText: () => null }).matter
    expect(prompt.parties.find((one) => one.name === 'Zentapur school'))
      .toEqual({ name: 'Zentapur school', role: 'other_person', description: HIDDEN_DESCRIPTION })
    // Every other party keeps the description the advocate typed.
    expect(prompt.parties.find((one) => one.name === 'Mirel Tandakar')).toEqual({ name: 'Mirel Tandakar', role: 'respondent',
      description: 'the respondent' })
  })
})

describe('no hidden word changes anything', () => {
  // Captured from the base tag v15-0, before this piece: the same matter, the same request, the same document.
  // Re-taken for 1109c87c (intended): the request now carries `today`, the India calendar day the draft is asked on.
  // With `today` taken out of the body the digest is the old b56b653f... exactly, so that one field is the only byte
  // added and the hidden-words rule still gives byte-identical output for the same matter and day.
  const V15_BODY_SHA = '2dc07557fd407c2ddecd5e4aad2b66f949d186ccc27ed755647f6dc18dccaa41'
  // The document hash was re-taken after 582ebb0 changed the paper on purpose: the three opening parts now print in
  // the order the choices name (index, memo of parties, cause title) and the index title reads one heading flag.
  // The request body above is unchanged, so the hidden-words rule still gives byte-identical output for the same paper.
  // Re-taken after 0b5baa52 gave the stay application its own verification clause (intended): the stay part now prints
  // that clause. The request body above did not change; the counter-affidavit words (457ef58b) are not in the document.
  // Re-taken for the wider annexure columns of the index and the list of dates (intended): with the old widths put back
  // the digest was the old one.
  const V15_DOC_SHA = '1d5ee0cdb916d9a2938e50d5294a2601ac799f830ee76579d0d52cd53c7b4728'
  // The same paper built as a new draft (paperLayout 2): the new print of 1.58.0.
  const V15_DOC_SHA_NEW = 'b56a2969340ba49d01c317b184b4be9d671a56fb454be44fb20fe6ab3f98ae78'

  it('gives the byte-identical request body of a matter without hidden words', () => {
    const m = oldMatter()
    const body = maskDeep(request(m), mapOf(m.parties))
    expect(sha256Hex(JSON.stringify(body))).toBe(V15_BODY_SHA)
  })

  it('gives the same document parts of a matter without hidden words', () => {
    // The role of a line in the memo of parties came later and is never printed: all else is as it was in 1.5.
    const withoutRole = (key: string, value: unknown): unknown => (key === 'role' ? undefined : value)
    expect(sha256Hex(JSON.stringify(buildDoc(oldMatter()), withoutRole))).toBe(V15_DOC_SHA)
  })

  it('gives the same new-draft document parts of a matter without hidden words', () => {
    const withoutRole = (key: string, value: unknown): unknown => (key === 'role' ? undefined : value)
    expect(sha256Hex(JSON.stringify(buildDoc({ ...oldMatter(), paperLayout: 2 }), withoutRole))).toBe(V15_DOC_SHA_NEW)
  })
})

describe('suggestPlaces', () => {
  it('offers a place or an office named by one or more capitalised words', () => {
    expect(suggestPlaces('The order was passed at the Zentapur school on that day.')).toEqual(['Zentapur school'])
    expect(suggestPlaces('Zentapur Public School stayed shut.')).toEqual(['Zentapur Public School'])
    expect(suggestPlaces('Notice went to Mirel Tandakar of the Zentapur BANK.')).toEqual(['Zentapur BANK'])
  })

  it('reads the place word in either case and offers a phrase once, in the order of the text', () => {
    expect(suggestPlaces('Zentapur school, then Mirel College, then the Zentapur school again.'))
      .toEqual(['Zentapur school', 'Mirel College'])
  })

  it('offers nothing when the capitalised part is only ordinary words, or has no capital at all', () => {
    expect(suggestPlaces('High Court')).toEqual([])
    expect(suggestPlaces('The Bank')).toEqual([])
    expect(suggestPlaces('District Board')).toEqual([])
    expect(suggestPlaces('the school')).toEqual([])
    // "State Bank of India" would need a rule the brief only permits, not one it asks for: "State" is an ordinary
    // word of NOT_A_NAME, so the capitalised part is only ordinary words and nothing is offered.
    expect(suggestPlaces('State Bank of India')).toEqual([])
  })

  it('allows one small word between the capitalised part and the place word', () => {
    expect(suggestPlaces('The gate of the Zentapur of School was shut.')).toEqual(['Zentapur of School'])
  })

  // Capitalisation is an English habit: a Devanagari word carries no capital letter, so a Hindi phrase is never
  // offered. No attempt is made to read Hindi place words, and none is guessed.
  it('offers nothing for Hindi text', () => {
    expect(suggestPlaces('यह जिला स्कूल बंद था।')).toEqual([])
    expect(suggestPlaces('जिला विद्यालय, ज़ेंटापुर')).toEqual([])
  })

  it('is a read only: the text is left as it is', () => {
    const text = 'The Zentapur school was shut.'
    suggestPlaces(text)
    expect(text).toBe('The Zentapur school was shut.')
  })
})

describe('suggestNames', () => {
  it('strips a job title or an office from the front of a run', () => {
    expect(suggestNames('Assistant Teacher Zorvan Quillfeather was present.')).toContain('Zorvan Quillfeather')
    expect(suggestNames('District Officer Mirel Tandakar signed.')).toContain('Mirel Tandakar')
    expect(suggestNames('Station House Officer Rovan Selk signed.')).toContain('Rovan Selk')
    expect(suggestNames('Executive Engineer Lysa Brenwick signed.')).toContain('Lysa Brenwick')
  })

  it.each(['Assistant Teacher', 'District Officer', 'Executive Engineer', 'Principal Secretary', 'Station House Officer',
    'Chief Medical Officer'])('drops the run %j, which is only titles', (text) => {
      expect(suggestNames(`The ${text} wrote to the office.`)).toEqual([])
    })

  // A title word that is also a common surname is no title here: a missed name is worse than an extra suggestion.
  it.each(['Chaudhary Zorvan Quillfeather', 'Patwari Mirel Tandakar', 'Munshi Rovan Selk', 'Vakil Lysa Brenwick'])(
    'never strips the surname in %j', (name) => {
      expect(suggestNames(`The clerk met ${name} today.`)).toContain(name)
    })

  it('keeps every word of a run that holds a name', () => {
    expect(suggestNames('Assistant Teacher Zorvan Quillfeather of the Zentapur school.')).toContain('Zorvan Quillfeather')
  })
})

// Review of version 1.5: a hidden phrase can share a word with a party's name in one text. Hiding a word may only ever
// hide more, so the name keeps its token, and a name the last check refused before is still refused.
describe('a hidden phrase that overlaps a name', () => {
  const held = [...REGISTER, hidden('h1', 3, 'Zentapur Zorvan')]
  const map = buildMaskMapFromParties(held)

  it('leaves the party its own token and reports what is left of the phrase', () => {
    const masked = mask('On Monday Zentapur Zorvan Quillfeather met the clerk.', map)
    expect(masked).toBe('On Monday Zentapur [[PARTY_1]] met the clerk.')
    expect(findUnmasked(masked, map)).toEqual(['Zentapur Zorvan'])
    expect(findUnmasked(JSON.stringify({ facts: [masked] }), map)).toEqual(['Zentapur Zorvan'])
    expect(mask('Zentapur Zorvan went.', map)).toBe('[[PARTY_3]] went.')
  })

  it('lets the text go once the rest is hidden as well', () => {
    const more = buildMaskMapFromParties([...held, hidden('h2', 4, 'Zentapur')])
    const text = 'On Monday Zentapur Zorvan Quillfeather met the clerk.'
    const masked = mask(text, more)
    expect(masked).toBe('On Monday [[PARTY_4]] [[PARTY_1]] met the clerk.')
    expect(findUnmasked(masked, more)).toEqual([])
    expect(unmaskDeep(masked, more)).toBe(text)
  })

  it('hides a longer phrase whole when it holds the whole name', () => {
    const house = buildMaskMapFromParties([...REGISTER, hidden('h1', 3, 'Mirel Tandakar House')])
    const text = 'Mirel Tandakar House was shut. Mirel Tandakar left.'
    expect(mask(text, house)).toBe('[[PARTY_3]] was shut. [[PARTY_2]] left.')
    expect(findUnmasked(mask(text, house), house)).toEqual([])
    expect(unmaskDeep(mask(text, house), house)).toBe(text)
  })

  // The masker does not read a name across these, the last check does. It did before the phrase was hidden.
  it.each(['Zentapur Zorvan, Quillfeather met.', 'Zentapur Zorvan Quill-\nfeather met.', 'Zentapur Zorvan; Quillfeather met.',
    'Zentapur Zorvan. Quillfeather met.', 'Zentapur Zorvan&nbsp;Quillfeather met.', 'Zentapur Zorvan <b>Quillfeather</b> met.',
    'Zentapur Zorvan Quill\ufefffeather met.'])('still refuses %j', (text) => {
      const before = buildMaskMapFromParties([...REGISTER])
      expect(findUnmasked(mask(text, before), before)).toContain('Zorvan Quillfeather')
      expect(findUnmasked(mask(text, map), map), mask(text, map)).toContain('Zorvan Quillfeather')
      expect(findUnmasked(JSON.stringify({ t: mask(text, map) }), map)).toContain('Zorvan Quillfeather')
    })

  // These signs print nothing: the text reads as the plain sentence does, and what is left of the phrase is refused.
  it.each(['\u200b', '\u00ad', '\u200d', '\u2060'])('reads a word holding %j as the plain word', (sign) => {
    const text = `Zentapur Zorvan Quill${sign}feather met.`
    const before = buildMaskMapFromParties([...REGISTER])
    expect(mask(text, before)).toBe('Zentapur [[PARTY_1]] met.')
    expect(findUnmasked(mask(text, before), before)).toEqual([])
    expect(mask(text, map)).toBe('Zentapur [[PARTY_1]] met.')
    expect(findUnmasked(mask(text, map), map)).toEqual(['Zentapur Zorvan'])
    expect(findUnmasked(JSON.stringify({ t: mask(text, map) }), map)).toEqual(['Zentapur Zorvan'])
  })

  // The hidden phrase holds one party whole and cuts another that only the last check can read.
  it.each([['Zentapur', 'Zentapur Zorvan', 'The land of Zentapur Zorvan, Quillfeather lies east.'],
    ['Mirel Tandakar', 'Mirel Tandakar Zorvan', 'Notice to Mirel Tandakar Zorvan, Quillfeather.'],
    ['Zentapur', 'Zentapur Zorvan', 'The land of Zentapur Zorvan Quill-\nfeather lies east.']])(
    'with party %j and hidden %j still refuses %j', (name, phrase, text) => {
      const real = [party('a', 'petitioner', 1, name), party('b', 'respondent', 2, 'Zorvan Quillfeather')]
      const before = buildMaskMapFromParties(real)
      const after = buildMaskMapFromParties([...real, hidden('h', 3, phrase)])
      expect(findUnmasked(mask(text, before), before)).toEqual(['Zorvan Quillfeather'])
      expect(findUnmasked(mask(text, after), after), mask(text, after)).toContain('Zorvan Quillfeather')
    })

  // Several hidden words can cut one name together: a tag name on both sides of it, or phrases at both its ends.
  it.each([['Zorvan Quillfeather', ['span'], 'Zorvan <span></span>Quillfeather signed.'],
    ['Zorvan Quillfeather Morvek', ['Zentapur Zorvan', 'Morvek Nirev'], 'Zentapur Zorvan, Quillfeather, Morvek Nirev met.'],
    ['Zorvan Quillfeather', ['feather'], 'Then Quill-\nfeather and Zorvan Quill-\nfeather met.'],
    ['Quillfeather', ['feather'], 'Then Quill-\nfeather met.']])(
    'with party %j and hidden %j still refuses %j', (name, words, text) => {
      const real = [party('a', 'petitioner', 1, name)]
      const before = buildMaskMapFromParties(real)
      const after = buildMaskMapFromParties([...real, ...words.map((word, i) => hidden(`h${i}`, 2 + i, word))])
      expect(findUnmasked(mask(text, before), before)).toEqual([name])
      expect(findUnmasked(mask(text, after), after), mask(text, after)).toContain(name)
      expect(findUnmasked(JSON.stringify({ t: mask(text, after) }), after)).toContain(name)
    })

  // What is left may be one letter, or the middle of a word, or words grown together with others.
  it.each([['Zorvan Q.', ['Zentapur Zorvan'], 'Zentapur Zorvan, Q signed.'],
    ['Zorvan Quillfeather', ['span'], 'See reZorvan<span></span>QuillfeatherAffidavit.pdf now.'],
    ['Quillfeather', ['Quill', 'ther'], 'Then Quill-\nfea-\nther met.'],
    ['Zorvan Quillfeather', ['Zorvan', 'Quillfeather'], 'See reZorvan<span></span>Quillfeather, Zorvan, Quillfeather met.'],
    ['Zorvan Quillfeather', ['Zorvan', 'Quillfeather'], 'Then Zorvan, Quillfeather, Zorvan<b></b>Quillfeatherton met.']])(
    'with party %j and hidden %j refuses %j, whatever is left', (name, words, text) => {
      const real = [party('a', 'petitioner', 1, name)]
      const before = buildMaskMapFromParties(real)
      const after = buildMaskMapFromParties([...real, ...words.map((word, i) => hidden(`h${i}`, 2 + i, word))])
      expect(findUnmasked(mask(text, before), before)).toHaveLength(1)
      expect(findUnmasked(mask(text, after), after), mask(text, after)).not.toEqual([])
      expect(findUnmasked(JSON.stringify({ t: mask(text, after) }), after)).not.toEqual([])
    })

  it('lets a name go that several hidden words hold between them, also inside a request', () => {
    const map = buildMaskMapFromParties([party('a', 'petitioner', 1, 'Zorvan Quillfeather'), hidden('h1', 2, 'Zorvan'), hidden('h2', 3, 'Quillfeather')])
    for (const text of ['Then Zorvan, Quillfeather met.', 'Then Zorvan;\n"Quillfeather" met.', '<b>Zorvan,</b> <b>Quillfeather</b>',
      'Then Zorvan [ ] Quillfeather met.', 'Zorvan, Quillfeather; Zorvan, Quillfeather met.']) {
      expect(findUnmasked(mask(text, map), map), text).toEqual([])
      expect(findUnmasked(JSON.stringify({ t: mask(text, map) }), map), text).toEqual([])
    }
  })

  it('reads a long run of marks between tokens quickly', () => {
    const map = buildMaskMapFromParties([party('a', 'petitioner', 1, 'Zorvan Quillfeather'), hidden('h1', 2, 'Zorvan')])
    const from = performance.now()
    findUnmasked(JSON.stringify(`${mask('Zorvan', map)}${'"\\\n/'.repeat(4000)} Quillfeather`), map)
    expect(performance.now() - from).toBeLessThan(2000)
  })

  it.each(['Ex\u00adtract', 'masked-text', 'Masked Text', 'date text', 'Cause-Title'])('refuses %j, a fixed word of a request', (text) => {
    expect(addHiddenWord(REGISTER, text, ids())).toEqual({ ok: false, problem: 'common_word' })
  })

  it('lets a text go once no part of the name can be read', () => {
    for (const [word, text] of [['Mirel Tandakarji House', 'He lives at Mirel Tandakarji House now.'],
      ['Mirel, Tandakar House', 'The gate of Mirel, Tandakar House stood open.']] as const) {
      const one = buildMaskMapFromParties([party('a', 'petitioner', 1, 'Mirel Tandakar'), hidden('h', 2, word)])
      expect(findUnmasked(mask(text, one), one), mask(text, one)).toEqual([])
    }
  })

  it('masks every text of a request when the register holds only hidden words', () => {
    const only = buildMaskMapFromParties([hidden('h', 1, 'Zentapur school')])
    expect(maskDeep({ t: ['Fees of Zentapur school'] }, only)).toEqual({ t: ['Fees of [[PARTY_1]]'] })
  })

  it('lets such a text go once the other half is hidden too', () => {
    const more = buildMaskMapFromParties([...held, hidden('h2', 4, 'Quillfeather')])
    expect(findUnmasked(mask('Zentapur Zorvan, Quillfeather met.', more), more)).toEqual([])
  })

  it('never shows a word that was hidden before another word was hidden', () => {
    const words = ['Zorvan', 'Quillfeather', 'Mirel', 'Tandakar', 'Zentapur', 'Gautam', 'Nagar', 'school', 'met', 'the']
    const breaks = [' ', ' ', ' ', ', ', '\n', '-', '. ']
    const wrong: string[] = []
    const passed: string[] = []
    let rounds = 0
    let seed = 20261213
    const next = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n }
    const phrase = (n: number): string => Array.from({ length: n }, () => words[next(words.length)]).join(' ')
    const typed = (masked: string): string[] => masked.replace(/\[\[PARTY_\d+\]\]/g, ' ').match(/\p{L}+/gu) ?? []
    const count = (list: string[], word: string): number => list.filter((one) => one === word).length
    for (let round = 0; round < 3000; round += 1) {
      const real = [party('a', 'petitioner', 1, phrase(2 + next(2))), party('b', 'respondent', 2, phrase(2))]
      const text = Array.from({ length: 12 }, () => `${words[next(words.length)] ?? ''}${breaks[next(breaks.length)] ?? ''}`).join('')
      const before = buildMaskMapFromParties(real)
      const after = buildMaskMapFromParties([...real, hidden('h1', 3, phrase(1 + next(3))), hidden('h2', 4, phrase(1 + next(2)))])
      const shown = typed(mask(text, before))
      const left = typed(mask(text, after))
      for (const word of words) {
        if (count(left, word) > count(shown, word)) wrong.push(JSON.stringify({ word, text, map: after.entries }))
      }
      const plainWords = (value: string): string => value.toLowerCase().replace(/[^a-z]+/g, ' ')
      // A name the check refused is refused still, unless every word of it in this text is hidden now.
      for (const name of findUnmasked(mask(text, before), before)) {
        const open = name.split(' ').some((word) => left.includes(word))
        if (open && findUnmasked(mask(text, after), after).length === 0) passed.push(JSON.stringify({ name, text, masked: mask(text, after), map: after.entries }))
      }
      if (plainWords(unmaskDeep(mask(text, after), after)) !== plainWords(text)) wrong.push(JSON.stringify({ text, map: after.entries }))
      rounds += 1
    }
    expect(passed).toEqual([])
    expect(wrong).toEqual([])
    expect(rounds).toBe(3000)
  }, 30_000)

  it('is quiet where nothing is left over that names anybody', () => {
    const plain = buildMaskMapFromParties([...REGISTER, hidden('h1', 3, 'Zentapur school')])
    for (const text of ['Zorvan Quillfeather, Mirel Tandakar and the Zentapur school.',
      'Mirel Tandakar Zorvan Quillfeather', 'Z. Quillfeather taught at Zentapur school. Mirel Tandakar wrote.',
      'The Zentapur school\'s gate', 'Shri Zorvan Quillfeather of Zentapur', 'Mirel Tandakar, Zentapur school']) {
      expect(findUnmasked(mask(text, plain), plain), text).toEqual([])
      expect(findUnmasked(JSON.stringify({ t: mask(text, plain) }), plain), text).toEqual([])
    }
    // An alias that stands for a name is not read as the name beside the next word.
    const alias = buildMaskMapFromParties([party('a', 'petitioner', 1, 'Mirel Tandakar', ['Miru']), party('b', 'respondent', 2, 'Tandakar Ventor')])
    expect(findUnmasked(mask('Miru Ventor arrived.', alias), alias)).toEqual([])
    const hindi = buildMaskMapFromParties([party('a', 'petitioner', 1, 'ज़ोरवन कुमार वर्मा'), hidden('h', 2, 'कुमार वर्मा जी')])
    expect(findUnmasked(mask('श्री ज़ोरवन कुमार वर्मा जी ने कहा', hindi), hindi)).toEqual([])
  })

  it('hides a word that ends in a possessive', () => {
    const own = buildMaskMapFromParties([...REGISTER, hidden('h1', 3, 'St. Zentapur\'s')])
    const masked = mask('A pupil at St. Zentapur\'s in town.', own)
    expect(masked).toBe('A pupil at [[PARTY_3]] in town.')
    expect(findUnmasked(masked, own)).toEqual([])
  })

  it('never hides a party again under a title, whatever else the register field holds', () => {
    const problem = { ok: false, problem: 'already_hidden' }
    expect(addHiddenWord(REGISTER, 'Shri Zorvan Quillfeather', ids())).toEqual(problem)
    expect(addHiddenWord(REGISTER, 'Zorvan Quillfeather House', ids()).ok).toBe(true)
    const one = (name: string): Party[] => [party('p', 'petitioner', 1, name)]
    expect(addHiddenWord(one('Mirel Tandakar w/o Rovan Selk'), 'Smt. Mirel Tandakar', ids())).toEqual(problem)
    expect(addHiddenWord(one('Mirel Tandakar w/o Rovan Selk'), 'Shri Rovan Selk', ids())).toEqual(problem)
    expect(addHiddenWord(one('Mirel Tandakar, aged 40 years'), 'Smt Mirel Tandakar', ids())).toEqual(problem)
    expect(addHiddenWord(one('Mirel Tandakar @ Mirelo'), 'Smt Mirelo', ids())).toEqual(problem)
  })
})

describe('a long name hidden word by word', () => {
  const words = Array.from({ length: 13 }, (_, i) => `Quor${String.fromCharCode(97 + i)}vek`)
  const people = (hidden: string[]): Party[] => [{ id: 'p1', role: 'petitioner', order: 1, name: words.join(' '), aliases: [], description: '' },
    ...hidden.map((name, i) => ({ id: `h${i}`, role: 'other_person', order: i + 2, name, aliases: [], description: '', hidden: true }) as Party)]
  it('may go when all thirteen words are hidden, and not when one can be read', () => {
    const text = `Then ${words.join(', ')} met.`
    const all = buildMaskMapFromParties(people(words))
    expect(findUnmasked(mask(text, all), all)).toEqual([])
    const some = buildMaskMapFromParties(people(words.slice(0, 12)))
    expect(findUnmasked(mask(text, some), some).length).toBeGreaterThan(0)
  })
})
