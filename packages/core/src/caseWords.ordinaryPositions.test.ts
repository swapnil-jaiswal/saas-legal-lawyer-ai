// HIGH 1 (crnames11): a word of a person's name that is also an ordinary Hindi word hides wherever a sentence puts it,
// unless the place clearly shows the ordinary meaning. Thirty usual sentence positions, five words (कमल, सरकार, पाल,
// दिया, राम), inside names registered in Latin and in Devanagari, in Hindi and in Latin sentences.
import { describe, expect, it } from 'vitest'
import { matterOf, personOf, stampOf } from './caseFixtures'
import { withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

const registerMatter = () => matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties: [] })

const WORDS: readonly { word: string; latin: string; latinPerson: string; devPerson: string }[] = [
  { word: 'कमल', latin: 'Kamal', latinPerson: 'Kamal Sarkar', devPerson: 'कमल सरकार' },
  { word: 'सरकार', latin: 'Sarkar', latinPerson: 'Kamal Sarkar', devPerson: 'कमल सरकार' },
  { word: 'पाल', latin: 'Pal', latinPerson: 'Rajesh Pal', devPerson: 'राजेश पाल' },
  { word: 'दिया', latin: 'Diya', latinPerson: 'Diya Kapoor', devPerson: 'दिया कपूर' },
  { word: 'राम', latin: 'Ram', latinPerson: 'Ram Prasad', devPerson: 'राम प्रसाद' },
]

const DEV_TEMPLATES = [
  'अदालत ने {W} को तलब किया।',
  '{W} का घर जला।',
  '{W} नामक व्यक्ति उपस्थित था।',
  '{W} के साथ दो लोग थे।',
  '{W} के विरुद्ध आरोप है।',
  '{W}, जो कल आया था, बैठा है।',
  '{W} और उसके पुत्र आए।',
  '{W} से पूछताछ हुई।',
  '{W} पर आरोप लगाया गया।',
  '{W} की ओर से जवाब पेश किया गया।',
  'अदालत ने सुना {W} को।',
  '{W} आए।',
  '{W} बोला।',
  'श्री {W} उपस्थित।',
  'मैं {W} हूँ।',
  '{W} भी उपस्थित रहा।',
  '{W} द्वारा हस्ताक्षर किए गए।',
  '{W} के खिलाफ गवाही दी गई।',
  'यह बात {W} ने कही।',
  '{W} को बुलाया गया।',
  '{W} की गवाही दर्ज की गई।',
  '{W} तथा उसका भाई।',
  '{W} को देखा गया।',
  '{W} में कोई दोष नहीं।',
  '{W} का बयान दर्ज हुआ।',
  '{W} की पत्नी आई।',
  '{W} के पुत्र ने कहा।',
  '{W} से मिला।',
  '{W} जैसा व्यक्ति।',
  '{W} ही प्रतिवादी है।',
  'गवाह के रूप में {W} आया।',
  '{W} नहीं आया।',
  'यदि {W} आए।',
  'क्या {W} उपस्थित है?',
  '{W} कहाँ है?',
  'सबने {W} को सुना।',
  'केवल {W} उपस्थित था।',
  '{W} का हस्ताक्षर है।',
]

const LATIN_TEMPLATES = [
  'The court summoned {W} today.',
  '{W} owns the house.',
  'A man named {W} was present.',
  'Two people came with {W}.',
  'The case against {W} was heard.',
  '{W}, who came yesterday, sat down.',
  '{W} and his son came.',
  'Questions were asked of {W}.',
  'An allegation was made against {W}.',
  'The reply was filed on behalf of {W}.',
  'The court heard {W} today.',
  '{W} came.',
  '{W} spoke.',
  'Mr {W} was present.',
  'I am {W}.',
  '{W} also remained present.',
  'The papers were signed by {W}.',
  'The evidence against {W} was filed.',
  '{W} said this.',
  '{W} was called.',
  'The statement of {W} was recorded.',
  'The witness {W} was examined.',
  'The accused {W} smiled.',
  'Only {W} was present.',
  '{W} did not come.',
  'If {W} comes today.',
  'Is {W} present?',
  'Where is {W}?',
  'Everyone heard {W}.',
  'Who is {W}?',
  'Someone saw {W}.',
  'Please tell {W}.',
]

const check = (personName: string, text: string, word: string): void => {
  const guarded = withCaseNames(registerMatter(), [text], [personOf('p1', personName)], stampOf().newId)
  expect(guarded.added, `${personName} in ${text}`).toEqual([personName])
  const map = buildMaskMapFromParties(guarded.matter.parties)
  const masked = mask(text, map)
  expect(masked, `${personName} in ${text}`).not.toContain(word)
  expect(findUnmasked(masked, map)).toEqual([])
  expect(unmask(masked, map)).toBe(text)
}

const readable = (personName: string, text: string): void => {
  const guarded = withCaseNames(registerMatter(), [text], [personOf('p1', personName)], stampOf().newId)
  expect(guarded.added, `${personName} in ${text}`).toEqual([])
  const map = buildMaskMapFromParties(guarded.matter.parties)
  expect(mask(text, map), `${personName} in ${text}`).toBe(text)
}

describe('HIGH 1 crnames11: the ordinary-word name hides in every usual sentence position', () => {
  it('keeps the clear ordinary phrases named in the brief readable', () => {
    readable('Kamal Sarkar', 'राज्य सरकार ने आदेश दिया।')
    readable('Kamal Sarkar', 'भारत सरकार ने अधिसूचना जारी की।')
    readable('Kamal Sarkar', 'केंद्र सरकार का आदेश है।')
    readable('Kamal Sarkar', 'सरकारी कर्मचारी उपस्थित था।')
    readable('Kamal Sarkar', 'सरकार द्वारा जारी अधिसूचना पढ़ी गई।')
    readable('Kamal Sarkar', 'तालाब में कमल का फूल खिला था।')
    readable('Rajesh Pal', 'उसने परिवार का पाल रखा था।')
    readable('Diya Kapoor', 'जवाब दिया गया।')
    readable('Diya Kapoor', 'नोटिस दिया है।')
    readable('Diya Kapoor', 'आदेश दिया था।')
    readable('Diya Kapoor', 'उसे पुरस्कार दे दिया।')
    readable('Ram Prasad', 'राम नवमी की छुट्टी है।')
    readable('Pooja Shah', 'घर में पूजा करना अच्छा है।')
  })

  it.each(WORDS)('hides $word for a Latin name and a Devanagari name in $word sentences', (entry) => {
    const failed: string[] = []
    for (const template of DEV_TEMPLATES) {
      const text = template.replace('{W}', entry.word)
      for (const person of [entry.latinPerson, entry.devPerson]) {
        try { check(person, text, entry.word) } catch { failed.push(`${person}|${text}`) }
      }
    }
    for (const template of LATIN_TEMPLATES) {
      const text = template.replace('{W}', entry.latin)
      for (const person of [entry.latinPerson, entry.devPerson]) {
        try { check(person, text, entry.latin) } catch { failed.push(`${person}|${text}`) }
      }
    }
    process.stdout.write(`\n${entry.word}: ${String(DEV_TEMPLATES.length + LATIN_TEMPLATES.length)} positions, failed ${String(failed.length)}: ${JSON.stringify(failed.slice(0, 6))}\n`)
    expect(failed).toEqual([])
  }, 120_000)
})
