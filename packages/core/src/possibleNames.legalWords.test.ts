// Ordinary legal words written with a capital letter never raise the question about names. A word that is also a
// person's name still does when it stands alone, and is left out only inside the full title it belongs to.
import { describe, expect, it } from 'vitest'
import { findPossibleNames } from './possibleNames'

const asked = (text: string): string[] => findPossibleNames(text).names

const WORDS = `Constitution Parliament Legislature Assembly Governor Minister Appellate Central Zila Parishad Clause Proviso
 Explanation Regulation Regulations Notification Circular Gazette Certiorari Mandamus Warranto Habeas Corpus Leave
 Miscellaneous Interlocutory Anticipatory Fundamental Rights Directive Principles Preamble Natural Memo Vakalatnama
 Solicitor Attorney Amicus Curiae Status Injunction Title Marriage Maintenance Guardianship Adoption Tax Waqf Human
 Narcotic Drugs Arms Railway Railways Postal Privacy Equality Freedom Speech Religion Reservation Election Elections
 Municipality Cantonment Acquisition Rehabilitation Reasonable Arbitrary Judicata Vires Standi Convenience Irreparable
 Caveat Matrimonial Execution Contempt Recall Restoration Condonation Delay Impleadment Amendment Withdrawal
 Substitution Abatement Inspection Interrogatories Discovery Admission Issues Examination Counter Supplementary
 Jurisdiction Memorandum Probate Reference Curative Chargesheet Remand Impugned Parole Award Arbitrator`
  .split(/\s+/)
const HINDI_WORDS = `संविधान खंडपीठ पीठ आयोग अधिकरण न्यायाधिकरण प्राधिकरण मंत्रालय कलेक्टर जिलाधिकारी उपजिलाधिकारी थानाध्यक्ष निरीक्षक
 उपनिरीक्षक अधीक्षक रजिस्ट्रार पंजीयक अपीलकर्ता याचीगण वादीगण प्रतिवादीगण विपक्षीगण प्रत्यर्थीगण संसद विधानसभा राष्ट्रपति
 राज्यपाल मुख्यमंत्री महाधिवक्ता प्रशासन उपभोक्ता अभियोजक सरकारी प्राधिकारी बोर्ड विद्यालय उपनिबंधक रेलवे आयकर वक्फ
 पीड़िता अभियुक्तगण आरोपीगण वादिनी प्रतिवादिनी याचिनी आवेदिका परिवादिनी विवेचक विवेचना`
  .split(/\s+/)
const TITLES = ['Bharatiya Nyaya Sanhita', 'Bharatiya Nagarik Suraksha Sanhita', 'Bharatiya Sakshya Adhiniyam',
  'Lok Adalat', 'Lok Sabha', 'Rajya Sabha', 'Nagar Nigam']
const HINDI_TITLES = ['भारतीय न्याय संहिता', 'भारतीय नागरिक सुरक्षा संहिता', 'लोक अदालत', 'नगर निगम']
const ALSO_NAMES = ['Nigam', 'Patwari', 'Suraksha', 'Sanhita', 'Sakshya', 'Lok', 'Rajya', 'Bharatiya', 'Liberty', 'Equity',
  'Dignity', 'Nyaya', 'Munsif', 'Tahsildar', 'Adalat', 'Lokpal', 'Muslim']
const HINDI_ALSO_NAMES = ['निगम', 'पटवारी', 'कानूनगो', 'नायब', 'लोक', 'मुंसिफ', 'तहसीलदार', 'मंत्री']

describe('legal words and the question about names', () => {
  it.each(WORDS)('%s is no possible name', (word) => {
    expect(asked(`The order under the ${word} was passed.`)).toEqual([])
    expect(asked(`${word} of India. As stated in the ${word} itself.`)).toEqual([])
  })
  it.each(TITLES)('%s is no possible name', (title) => {
    expect(asked(`The matter under the ${title} was heard.`)).toEqual([])
    expect(asked(`${title} applies. See the ${title}, 2023.`)).toEqual([])
  })
  it.each(ALSO_NAMES)('%s alone is still asked about', (word) => {
    expect(asked(`The notice was given to ${word} in the evening.`)).toEqual([word])
  })
  it.each(HINDI_WORDS)('%s is no possible name', (word) => {
    expect(asked(`${word} ने आदेश दिया।`)).toEqual([])
  })
  it.each(HINDI_TITLES)('%s is no possible name', (title) => {
    expect(asked(`${title} ने आदेश दिया।`)).toEqual([])
  })
  it.each(HINDI_ALSO_NAMES)('%s alone is still asked about', (word) => {
    expect(asked(`${word} ने आदेश दिया।`)).toEqual([word])
  })
  it('a listed word or title beside a hidden name is asked about as before', () => {
    expect(asked('The notice was sent to [[PARTY_1]] Clause at home.')).toEqual(['Clause'])
    expect(asked('The notice was sent to Clause [[PARTY_1]] at home.')).toEqual(['Clause'])
    expect(asked('The land of [[PARTY_1]] Nagar Nigam was sold.')).toEqual(['Nigam'])
    expect(asked('[[PARTY_1]] संविधान ने आदेश दिया।')).toEqual(['संविधान'])
    expect(asked('[[PARTY_1]] challenged the order. The Constitution applies.')).toEqual([])
  })
  it('a listed word typed in small letters after a cue is asked about as before', () => {
    expect(asked('The notice was given to the son of title zorvan.')).toEqual(['title', 'zorvan'])
  })
  // A word that introduces a person: the question comes as if the word or title stood on no list.
  const LATIN_CUES = ['The witness named', 'The witness', 'A man called', 'The heir is', 'A notice to Shri', 'A notice to Smt.',
    'A notice to Mr.', 'The son of', 'One Ramu s/o']
  it.each(LATIN_CUES)('after "%s" a listed title or word is asked about', (cue) => {
    expect(asked(`${cue} Nagar Nigam signed the receipt.`)).toContain('Nigam')
    expect(asked(`${cue} Bharatiya Nyaya signed the receipt.`)).toContain('Nyaya')
    // The whole title is asked about, except the words that live leaves out as well.
    expect(asked(`${cue} Lok Sabha signed the receipt.`)).toEqual(expect.arrayContaining(['Lok', 'Sabha']))
    for (const title of TITLES) expect(asked(`${cue} ${title} signed the receipt.`), title).not.toEqual([])
    // After the full stop of "Smt." a single word counts as the start of a sentence, on a list or not.
    if (cue.endsWith('.')) return
    for (const word of WORDS) expect(asked(`${cue} ${word} signed the receipt.`), word).toContain(word)
  })
  it.each(['श्री', 'श्रीमती', 'गवाह', 'पुत्र', 'पत्नी'])('after %s a listed Hindi title or word is asked about', (cue) => {
    expect(asked(`${cue} नगर निगम ने रसीद ली।`)).toContain('निगम')
    for (const word of HINDI_WORDS) expect(asked(`${cue} ${word} ने रसीद ली।`), word).toContain(word)
  })
  it('a listed Hindi title before "नामक" is asked about', () => {
    expect(asked('नगर निगम नामक गवाह ने रसीद ली।')).toContain('निगम')
  })
  it('a word that introduces a person in the sentence before changes nothing', () => {
    expect(asked('He is the witness. Nagar Nigam passed the order.')).toEqual([])
    expect(asked('वह गवाह है। नगर निगम ने आदेश दिया।')).toEqual([])
  })
  it('a name beside such a word or title is still asked about', () => {
    expect(asked('Under the Constitution Zorvan appeared.')).toEqual(['Zorvan'])
    expect(asked('Under the Bharatiya Nyaya Sanhita Zorvan appeared.')).toEqual(['Zorvan'])
    expect(asked('The Lok Adalat heard Suraksha and Nigam.')).toEqual(['Suraksha', 'Nigam'])
    expect(asked('The Bharatiya Nyaya Sanhitaben appeared.')).not.toEqual([])
  })
  it('stays quick on a long text of titles', () => {
    const from = performance.now()
    expect(asked('the Lok Adalat and '.repeat(20000))).toEqual([])
    expect(performance.now() - from).toBeLessThan(2000)
  })
})
