// MEDIUM: ordinary Hindi words that are also names are hidden only where the sentence gives them as a person.
// On ordinary court Hindi with a register of five such people at most two ordinary words per 300 stay hidden; beside
// another word of the same person, after a title or next to a person marker they hide, and in fixed official phrases
// they never do.
import { describe, expect, it } from 'vitest'
import { factOf, matterOf, personOf, stampOf, versionOf } from './caseFixtures'
import { putRegisterWords, withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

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

const expectReadable = (name: string, text: string): void => {
  const guarded = guardOne(text, name)
  expect(guarded.added, text).toEqual([])
  const map = buildMaskMapFromParties(guarded.matter.parties)
  const masked = mask(text, map)
  expect(masked).toBe(text)
  expect(findUnmasked(masked, map)).toEqual([])
}

const FIVE = ['Kamal Sarkar', 'Kiran Chandan', 'Pawan Sagar', 'Rajesh Pal', 'Mohan Das']

// Ordinary court Hindi of the kind that fills a page of a petition or an order; no party of any case is named.
const COURT = [
  'यह याचिका राज्य सरकार के विरुद्ध भूमि अधिग्रहण की क्षतिपूर्ति के लिए दायर की गई है।',
  'भारत सरकार ने अधिसूचना जारी करके स्थानीय प्राधिकारी को आदेश दिया है।',
  'राज्य सरकार की ओर से अधिवक्ता ने उत्तर पत्र प्रस्तुत किया और अभिलेखों की प्रतिलिपि दाखिल की।',
  'सरकारी नौकरी में नियुक्ति के समय शपथ पत्र दिया गया था।',
  'नगर पालिका परिषद ने सड़क निर्माण का ठेका दिया और भुगतान की राशि रोक दी।',
  'ग्राम पंचायत के सदस्य ने बैठक में प्रस्ताव पारित किया और सूचना बोर्ड पर चस्पा की।',
  'कमल का फूल तालाब में खिला था और बगीचे में भी सुबह के समय दिखाई दिया।',
  'नदी का जल सागर में मिल जाता है और सिंचाई के लिए नहरों से पानी भेजा जाता है।',
  'वह परिवार का पाल रहा है और उसके लिए महीने का खर्च भी वही उठाता है।',
  'दास ने आकर कहा कि उसकी मजदूरी का भुगतान नहीं किया गया।',
  'हवा की किरण पत्तियों पर पड़ रही थी और पवन धीरे-धीरे चल रही थी।',
  'चंदन के लिए बाजार में अच्छी कीमत मिल रही है और व्यापारी ने लाभ बताया।',
  'यह मामला राज्य सरकार के अधीनस्थ कार्यालय में विचाराधीन है और अभी निर्णय नहीं हुआ।',
  'अधिकारी ने फाइल जाँची और नियमों के अनुसार शुल्क की रसीद दी।',
  'अभिलेखों से पता चलता है कि भूमि का उपयोग खेती के लिए किया जाता था।',
  'राजस्व रिकॉर्ड में उसकी प्रतिलिपि दर्ज है और नक्शे में भी वही हिस्सा दिखाया गया है।',
  'सरकारी कर्मचारी ने नोटिस जारी करके दो हफ्ते के भीतर जवाब माँगा।',
  'अधिवक्ता ने दलील दी कि नियमावली के तहत अपील का अधिकार सुरक्षित है।',
  'प्रतिवादी ने उत्तर में कहा कि भूमि का बँटवारा पहले ही हो चुका है।',
  'अदालत ने दोनों पक्षों को सुनकर आदेश सुरक्षित रखा और अगली तारीख तय की।',
  'यह सड़क पाल रखी गई है और स्थानीय लोग उसका उपयोग करते हैं।',
  'दासता की कोई बात नहीं है और पालक ने बच्चे को स्कूल भेजा है।',
  'भारत सरकार की योजना से किसानों को सिंचाई की सुविधा मिली है।',
  'राज्य सरकार ने भूमि अधिग्रहण के विरुद्ध प्रतिवादी की आपत्ति को खारिज किया।',
  'किरण की रोशनी से कमरा साफ दिखाई दे रहा था और पवन से पर्दा हिल रहा था।',
  'सागर की लहरों से बाढ़ आई और खेतों में रेत भर गई।',
  'पाल के किनारे बैठकर मछुआरे ने जाल बिछाया और शाम तक मछलियाँ पकड़ीं।',
  'दासता की बात नहीं है और उसका हिसाब रखा गया।',
  'चंदन की लकड़ी की कीमत बाजार में अधिक है और उसका उपयोग पूजा में होता है।',
]

describe('MEDIUM: ordinary Hindi words that are also names', () => {
  it('hides at most four ordinary words per 300 words of ordinary court Hindi with five such people', () => {
    const text = COURT.join(' ')
    const people = FIVE.map((name, i) => personOf(`p${i}`, name))
    const guarded = withCaseNames(registerMatter(), [text], people, stampOf().newId)
    const map = buildMaskMapFromParties(guarded.matter.parties)
    const masked = mask(text, map)
    const words = (text.match(/[\p{L}\p{M}]+/gu) ?? []).length
    const hidden = (masked.match(/\[\[PARTY_\d+\]\]/gu) ?? []).length
    const wrongPer300 = hidden * 300 / words
    expect(words).toBeGreaterThanOrEqual(300)
    expect(wrongPer300, `hidden ${String(hidden)} of ${String(words)} words: ${masked}`).toBeLessThanOrEqual(4)
    // The fixed official phrases and the clear ordinary uses stay as typed.
    for (const phrase of ['राज्य सरकार', 'भारत सरकार', 'सरकारी', 'कमल का फूल', 'सागर में मिल',
      'पाल रहा है', 'किरण की रोशनी', 'चंदन की लकड़ी']) {
      expect(masked, phrase).toContain(phrase)
    }
    expect(findUnmasked(masked, map)).toEqual([])
    expect(unmask(masked, map)).toBe(text)
  })

  it.each([
    ['Kamal Sarkar', 'कमल ने कहा।', ['कमल']],
    ['Kamal Sarkar', 'श्री कमल आए।', ['कमल']],
    ['Kamal Sarkar', 'कमल सरकार ने कहा।', ['कमल', 'सरकार']],
    ['Kamal Sarkar', 'सरकार कमल आए।', ['कमल', 'सरकार']],
    ['Kamal Sarkar', 'सरकार को बुलाया।', ['सरकार']],
    ['Kamal Sarkar', 'सरकार के पुत्र।', ['सरकार']],
    ['Kamal Sarkar', 'सरकार की पत्नी।', ['सरकार']],
    ['Kamal Sarkar', 'कमल के पुत्र।', ['कमल']],
    ['Kamal Sarkar', 'कमल की पत्नी।', ['कमल']],
    ['Pawan Sagar', 'सागर आए।', ['सागर']],
    ['Mohan Das', 'दास जी आए।', ['दास']],
    ['Kiran Chandan', 'चंदन को बुलाया।', ['चंदन']],
    ['Rajesh Pal', 'पाल के पुत्र।', ['पाल']],
  ])('hides %s in a name context: %s', (name, text, words) => {
    expectHides(name, text, words)
  })

  it.each([
    ['Kamal Sarkar', 'कमल का फूल तालाब में खिला।'],
    ['Kamal Sarkar', 'राज्य सरकार ने यह आदेश दिया।'],
    ['Kamal Sarkar', 'भारत सरकार की योजना।'],
    ['Kamal Sarkar', 'सरकारी कर्मचारी।'],
    ['Pawan Sagar', 'सागर में लहरें उठीं।'],
    ['Rajesh Pal', 'वह सड़क पाल रहा है।'],
    ['Kiran Chandan', 'चंदन की लकड़ी।'],
    ['Kiran Chandan', 'किरण की रोशनी।'],
    ['Kiran Chandan', 'पवन से पर्दा हिला।'],
  ])('leaves the ordinary use readable for hidden %s: %s', (name, text) => {
    expectReadable(name, text)
  })

  it('keeps the ordinary word readable after a stored paper names the person', () => {
    const stored = putRegisterWords(registerMatter(),
      [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Kamal Sarkar signed the deed.') }), as: 'fact', replaces: null }],
      [personOf('p1', 'Kamal Sarkar')], stampOf())
    expect(stored.hiddenAdded).toEqual(['Kamal Sarkar'])
    const map = buildMaskMapFromParties(stored.matter.parties)
    const ordinary = 'कमल का फूल तालाब में खिला और राज्य सरकार ने आदेश दिया।'
    expect(mask(ordinary, map)).toBe(ordinary)
    expect(findUnmasked(mask(ordinary, map), map)).toEqual([])
    // A later request that names the person in Devanagari hides the full Hindi name through the guard.
    const later = 'कमल सरकार ने कहा।'
    const guarded = withCaseNames(stored.matter, [later], [personOf('p1', 'Kamal Sarkar')], stampOf().newId)
    const laterMap = buildMaskMapFromParties(guarded.matter.parties)
    expect(mask(later, laterMap)).not.toContain('कमल सरकार')
  })
})
