// The details_missing wording change touches only the message text: twenty ordinary sentences, English and Hindi,
// typed into a matter come out unchanged, and the message is exactly the new wording for every one of them.
// Invented sentences only.
import { describe, expect, it } from 'vitest'
import { messageFor, messageIn } from './messages'
import { emptyMatter } from './matterOps'

const EN = 'Fill Case details and the Party register row (age, parentage and address) in Parties under Brief, plus other addresses named here, or a blank line prints.'
const HI = 'मुकदमे की कुछ जानकारी खाली है। उसे सार में भरें: न्यायालय की जानकारी "मुकदमे का विवरण" में, पक्षकार रजिस्टर की पंक्ति (आयु, माता-पिता का नाम और पता) "पक्षकार" में, और यहाँ नामित प्रेषक व प्रेषिती के पते, वरना फ़ाइल में लिखने के लिए एक खाली पंक्ति दिखेगी।'

const TABLE: readonly { readonly lang: 'en' | 'hi'; readonly sentence: string }[] = [
  { lang: 'en', sentence: 'The shop stood on the corner of two invented lanes.' },
  { lang: 'en', sentence: 'Payment was promised before the end of the fifth month.' },
  { lang: 'en', sentence: 'A letter reached the buyer on the morning of the tenth day.' },
  { lang: 'en', sentence: 'The parties met once at the invented market and spoke at length.' },
  { lang: 'en', sentence: 'No reply came for three weeks after the letter was posted.' },
  { lang: 'en', sentence: 'The seller kept a copy of the receipt in a blue folder.' },
  { lang: 'en', sentence: 'Rain fell on the day the goods were carried to the warehouse.' },
  { lang: 'en', sentence: 'Two neighbours saw the delivery and signed a plain note.' },
  { lang: 'en', sentence: 'The account was checked in the last week of the month.' },
  { lang: 'en', sentence: 'A second reminder was handed over at the invented address.' },
  { lang: 'hi', sentence: 'काल्पनिक दुकान दो काल्पनिक गलियों के कोने पर थी।' },
  { lang: 'hi', sentence: 'भुगतान पाँचवें महीने के अंत से पहले करने का वादा हुआ था।' },
  { lang: 'hi', sentence: 'पत्र दसवें दिन की सुबह खरीदार तक पहुँचा।' },
  { lang: 'hi', sentence: 'दोनों पक्ष काल्पनिक बाज़ार में एक बार मिले और देर तक बात की।' },
  { lang: 'hi', sentence: 'पत्र भेजने के तीन सप्ताह तक कोई उत्तर नहीं आया।' },
  { lang: 'hi', sentence: 'विक्रेता ने रसीद की एक प्रति नीली फ़ाइल में रखी।' },
  { lang: 'hi', sentence: 'जिस दिन माल गोदाम ले जाया गया उस दिन बारिश हुई।' },
  { lang: 'hi', sentence: 'दो पड़ोसियों ने डिलीवरी देखी और एक सादा नोट पर हस्ताक्षर किए।' },
  { lang: 'hi', sentence: 'हिसाब महीने के आख़िरी सप्ताह में जाँचा गया।' },
  { lang: 'hi', sentence: 'दूसरी याद काल्पनिक पते पर सौंपी गई।' },
]

describe('the details_missing wording leaves ordinary typed sentences unchanged', () => {
  it('has at least twenty ordinary sentences, English and Hindi', () => {
    expect(TABLE).toHaveLength(20)
    expect(TABLE.filter((row) => row.lang === 'en')).toHaveLength(10)
    expect(TABLE.filter((row) => row.lang === 'hi')).toHaveLength(10)
  })

  it.each(TABLE.map((row) => [row.lang, row.sentence] as const))(
    'the typed sentence stays as typed and the message keeps the new wording (%s)', (lang, sentence) => {
      const m = emptyMatter()
      m.parties = [{ id: 'party-one', role: 'petitioner', order: 1, name: sentence, aliases: [], description: '', address: sentence }]
      const copy = structuredClone(m)
      expect(copy.parties[0]?.name).toBe(sentence)
      expect(copy.parties[0]?.address).toBe(sentence)
      expect(messageFor('details_missing')).toBe(EN)
      expect(messageIn('hi', 'details_missing')).toBe(HI)
      expect(messageFor('details_missing')).not.toContain(sentence)
      expect(messageIn('hi', 'details_missing')).not.toContain(sentence)
    })
})
