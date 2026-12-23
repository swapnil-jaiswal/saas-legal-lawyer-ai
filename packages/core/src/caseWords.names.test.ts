// The case register finds a hidden person's name in either script and in the usual spellings: a Devanagari
// registered person in Latin text, a Latin registered person in Devanagari text through the common-name table and the
// rough sound key, a short single-akshara surname by its written signs, and a name word that is also an ordinary
// word where the name stands but not in the listed fixed expressions.
import { describe, expect, it } from 'vitest'
import { factOf, matterOf, personOf, stampOf, versionOf } from './caseFixtures'
import { putRegisterWords, withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'
import { COMMON_NAME_COUNT } from './caseSoundKeys'

const registerMatter = () => matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties: [] })
const guardOne = (text: string, name: string) =>
  withCaseNames(registerMatter(), [text], [personOf('p1', name)], stampOf().newId)

const expectHides = (name: string, text: string, words: readonly string[]): void => {
  const guarded = guardOne(text, name)
  expect(guarded.added, text).toEqual([name])
  const map = buildMaskMapFromParties(guarded.matter.parties)
  const masked = mask(text, map)
  for (const word of words) expect(masked, `${name} in ${text}`).not.toContain(word)
  expect(findUnmasked(masked, map)).toEqual([])
  expect(unmask(masked, map)).toBe(text)
}

describe('HIGH 1: a Devanagari registered person is found in Latin text', () => {
  it.each([
    ['विक्रम सिंह', 'Vikram Singh'],
    ['अनिता झा', 'Anita Jha'],
    ['रोहन कपूर', 'Rohan Kapoor'],
    ['सुरेश राव', 'Suresh Rao'],
    ['दीपक शर्मा', 'Deepak Sharma'],
    ['करण मलिक', 'Karan Malik'],
  ])('hides %s in %s signed', (name, latin) => {
    expectHides(name, `${latin} signed the deed.`, latin.split(' '))
  })

  it('hides the Latin surname of विक्रम सिंह standing alone', () => {
    expectHides('विक्रम सिंह', 'Singh signed the deed.', ['Singh'])
  })
})

describe('HIGH 2: usual Devanagari spellings of common Indian names', () => {
  it('holds a two-way table of common surnames and first names, English Christian names included', () => {
    expect(COMMON_NAME_COUNT).toBeGreaterThanOrEqual(190)
    expect(COMMON_NAME_COUNT).toBeLessThanOrEqual(340)
  })

  it.each([
    ['Vikram Singh', 'विक्रम सिंह'],
    ['Farhan Qureshi', 'फरहान कुरैशी'],
    ['Priya Iyer', 'प्रिया अय्यर'],
    ['Arjun Nair', 'अर्जुन नायर'],
    ['Aarav Choudhary', 'आरव चौधरी'],
    ['Meera Srivastava', 'मीरा श्रीवास्तव'],
    ['Sneha Agarwal', 'स्नेहा अग्रवाल'],
    ['Chetan Desai', 'चेतन देसाई'],
    ['Rakesh Shetty', 'राकेश शेट्टी'],
    ['Madhu Dubey', 'मधु दुबे'],
    ['Kiran Reddy', 'किरण रेड्डी'],
    ['Rohit Bhatia', 'रोहित भाटिया'],
    ['Rohan Chopra', 'रोहन चोपड़ा'],
  ])('hides %s in Devanagari text %s', (latin, dev) => {
    expectHides(latin, `${dev} ने कहा।`, [dev.split(' ')[0] as string, dev.split(' ')[1] as string])
  })

  it.each([
    ['Vikram Singh', 'सिंह'],
    ['Farhan Qureshi', 'कुरैशी'],
    ['Priya Iyer', 'अय्यर'],
    ['Arjun Nair', 'नायर'],
    ['Aarav Choudhary', 'चौधरी'],
    ['Meera Srivastava', 'श्रीवास्तव'],
    ['Sneha Agarwal', 'अग्रवाल'],
    ['Chetan Desai', 'देसाई'],
    ['Rakesh Shetty', 'शेट्टी'],
    ['Madhu Dubey', 'दुबे'],
    ['Kiran Reddy', 'रेड्डी'],
    ['Rohit Bhatia', 'भाटिया'],
    ['Rohan Chopra', 'चोपड़ा'],
  ])('hides the Devanagari surname of %s standing alone: %s', (latin, devSurname) => {
    expectHides(latin, `${devSurname} ने कहा।`, [devSurname])
  })

  it('hides sound-matched names that are not in the table', () => {
    expectHides('Kambhor Toral', 'कंभोर ने कहा।', ['कंभोर'])
    expectHides('Tandakar', 'टंडाकर ने कहा।', ['टंडाकर'])
  })
})

describe('HIGH 3: a short single-akshara surname counts by its written signs', () => {
  it('hides झा and झाको for a hidden अनिता झा', () => {
    expectHides('अनिता झा', 'झा ने कहा।', ['झा'])
    expectHides('अनिता झा', 'झाको कहा गया।', ['झा'])
  })
})

describe('HIGH 4: an ordinary-word name word hides where the name stands', () => {
  it('hides दिया and दियाको for a hidden दिया कपूर', () => {
    expectHides('दिया कपूर', 'दिया ने कहा।', ['दिया'])
    expectHides('दिया कपूर', 'दियाको बुलाया।', ['दिया'])
    expectHides('दिया कपूर', 'दिया कपूर आए।', ['दिया', 'कपूर'])
  })

  it('hides the surname Kumari standing alone for a hidden Anita Kumari', () => {
    expectHides('Anita Kumari', 'Kumari signed the deed.', ['Kumari'])
  })

  it('hides राम and राज where the name stands', () => {
    expectHides('राम प्रसाद', 'राम ने कहा।', ['राम'])
    expectHides('राज कुमार', 'राज ने कहा।', ['राज'])
  })

  it.each([
    ['राम प्रसाद', 'राम नवमी की छुट्टी है।'],
    ['राज कुमार', 'राज का मामला है।'],
    ['Ram Prasad', 'Ram Navami is a holiday.'],
  ])('leaves the fixed expression readable for hidden %s: %s', (name, text) => {
    const guarded = guardOne(text, name)
    expect(guarded.added).toEqual([])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(text, map)).toBe(text)
    expect(findUnmasked(mask(text, map), map)).toEqual([])
  })
})

describe('MEDIUM 5: fixed expressions stay readable for a Devanagari registered name', () => {
  const stored = (name: string, sentence: string) => putRegisterWords(registerMatter(),
    [{ entryId: 'e1', version: versionOf('v1', { content: factOf(sentence) }), as: 'fact', replaces: null }],
    [personOf('p1', name)], stampOf())

  it.each([
    ['राम प्रसाद', 'राम प्रसाद ने कहा।', 'राम नवमी की छुट्टी है।'],
    ['राज कुमार', 'राज कुमार ने कहा।', 'राज का मामला है।'],
  ])('keeps the fixed expression readable after a stored paper names %s', (name, sentence, later) => {
    const result = stored(name, sentence)
    expect(result.hiddenAdded).toEqual([name])
    const map = buildMaskMapFromParties(result.matter.parties)
    expect(mask(later, map)).toBe(later)
    expect(findUnmasked(mask(later, map), map)).toEqual([])
    expect(mask(sentence, map)).not.toContain(name.split(' ')[0] as string)
  })

  it('keeps the fixed expression readable when both texts come in one call', () => {
    const texts = ['राम प्रसाद ने कहा।', 'राम नवमी की छुट्टी है।']
    const guarded = withCaseNames(registerMatter(), texts, [personOf('p1', 'राम प्रसाद')], stampOf().newId)
    expect(guarded.added).toEqual(['राम प्रसाद'])
    const map = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(texts[1] as string, map)).toBe(texts[1])
    expect(mask(texts[0] as string, map)).not.toContain('राम प्रसाद')
  })
})

describe('MEDIUM 6: 200 people with 200,000 characters in about 2 s', () => {
  const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Vikram', 'Rohan', 'Arjun', 'Karan', 'Nikhil', 'Rahul', 'Sanjay',
    'Manish', 'Deepak', 'Suresh', 'Ramesh', 'Amit', 'Anil', 'Pooja', 'Neha', 'Priya', 'Anita', 'Meera', 'Kavita',
    'Sunita', 'Rekha', 'Asha', 'Nisha', 'Rita', 'Seema', 'Geeta', 'Lata', 'Mohan', 'Sohan', 'Rakesh', 'Mukesh',
    'Rajesh', 'Dinesh', 'Mahesh', 'Yogesh', 'Harish', 'Girish', 'Kamal', 'Vimal', 'Kunal', 'Arun', 'Varun', 'Tarun',
    'Naveen', 'Praveen', 'Sachin', 'Nitin']
  const LAST = ['Sharma', 'Verma', 'Gupta', 'Singh', 'Kumar', 'Yadav', 'Mishra', 'Tiwari', 'Pandey', 'Chauhan',
    'Rathore', 'Mehta', 'Shah', 'Patel', 'Joshi', 'Nair', 'Iyer', 'Reddy', 'Rao', 'Kulkarni', 'Desai', 'Shetty',
    'Dubey', 'Bhatia', 'Chopra', 'Agarwal', 'Srivastava', 'Qureshi', 'Khan', 'Ansari', 'Siddiqui', 'Malik', 'Kapoor',
    'Khanna', 'Sethi', 'Arora', 'Batra', 'Saxena', 'Trivedi', 'Pandit', 'Tripathi', 'Shukla', 'Bansal', 'Jain',
    'Goyal', 'Mittal', 'Bhargava', 'Mathur', 'Nigam', 'Mehrotra']
  const DEV_FIRST = ['आरव', 'विवान', 'आदित्य', 'विक्रम', 'रोहन', 'अर्जुन', 'करण', 'निखिल', 'राहुल', 'संजय', 'मनीष',
    'दीपक', 'सुरेश', 'रमेश', 'अमित', 'अनिल', 'पूजा', 'नेहा', 'प्रिया', 'अनीता', 'मीरा', 'कविता', 'सुनीता', 'रेखा',
    'आशा', 'निशा', 'रीता', 'सीमा', 'गीता', 'लता', 'मोहन', 'सोहन', 'राकेश', 'मुकेश', 'राजेश', 'दिनेश', 'महेश',
    'योगेश', 'हरीश', 'गिरीश', 'कमल', 'विमल', 'कुणाल', 'अरुण', 'वरुण', 'तरुण', 'नवीन', 'प्रवीण', 'सचिन', 'नितिन']
  const DEV_LAST = ['शर्मा', 'वर्मा', 'गुप्ता', 'सिंह', 'कुमार', 'यादव', 'मिश्रा', 'तिवारी', 'पांडे', 'चौहान', 'राठौर',
    'मेहता', 'शाह', 'पटेल', 'जोशी', 'नायर', 'अय्यर', 'रेड्डी', 'राव', 'कुलकर्णी', 'देसाई', 'शेट्टी', 'दुबे', 'भाटिया',
    'चोपड़ा', 'अग्रवाल', 'श्रीवास्तव', 'कुरैशी', 'खान', 'अंसारी', 'सिद्दीकी', 'मलिक', 'कपूर', 'खन्ना', 'सेठी',
    'अरोड़ा', 'बत्रा', 'सक्सेना', 'त्रिवेदी', 'पंडित', 'त्रिपाठी', 'शुक्ल', 'बंसल', 'जैन', 'गोयल', 'मित्तल', 'भार्गव',
    'माथुर', 'निगम', 'मेहरोत्रा']
  const latinNames = Array.from({ length: 200 }, (_, i) => `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`)
  const devNames = Array.from({ length: 200 }, (_, i) => `${DEV_FIRST[i % DEV_FIRST.length]} ${DEV_LAST[(i * 7) % DEV_LAST.length]}`)

  const measure = (people: Parameters<typeof withCaseNames>[2], text: string): number => {
    const started = performance.now()
    const guarded = withCaseNames(registerMatter(), [text], people, stampOf().newId)
    const map = buildMaskMapFromParties(guarded.matter.parties)
    mask(text, map)
    return performance.now() - started
  }

  it('runs 200 Latin people in a mixed 200,000-character text under 2 seconds', () => {
    const people = latinNames.map((name, i) => personOf(`h${i}`, name))
    const mention = latinNames.map((name) => `The witness ${name} signed the statement in the office of the clerk today and the court recorded it. `).join('')
    const hindi = 'श्री राम ने कहा कि यह दस्तावेज़ पढ़ा गया और राज का मामला सुनाया गया। '
    const text = (mention + hindi).repeat(4).slice(0, 200000)
    const ms = measure(people, text)
    process.stdout.write(`\n200 Latin people, mixed 200,000 chars: ${ms.toFixed(0)} ms\n`)
    expect(ms).toBeLessThan(2000)
  }, 120_000)

  it('runs 200 Hindi people in a 200,000-character Hindi text under 2 seconds', () => {
    const people = devNames.map((name, i) => personOf(`h${i}`, name))
    const mention = devNames.map((name) => `${name} ने कहा कि यह दस्तावेज़ पढ़ा गया और उसने आज हस्ताक्षर किए। `).join('')
    const text = mention.repeat(6).slice(0, 200000)
    const ms = measure(people, text)
    process.stdout.write(`\n200 Hindi people, 200,000 chars: ${ms.toFixed(0)} ms\n`)
    expect(ms).toBeLessThan(2000)
  }, 120_000)

  it('runs 200 people all mentioned in Latin, Hindi and mixed text under 2 seconds', () => {
    const people = Array.from({ length: 200 }, (_, i) => i % 2 === 0
      ? personOf(`h${i}`, latinNames[i] as string)
      : personOf(`h${i}`, devNames[i] as string))
    const latinPart = latinNames.filter((_, i) => i % 2 === 0).map((name) => `The plaintiff ${name} filed the reply today. `).join('')
    const devPart = devNames.filter((_, i) => i % 2 === 1).map((name) => `${name} ने आज उत्तर पत्र दिया और हस्ताक्षर किए। `).join('')
    const block = `${latinPart}${devPart}`
    const text = block.repeat(Math.ceil(200000 / block.length) + 1).slice(0, 200000)
    const ms = measure(people, text)
    process.stdout.write(`\n200 people (Latin, Devanagari), 200,000 chars mixed: ${ms.toFixed(0)} ms\n`)
    expect(ms).toBeLessThan(2000)
  }, 120_000)
})
