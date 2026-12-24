// C4-2: the one road from the register into a paper, and the guard before a request.
import { describe, expect, it } from 'vitest'
import { dateOf, factOf, matterOf, orderOf, paperFact, personOf, stampOf, versionOf } from './caseFixtures'
import { putRegisterWords, withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'
import { toPromptMatter } from './sections'

const NAMES = /orsolin|vantrepp|mirel|tandakar|मिरेल/i
const people = [personOf('p1', 'Orsolin Vantrepp', ['Orso Bhai']), personOf('p2', 'Mirel Tandakar', ['मिरेल टंडाकर']), personOf('p3', 'Unused Person')]
const put = (text: string) => putRegisterWords(matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }),
  [{ entryId: 'e1', version: versionOf('v1', { content: factOf(text) }), as: 'fact', replaces: null }], people, stampOf())

describe('putRegisterWords', () => {
  it('adds a confirmed fact without a basis, its link and the names that stand in it', () => {
    const { matter, items, hiddenAdded } = put('ORSO BHAI met Mirel Tandakar at the gate.')
    expect(matter.facts).toMatchObject([{ id: items[0]?.itemId, source: 'advocate', status: 'confirmed', quote: null }])
    expect(matter.facts[0]).not.toHaveProperty('carriedFrom')
    expect(matter).toMatchObject({ caseRegister: { links: [{ itemKind: 'fact', itemId: items[0]?.itemId, entryId: 'e1', versionId: 'v1', direction: 'taken' }] } })
    expect(hiddenAdded).toEqual(['Orsolin Vantrepp', 'Mirel Tandakar'])
    expect(matter.parties.every((one) => one.hidden === true)).toBe(true)
  })
  it.each(['Orso Bhai signed.', 'मिरेल टंडाकर ने ताला लगाया।', 'mirel\ntandakar sealed it.'])('hides every spelling in what is sent: %s', (text) => {
    const { matter } = put(text)
    const map = buildMaskMapFromParties(matter.parties)
    const sent = mask(toPromptMatter(matter).facts[0]?.text ?? '', map)
    expect(sent).not.toMatch(NAMES)
    expect(findUnmasked(sent, map)).toEqual([])
  })
  // Finding 1: a hidden person's single word shorter than four letters ("Rao") was never attached or seen.
  it('hides a short surname left in the words, alone', () => {
    const short = [personOf('p1', 'Suresh Rao')]
    const { matter, hiddenAdded } = putRegisterWords(matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }),
      [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Rao paid the fee.') }), as: 'fact', replaces: null }], short, stampOf())
    expect(hiddenAdded).toEqual(['Suresh Rao'])
    const map = buildMaskMapFromParties(matter.parties)
    expect(findUnmasked(mask(matter.facts[0]?.text ?? '', map), map)).toEqual([])
    expect(mask("Rao's fee was paid.", map)).not.toMatch(/Rao/)
  })
  // Finding D1: a single Devanagari word of a hidden person's name is hidden too, not only a 2-4 word run.
  it.each([['Suresh Rao', 'राव'], ['Mirel Tandakar', 'टंडाकर']])('hides one Devanagari word of %s', (name, word) => {
    const guarded = withCaseNames(matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }),
      [`${word} ने आज कहा।`], [personOf('p1', name)], stampOf().newId)
    expect(guarded.added).toEqual([name])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(`x ${word} y`, map)).not.toContain(word)
    expect(findUnmasked(mask(`x ${word} y`, map), map)).toEqual([])
  })
  // Finding D2: ordinary legal and English words inside a hidden party name are not standalone aliases everywhere.
  it('does not promote ordinary words of a hidden party name', () => {
    const people = [personOf('p1', 'State Bank of India')]
    const guarded = withCaseNames(matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }),
      ['State Bank of India filed a reply. The State shall file a reply; the Bank is a party in India.'], people, stampOf().newId)
    expect(guarded.added).toEqual(['State Bank of India'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask('The State shall file a reply; the Bank is a party in India.', map))
      .toBe('The State shall file a reply; the Bank is a party in India.')
    expect(mask('State Bank of India filed.', map)).not.toContain('State Bank of India')
  })
  // Finding 4: link.itemKind records the slot of the paper item, never the kind of the register content.
  it('records the slot of an order placed as a date row', () => {
    const order = versionOf('o1', { content: orderOf('The shop shall stay shut.') })
    const { matter, items } = putRegisterWords(matterOf(), [{ entryId: 'o', version: order, as: 'date', replaces: null }], [], stampOf())
    expect(items[0]?.itemId).not.toBe('order')
    expect(matter.chronology.map((row) => row.id)).toEqual([items[0]?.itemId])
    expect(matter).toMatchObject({ caseRegister: { links: [{ itemKind: 'date', itemId: items[0]?.itemId }] } })
  })
  it('replaces the words of one item in place and leaves the rest', () => {
    const matter = matterOf({ facts: [paperFact('f1', 'Old words.'), paperFact('f2', 'Other.')], caseRegister: { version: 1, state: 'in', links: [] } })
    const before = structuredClone(matter)
    const next = putRegisterWords(matter, [{ entryId: 'e1', version: versionOf('v2', { content: factOf('New words.') }), as: 'fact', replaces: 'f1' }], people, stampOf())
    expect(next.matter.facts.map((one) => [one.id, one.text])).toEqual([['f1', 'New words.'], ['f2', 'Other.']])
    expect(matter).toEqual(before)
  })
  it('writes a date row and either form of an order', () => {
    const order = versionOf('o1', { content: orderOf('The shop shall stay shut.') })
    const { matter } = putRegisterWords(matterOf(), [{ entryId: 'd', version: versionOf('d1', { content: dateOf('Shop sealed') }), as: 'date', replaces: null },
      { entryId: 'o', version: order, as: 'date', replaces: null }, { entryId: 'o', version: order, as: 'impugned_order', replaces: null }], [], stampOf())
    expect(matter.chronology.map((one) => [one.date, one.event, one.status])).toEqual([['2031-01-09', 'Shop sealed', 'confirmed'], ['2031-01-05', 'The shop shall stay shut.', 'confirmed']])
    expect(matter.impugnedOrder).toEqual({ text: 'The shop shall stay shut.', date: '2031-01-05', authority: 'Invented Tribunal', reference: 'R-1' })
  })
})

const guardOne = (text: string, ppl: ReturnType<typeof personOf>[]) =>
  withCaseNames(matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }), [text], ppl, stampOf().newId)

describe('review round: Devanagari and short hidden words', () => {
  it('hides a Devanagari word beside a danda and quotes (H1)', () => {
    for (const passage of ['यह टंडाकर।', "यह 'टंडाकर' ने कहा।"]) {
      const guarded = guardOne(passage, [personOf('p2', 'Mirel Tandakar')])
      expect(guarded.added).toEqual(['Mirel Tandakar'])
      const map = buildMaskMapFromParties(guarded.matter.parties)
      expect(mask(passage, map)).not.toContain('टंडाकर')
      expect(findUnmasked(mask(passage, map), map)).toEqual([])
    }
  })
  it('hides nukta, plain and precomposed spellings (H2)', () => {
    const plain = 'ज़ोरवन'
    const withoutNukta = 'जोरवन'
    const precomposed = '\u095B\u094B\u0930\u0935\u0928'
    for (const word of [plain, withoutNukta, precomposed]) {
      const passage = `${word} ने कहा।`
      const guarded = guardOne(passage, [personOf('p1', 'Zorvan Quillfeather')])
      expect(guarded.added).toEqual(['Zorvan Quillfeather'])
      const map = buildMaskMapFromParties(guarded.matter.parties)
      expect(mask(passage, map)).not.toContain(word)
      expect(findUnmasked(mask(passage, map), map)).toEqual([])
    }
  })
  it('hides the anusvara spelling of m and n before a consonant (H3)', () => {
    const passage = 'कंभोर ने कहा।'
    const guarded = guardOne(passage, [personOf('p1', 'Kambhor Toral')])
    expect(guarded.added).toEqual(['Kambhor Toral'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(passage, map)).not.toContain('कंभोर')
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
  })
  it('sees a short word beside punctuation (H4)', () => {
    for (const passage of ['Rao, the tenant signed the deed.', '(Rao) paid.']) {
      const guarded = guardOne(passage, [personOf('p1', 'Suresh Rao')])
      expect(guarded.added).toEqual(['Suresh Rao'])
      const map = buildMaskMapFromParties(guarded.matter.parties)
      expect(mask(passage, map)).not.toMatch(/Rao/)
      expect(findUnmasked(mask(passage, map), map)).toEqual([])
    }
  })
  it('calls hiddenAliasesFor when the person is already a hidden party of the paper (H5)', () => {
    const parties = [{ id: 'ph', role: 'other_person' as const, order: 1, name: 'Suresh Rao', aliases: [], description: 'hidden', hidden: true as const }]
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })
    const guarded = withCaseNames(matter, ['Rao signed the deed.'], [personOf('p1', 'Suresh Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Suresh Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask('Rao signed the deed.', map)).not.toMatch(/Rao/)
  })
  it('adds a further alias in putRegisterWords for a hidden party already on the paper (H5)', () => {
    const parties = [{ id: 'ph', role: 'other_person' as const, order: 1, name: 'Suresh Rao', aliases: [], description: 'hidden', hidden: true as const }]
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })
    const result = putRegisterWords(matter, [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Rao signed the deed.') }), as: 'fact', replaces: null }],
      [personOf('p1', 'Suresh Rao')], stampOf())
    expect(result.hiddenAdded).toEqual(['Suresh Rao'])
    const map = buildMaskMapFromParties(result.matter.parties)
    expect(findUnmasked(mask(result.matter.facts[0]?.text ?? '', map), map)).toEqual([])
  })
  it('hides a long name whose Devanagari spellings pass the 128 cap (M4)', () => {
    const passage = 'चंद्रतंडाकर ने कहा।'
    const guarded = guardOne(passage, [personOf('p1', 'Chandratandakar')])
    expect(guarded.added).toEqual(['Chandratandakar'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(passage, map)).not.toContain('चंद्रतंडाकर')
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
  })
  it('keeps a visible party alias and surname out of hidden words (M5)', () => {
    const parties = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Asha Verma', aliases: [], description: '' }]
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })
    const one = withCaseNames(matter, ['Asha Verma signed the deed.'], [personOf('p1', 'Mirel Tandakar', ['Asha Verma'])], stampOf().newId)
    const hiddenOne = one.matter.parties.filter((party) => party.hidden === true).flatMap((party) => party.aliases.map((alias) => alias.toLowerCase()))
    expect(hiddenOne).not.toContain('asha verma')
    const two = withCaseNames(matter, ['आशा वर्मा ने कहा।'], [personOf('p2', 'Suresh Verma')], stampOf().newId)
    const hiddenTwo = two.matter.parties.filter((party) => party.hidden === true).flatMap((party) => party.aliases)
    expect(hiddenTwo).not.toContain('वर्मा')
    const map = buildMaskMapFromParties(two.matter.parties)
    expect(mask('आशा वर्मा ने कहा।', map)).toContain('आशा वर्मा')
  })
  it.each(['Enterprises', 'Traders', 'Industries', 'Associates', 'Company', 'Limited', 'Private', 'Pvt', 'Ltd', 'LLP',
    'State', 'Bank', 'India', 'एंटरप्राइजेज', 'ट्रेडर्स', 'इंडस्ट्रीज', 'एसोसिएट्स', 'कंपनी', 'लिमिटेड', 'प्राइवेट'])(
    'never makes the business word %s a single-word alias (M6)', (word) => {
      const guarded = guardOne(`${word} filed the reply.`, [personOf('p1', `Zorvan ${word}`)])
      expect(guarded.added).toEqual([])
    })
})

describe('hidden names beside visible parties and Devanagari spellings', () => {
  it('hides a surname when a visible party has the same name as the hidden person', () => {
    const parties = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Suresh Rao', aliases: [], description: '' }]
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })
    const guarded = withCaseNames(matter, ['Rao signed the deed.'], [personOf('p3', 'Suresh Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Suresh Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask('Rao signed the deed.', map)).not.toMatch(/Rao/)
    expect(findUnmasked(mask('Rao signed the deed.', map), map)).toEqual([])
    const result = putRegisterWords(matter,
      [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Rao signed the deed.') }), as: 'fact', replaces: null }],
      [personOf('p3', 'Suresh Rao')], stampOf('r'))
    expect(result.hiddenAdded).toEqual(['Suresh Rao'])
    const stored = buildMaskMapFromParties(result.matter.parties)
    expect(mask('Rao signed the deed.', stored)).not.toMatch(/Rao/)
  })
  it('hides a shared surname alone and keeps a visible party’s own full name', () => {
    const parties = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Anil Rao', aliases: [], description: '' }]
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })
    const alone = withCaseNames(matter, ['Rao signed the deed.'], [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(alone.added).toEqual(['Mira Rao'])
    const aloneMap = buildMaskMapFromParties(alone.matter.parties)
    expect(mask('Rao signed the deed.', aloneMap)).not.toMatch(/Rao/)
    expect(findUnmasked(mask('Rao signed the deed.', aloneMap), aloneMap)).toEqual([])
    const full = withCaseNames(matter, ['Anil Rao signed the deed.'], [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(full.added).toEqual([])
    expect(full.matter.parties.filter((party) => party.hidden === true)).toEqual([])
  })
  it.each([
    ['ज़ोरवन', 'जोरवन ने कहा।', 'जोरवन'],
    ['जोरवन', 'ज़ोरवन ने कहा।', 'ज़ोरवन'],
    ['ज़ोरवन', '\u095B\u094B\u0930\u0935\u0928 ने कहा।', '\u095B\u094B\u0930\u0935\u0928'],
    ['कंभोर', 'कम्भोर ने कहा।', 'कम्भोर'],
    ['कम्भोर', 'कंभोर ने कहा।', 'कंभोर'],
  ])('hides the Devanagari spelling %s in %s', (name, passage, word) => {
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties: [
      { id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }] })
    const guarded = withCaseNames(matter, [passage], [personOf('p1', name)], stampOf().newId)
    expect(guarded.added).toEqual([name])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(passage, map)).not.toContain(word)
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
  })
  it('preloads the Devanagari spellings of a hidden person when the paper words are Latin', () => {
    const result = putRegisterWords(matterOf({ caseRegister: { version: 1, state: 'in', links: [] } }),
      [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Mirel Tandakar signed the deed.') }), as: 'fact', replaces: null }],
      [personOf('p1', 'Mirel Tandakar')], stampOf())
    expect(result.hiddenAdded).toEqual(['Mirel Tandakar'])
    const hidden = result.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).toContain('मिरेल')
    expect(hidden?.aliases).toContain('टंडाकर')
    const map = buildMaskMapFromParties(result.matter.parties)
    const passage = 'मिरेल टंडाकर ने कहा।'
    expect(mask(passage, map)).not.toContain('मिरेल')
    expect(mask(passage, map)).not.toContain('टंडाकर')
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
  })
})

// Review rv-crn2: the visible party's own name in either script stays readable where it stands, an ordinary Hindi
// word is never preloaded as a single alias, and 500 hidden people stay close to the old time and map size.
describe('review rv-crn2', () => {
  const visible = (name: string) => [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }]
  const registerMatter = (parties = visible('Anil Rao')) =>
    matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })
  const stored = (name: string, sentence: string) => putRegisterWords(registerMatter([]),
    [{ entryId: 'e1', version: versionOf('v1', { content: factOf(sentence) }), as: 'fact', replaces: null }],
    [personOf('p1', name)], stampOf())

  it('keeps a visible party’s own Hindi name when a hidden person shares only the surname (H1)', () => {
    const texts = ['Mira Rao paid the fee.', 'अनिल राव ने हस्ताक्षर किए।']
    const guarded = withCaseNames(registerMatter(), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(texts[0] ?? '', map)).not.toContain('Mira Rao')
    expect(mask(texts[1] ?? '', map)).toBe(texts[1])
    expect(findUnmasked(mask(texts[1] ?? '', map), map)).toEqual([])
  })

  it('keeps the visible full name in another text when the shared surname is uncovered elsewhere (H1)', () => {
    const texts = ['Mira Rao signed the deed.', 'अनिल राव signed the deed.']
    const guarded = withCaseNames(registerMatter(), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(texts[1] ?? '', map)).toBe(texts[1])
    expect(findUnmasked(mask(texts[1] ?? '', map), map)).toEqual([])
  })

  it('hides a shared surname where it stands alone and keeps the visible name where it stands (H1)', () => {
    const texts = ['राव ने कहा।', 'अनिल राव ने कहा।']
    const guarded = withCaseNames(registerMatter(), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(texts[0] ?? '', map)).not.toContain('राव')
    expect(unmask(mask(texts[0] ?? '', map), map)).toBe(texts[0])
    expect(findUnmasked(mask(texts[0] ?? '', map), map)).toEqual([])
    // The visible party's own full name keeps its own token, never the hidden person's token.
    expect(mask(texts[1] ?? '', map)).toBe('[[PARTY_1]] ने कहा।')
    expect(findUnmasked(mask(texts[1] ?? '', map), map)).toEqual([])
  })

  it.each([
    ['Ram Prasad', 'Ram Prasad signed the deed.', 'राम नवमी का उत्सव है।'],
    ['Raj Kumar', 'Raj Kumar signed the deed.', 'राज का मामला है।'],
    ['Zamin Khan', 'Zamin Khan signed the deed.', 'ज़मीन और जमीन का मामला है।'],
    ['Sambandh Kumar', 'Sambandh Kumar signed the deed.', 'संबंध और सम्बन्ध का मामला है।'],
  ])('leaves the ordinary Hindi words readable after a stored paper names %s (H2)', (name, sentence, later) => {
    const result = stored(name, sentence)
    expect(result.hiddenAdded).toEqual([name])
    const map = buildMaskMapFromParties(result.matter.parties)
    expect(mask(later, map)).toBe(later)
    expect(findUnmasked(mask(later, map), map)).toEqual([])
  })

  it('stores the Devanagari full name of a hidden person put from Latin words (H2)', () => {
    const result = stored('Mirel Tandakar', 'Mirel Tandakar signed the deed.')
    expect(result.hiddenAdded).toEqual(['Mirel Tandakar'])
    const map = buildMaskMapFromParties(result.matter.parties)
    const passage = 'मिरेल टंडाकर ने कहा।'
    expect(mask(passage, map)).not.toContain('मिरेल')
    expect(mask(passage, map)).not.toContain('टंडाकर')
    expect(unmask(mask(passage, map), map)).toBe(passage)
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
  })

  it('keeps 500 people with one surname fast and the map small (H3)', () => {
    const many = Array.from({ length: 500 }, (_, index) => personOf(`h${index}`, `Person${String(index).padStart(3, '0')} Rao`))
    const text = 'Person000 Rao signed the deed. Person499 Rao paid. Anil Rao filed.'
    let started = performance.now()
    const guarded = withCaseNames(registerMatter(), [text], many, stampOf().newId)
    const guardMs = performance.now() - started
    started = performance.now()
    const result = putRegisterWords(registerMatter(), [{ entryId: 'e1', version: versionOf('v1', { content: factOf(text) }), as: 'fact', replaces: null }],
      many, stampOf())
    const putMs = performance.now() - started
    const mapEntries = buildMaskMapFromParties(guarded.matter.parties).entries.length
    process.stdout.write(`\n500 people: withCaseNames ${guardMs.toFixed(1)} ms, putRegisterWords ${putMs.toFixed(1)} ms, map entries ${mapEntries}\n`)
    expect(guarded.added).toEqual(['Person000 Rao', 'Person499 Rao'])
    expect(result.hiddenAdded).toEqual(['Person000 Rao', 'Person499 Rao'])
    expect(mapEntries).toBeLessThan(200)
    expect(guardMs).toBeLessThan(1500)
    expect(putMs).toBeLessThan(1500)
  })

  it('hides a hidden person’s Devanagari spelling that reads alike a visible party name (H4)', () => {
    const texts = ['Mira Rao signed the deed.', 'मिरा राव ने हस्ताक्षर किए।', 'मीरा राव ने हस्ताक्षर किए।']
    const guarded = withCaseNames(registerMatter(visible('Mira Rao')), texts, [personOf('p1', 'Meera Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Meera Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(texts[2] ?? '', map)).not.toContain('मीरा')
    expect(mask(texts[2] ?? '', map)).not.toContain('राव')
    expect(findUnmasked(mask(texts[2] ?? '', map), map)).toEqual([])
    expect(unmask(mask(texts[2] ?? '', map), map)).toBe(texts[2])
    expect(mask(texts[0] ?? '', map)).toBe('[[PARTY_1]] signed the deed.')
  })

  it('hides the hidden person’s own Hindi first name beside a visible party that reads alike (M2)', () => {
    const texts = ['Mira Rao signed the deed.', 'मिरा राव ने हस्ताक्षर किए।', 'मीरा राव ने हस्ताक्षर किए।']
    const guarded = withCaseNames(registerMatter(visible('Mira Rao')), texts, [personOf('p1', 'Meera Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Meera Rao'])
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).toContain('मीरा')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const masked = mask('मीरा ने कहा।', map)
    expect(masked).not.toContain('मीरा')
    expect(findUnmasked(masked, map)).toEqual([])
    expect(unmask(masked, map)).toBe('मीरा ने कहा।')
    expect(mask('मिरा राव ने हस्ताक्षर किए।', map)).toBe('[[PARTY_1]] ने हस्ताक्षर किए।')
  })
})

// Review rv-crn3: a hidden person's surname shared with a visible party stays hidden wherever the visible party's
// full name does not stand around it, and a full name covers its words only as the masker reads the gap between them.
describe('review rv-crn3', () => {
  const visible = (name: string) => [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }]
  const registerMatter = (parties = visible('Anil Rao')) =>
    matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })

  it('keeps a hidden person’s shared surname hidden outside the visible party’s own name (H1)', () => {
    const storedPaper = putRegisterWords(registerMatter(),
      [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Mira Rao signed the deed.') }), as: 'fact', replaces: null }],
      [personOf('p1', 'Mira Rao')], stampOf())
    const guarded = withCaseNames(registerMatter(), ['Mira Rao signed the deed.'], [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    for (const map of [buildMaskMapFromParties(storedPaper.matter.parties), buildMaskMapFromParties(guarded.matter.parties)]) {
      expect(mask('Rao appeared today.', map)).not.toContain('Rao')
      expect(mask('राव ने कहा।', map)).not.toContain('राव')
      const hindi = mask('मीरा राव ने कहा।', map)
      expect(hindi).not.toContain('मीरा')
      expect(hindi).not.toContain('राव')
      expect(findUnmasked(mask('Rao appeared today.', map), map)).toEqual([])
      expect(findUnmasked(hindi, map)).toEqual([])
      expect(unmask(hindi, map)).toBe('मीरा राव ने कहा।')
    }
  })

  it('lists the shared surname among the hidden aliases of a stored hidden person (H1)', () => {
    const storedPaper = putRegisterWords(registerMatter(),
      [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Mira Rao signed the deed.') }), as: 'fact', replaces: null }],
      [personOf('p1', 'Mira Rao')], stampOf())
    const hidden = storedPaper.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).toContain('Rao')
    expect(hidden?.aliases).toContain('राव')
  })

  it('hides the shared surname where the hidden full name is split by a sentence stop (H3)', () => {
    const texts = ['Mira. Rao signed the deed.', 'अनिल राव ने हस्ताक्षर किए।']
    const guarded = withCaseNames(registerMatter(), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const masked = mask(texts[0] ?? '', map)
    expect(masked).not.toContain('Rao')
    expect(findUnmasked(masked, map)).toEqual([])
    expect(unmask(masked, map)).toBe(texts[0])
    // The visible party's own full name keeps its own token, never the hidden person's token.
    expect(mask(texts[1] ?? '', map)).toBe('[[PARTY_1]] ने हस्ताक्षर किए।')
  })

  it('hides the shared surname of a stored hidden person in the full Hindi name (H3)', () => {
    const storedPaper = putRegisterWords(registerMatter(),
      [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Mira Rao signed the deed.') }), as: 'fact', replaces: null }],
      [personOf('p1', 'Mira Rao')], stampOf())
    const map = buildMaskMapFromParties(storedPaper.matter.parties)
    const masked = mask('मीरा राव ने कहा।', map)
    expect(masked).not.toContain('राव')
    expect(findUnmasked(masked, map)).toEqual([])
    expect(unmask(masked, map)).toBe('मीरा राव ने कहा।')
  })
})

describe('withCaseNames', () => {
  it('adds a missing case name found in an outgoing text', () => {
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] } })
    const guarded = withCaseNames(matter, ['Mirel Tandakar was served.'], people, stampOf().newId)
    expect(guarded.added).toEqual(['Mirel Tandakar'])
    expect(guarded.matter.parties).toMatchObject([{ name: 'Mirel Tandakar', hidden: true }])
  })
  it('adds a hidden person whose short surname stands in the text', () => {
    const matter = matterOf({ caseRegister: { version: 1, state: 'in', links: [] } })
    const guarded = withCaseNames(matter, ['Rao appeared today.'], [personOf('p1', 'Suresh Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Suresh Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(findUnmasked(mask('Rao appeared today.', map), map)).toEqual([])
  })
  it('gives a paper without a register back untouched', () => {
    const matter = matterOf()
    expect(withCaseNames(matter, ['Mirel Tandakar was served.'], people, stampOf().newId)).toEqual({ matter, added: [] })
    expect(withCaseNames(matter, ['x'], people, stampOf().newId).matter).toBe(matter)
  })
})

// Review rv-crn4: a shared surname stays hidden outside the visible party's own full name even when that full name
// stands in the stored texts, and the visible party's own name is never given the hidden person's token.
describe('review rv-crn4', () => {
  const visible = (name: string) => [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }]
  const registerMatter = (parties = visible('Anil Rao')) =>
    matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })

  it('hides a hidden person’s shared surname outside the visible party’s own full name (M1)', () => {
    const texts = ['Anil Rao signed the deed.', 'Mira Rao paid the fee.']
    const guarded = withCaseNames(registerMatter(), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask('Rao appeared today.', map)).not.toContain('Rao')
    expect(mask('राव ने कहा।', map)).not.toContain('राव')
    expect(findUnmasked(mask('Rao appeared today.', map), map)).toEqual([])
    expect(unmask(mask('Rao appeared today.', map), map)).toBe('Rao appeared today.')
    // The visible party's own full name keeps its own token.
    expect(mask('Anil Rao signed the deed.', map)).toBe('[[PARTY_1]] signed the deed.')
  })

  it('keeps the visible party’s Hindi name whole when its Latin name stands with an apostrophe (M2 A)', () => {
    const guarded = withCaseNames(registerMatter(visible("Anil O'Rao")), ["Anil O'Rao signed the deed."],
      [personOf('p1', 'Mira Rao')], stampOf().newId)
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask('अनिल राव ने कहा।', map)).toBe('अनिल राव ने कहा।')
  })

  it('keeps the visible party’s Hindi name whole when its stored name stands with a full stop (M2 B)', () => {
    const texts = ['Anil.Rao signed the deed.', 'Mira Rao paid.']
    const guarded = withCaseNames(registerMatter(visible('Anil Rao')), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const masked = mask('अनिल राव ने कहा।', map)
    // rv-crn5 M1: the full stop is a gap the masker reads as the name, so the visible party carries its own Devanagari
    // name and the shared surname is hidden everywhere else. The Hindi name is the visible party's own token.
    expect(masked).toBe('[[PARTY_1]] ने कहा।')
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    const hiddenToken = buildMaskMapFromParties([hidden!]).entries[0]?.token
    expect(masked).not.toContain('[[PARTY_9]]')
    expect(hiddenToken).toBeDefined()
  })
})

// Review rv-crn5: the visible party's own name stays readable only where mask() reads it as its own occurrence, and
// the hidden person's shared surname and its Devanagari readings are never dropped from the hidden aliases.
describe('review rv-crn5', () => {
  const visible = (name: string) => [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }]
  const registerMatter = (parties = visible('Anil Rao')) =>
    matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })

  it('keeps the hidden surname and its Hindi reading when the visible name stands with an apostrophe (M1)', () => {
    const texts = ["Anil O'Rao signed the deed.", 'Mira Rao paid the fee.']
    const guarded = withCaseNames(registerMatter(visible("Anil O'Rao")), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).toContain('Rao')
    expect(hidden?.aliases).toContain('राव')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask('Rao appeared today.', map)).not.toContain('Rao')
    expect(mask('राव ने कहा।', map)).not.toContain('राव')
    const hindi = mask('मीरा राव ने कहा।', map)
    expect(hindi).not.toContain('मीरा')
    expect(hindi).not.toContain('राव')
    for (const passage of ['Rao appeared today.', 'राव ने कहा।', 'मीरा राव ने कहा।']) {
      const masked = mask(passage, map)
      expect(findUnmasked(masked, map)).toEqual([])
      expect(unmask(masked, map)).toBe(passage)
    }
    // The visible party's own name, in either script, keeps its own token.
    expect(mask(texts[0] ?? '', map)).toBe('[[PARTY_1]] signed the deed.')
    expect(mask('अनिल राव ने कहा।', map)).toBe('[[PARTY_1]] ने कहा।')
  })

  it('keeps the hidden surname and its Hindi reading when the visible name stands with a letter stop (M1)', () => {
    const texts = ['Anil.Rao signed the deed.', 'Mira Rao paid the fee.']
    const guarded = withCaseNames(registerMatter(visible('Anil Rao')), texts, [personOf('p1', 'Mira Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Mira Rao'])
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).toContain('Rao')
    expect(hidden?.aliases).toContain('राव')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask('Rao appeared today.', map)).not.toContain('Rao')
    expect(mask('राव ने कहा।', map)).not.toContain('राव')
    const hindi = mask('मीरा राव ने कहा।', map)
    expect(hindi).not.toContain('मीरा')
    expect(hindi).not.toContain('राव')
    for (const passage of ['Rao appeared today.', 'राव ने कहा।', 'मीरा राव ने कहा।']) {
      const masked = mask(passage, map)
      expect(findUnmasked(masked, map)).toEqual([])
      expect(unmask(masked, map)).toBe(passage)
    }
    expect(mask(texts[0] ?? '', map)).toBe('[[PARTY_1]] signed the deed.')
    expect(mask('अनिल राव ने कहा।', map)).toBe('[[PARTY_1]] ने कहा।')
  })
})

// Review rv-crn7 M2 and cr-names-8b: a hidden person wins over the visible party's shield when a spelling reads
// alike, in either script; the visible party's own full name standing whole keeps its own token.
describe('hidden person beside a close visible spelling', () => {
  const visible = (name: string) => [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }]
  const registerMatter = (parties = visible('Mira Rao')) =>
    matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })

  it('hides both Hindi spellings of the hidden Mira/Meera pair and keeps the visible full name', () => {
    const texts = ['Mira Rao signed the deed.', 'मिरा राव ने हस्ताक्षर किए।', 'मीरा राव ने हस्ताक्षर किए।']
    const guarded = withCaseNames(registerMatter(visible('Mira Rao')), texts, [personOf('p1', 'Meera Rao')], stampOf().newId)
    expect(guarded.added).toEqual(['Meera Rao'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    for (const passage of ['मीरा ने कहा।', 'मिरा ने कहा।']) {
      const masked = mask(passage, map)
      expect(masked, passage).not.toMatch(/मीरा|मिरा/u)
      expect(findUnmasked(masked, map)).toEqual([])
      expect(unmask(masked, map)).toBe(passage)
    }
    expect(mask('Mira Rao signed the deed.', map)).toBe('[[PARTY_1]] signed the deed.')
    expect(mask('मिरा राव ने हस्ताक्षर किए।', map)).toBe('[[PARTY_1]] ने हस्ताक्षर किए।')
  })

  it.each([
    ['Mira', 'Meera', 'मिरा', 'मीरा'],
    ['Sunil', 'Suneel', 'सुनिल', 'सुनील'],
    ['Dipak', 'Deepak', 'दिपक', 'दीपक'],
    ['Puja', 'Pooja', 'पुजा', 'पूजा'],
  ])('hides %s and %s on either side, in Latin and Hindi texts', (shortName, longName, devShort, devLong) => {
    for (const [vis, hid] of [[shortName, longName], [longName, shortName]] as const) {
      const texts = [`${vis} Rao signed the deed.`, `${hid} Rao signed the deed.`,
        `${devShort} राव ने हस्ताक्षर किए।`, `${devLong} राव ने हस्ताक्षर किए।`]
      const guarded = withCaseNames(registerMatter(visible(`${vis} Rao`)), texts,
        [personOf('p1', `${hid} Rao`)], stampOf().newId)
      expect(guarded.added).toEqual([`${hid} Rao`])
      const map = buildMaskMapFromParties(guarded.matter.parties)
      for (const passage of [`${hid} signed the deed.`, `${devShort} ने कहा।`, `${devLong} ने कहा।`]) {
        const masked = mask(passage, map)
        expect(masked, `${vis}/${hid} ${passage}`).not.toContain(hid)
        expect(masked, `${vis}/${hid} ${passage}`).not.toContain(devShort)
        expect(masked, `${vis}/${hid} ${passage}`).not.toContain(devLong)
        expect(findUnmasked(masked, map)).toEqual([])
        expect(unmask(masked, map)).toBe(passage)
      }
      // The visible party's own full name keeps its own token in Latin; in Devanagari its own spelling keeps the
      // token only where that spelling is not also the hidden person's own reading (hiding wins when it is).
      expect(mask(`${vis} Rao signed the deed.`, map)).toBe('[[PARTY_1]] signed the deed.')
      const longFull = mask(`${devLong} राव ने हस्ताक्षर किए।`, map)
      expect(findUnmasked(longFull, map)).toEqual([])
      if (vis === shortName) {
        // The short Hindi full name is the visible party's own spelling (for example "मिरा राव").
        expect(mask(`${devShort} राव ने हस्ताक्षर किए।`, map)).toBe('[[PARTY_1]] ने हस्ताक्षर किए।')
        expect(longFull).not.toContain(devLong)
        expect(longFull).not.toContain('[[PARTY_1]]')
      } else {
        // Every spelling of the visible long name is a reading of the hidden short name, so hiding wins.
        expect(longFull).not.toContain(devLong)
        expect(longFull).not.toContain('[[PARTY_1]]')
        expect(mask(`${devShort} राव ने हस्ताक्षर किए।`, map)).not.toContain(devShort)
      }
    }
  })

  it('hides a joined postposition word as the name with its ending, and refuses nothing', () => {
    const guarded = withCaseNames(registerMatter(visible('Anil Rao')), ['मिरेल टंडाकर का नाम दर्ज है।'],
      [personOf('p1', 'Mirel Tandakar')], stampOf().newId)
    expect(guarded.added).toEqual(['Mirel Tandakar'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const passage = 'टंडाकरने कहा।'
    const masked = mask(passage, map)
    expect(masked).not.toContain('टंडाकर')
    expect(masked).toMatch(/ने/u)
    expect(findUnmasked(masked, map)).toEqual([])
  })
})

// Review rv-crn8: a Devanagari word that only reads alike through closeDevanagariKey is a hidden alias only when it
// stands beside another part of that hidden person's name or is a party's own written spelling; an ordinary Hindi word
// that merely reads alike stays as typed.
describe('review rv-crn8', () => {
  const visible = (name: string) => [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }]
  const registerMatter = (parties = visible('Mira Rao')) =>
    matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties })

  it('leaves the ordinary word कुल beside a hidden कूल देव as typed (M1 A)', () => {
    const texts = ['कूल देव ने कहा।', 'कुल के सदस्य।']
    const guarded = withCaseNames(registerMatter(visible('Mira Rao')), texts, [personOf('p1', 'कूल देव')], stampOf().newId)
    expect(guarded.added).toEqual(['कूल देव'])
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).not.toContain('कुल')
    expect(hidden?.aliases).toContain('कूल')
    expect(hidden?.aliases).toContain('देव')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const passage = 'कुल के सदस्य आए।'
    expect(mask(passage, map)).toBe(passage)
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
    expect(unmask(mask(passage, map), map)).toBe(passage)
  })

  it('leaves the ordinary word पक्का beside a hidden पका शाह as typed (M1 B)', () => {
    const texts = ['पका शाह ने कहा।', 'पक्का सौदा हुआ।']
    const guarded = withCaseNames(registerMatter([]), texts, [personOf('p1', 'पका शाह')], stampOf().newId)
    expect(guarded.added).toEqual(['पका शाह'])
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).not.toContain('पक्का')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const passage = 'पक्का सौदा हुआ।'
    expect(mask(passage, map)).toBe(passage)
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
  })

  it('leaves the ordinary word दिन beside a hidden दीन यादव as typed (M1 C)', () => {
    const texts = ['दीन यादव ने कहा।', 'दिन को आए।']
    const guarded = withCaseNames(registerMatter([]), texts, [personOf('p1', 'दीन यादव')], stampOf().newId)
    expect(guarded.added).toEqual(['दीन यादव'])
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).not.toContain('दिन')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const passage = 'दिन को आए।'
    expect(mask(passage, map)).toBe(passage)
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
    expect(unmask(mask(passage, map), map)).toBe(passage)
  })

  it('hides a close spelling that stands in a phrase with the rest of the hidden name', () => {
    const texts = ['कूल देव ने कहा।', 'कुल देव ने कहा।']
    const guarded = withCaseNames(registerMatter([]), texts, [personOf('p1', 'कूल देव')], stampOf().newId)
    expect(guarded.added).toEqual(['कूल देव'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const passage = 'कुल देव ने कहा।'
    expect(mask(passage, map)).not.toContain('कुल')
    expect(findUnmasked(mask(passage, map), map)).toEqual([])
    expect(unmask(mask(passage, map), map)).toBe(passage)
  })

  it('mentions and hides a hidden person when only a visible party’s close Devanagari spelling stands (M2)', () => {
    const texts = ['मिरा राव ने हस्ताक्षर किए।']
    const guarded = withCaseNames(registerMatter(visible('मिरा राव')), texts, [personOf('p1', 'मीरा राव')], stampOf().newId)
    expect(guarded.added).toEqual(['मीरा राव'])
    const hidden = guarded.matter.parties.find((party) => party.hidden === true)
    expect(hidden?.aliases).toContain('मीरा')
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(texts[0] ?? '', map)).toBe('[[PARTY_1]] ने हस्ताक्षर किए।')
    const masked = mask('मीरा ने कहा।', map)
    expect(masked).not.toContain('मीरा')
    expect(findUnmasked(masked, map)).toEqual([])
  })
})
