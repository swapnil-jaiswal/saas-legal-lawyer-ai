// Hindi typing by sound: the words of the switch and its help panel, in English and Hindi. Every key starts with
// "hindi.". The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const hindiSoundWords: UiCatalogue = {
  // The switch itself: what it does, whether it is on, and the shortcut.
  'hindi.switch.label': { en: 'Type Hindi by sound', hi: 'आवाज़ से हिन्दी लिखें' },
  'hindi.switch.on': { en: 'On', hi: 'चालू' },
  'hindi.switch.off': { en: 'Off', hi: 'बंद' },
  'hindi.switch.hint': {
    en: 'Type a Hindi word in English letters and it turns into Devanagari as you type. Masks, placeholders, addresses and file names stay as they are.',
    hi: 'हिन्दी शब्द अंग्रेज़ी अक्षरों में लिखें और वह लिखते ही देवनागरी में बदल जाता है। मास्क, प्लेसहोल्डर, पते और फ़ाइल के नाम जैसे हैं वैसे ही रहते हैं।',
  },
  'hindi.switch.shortcut': { en: 'Press Alt and H to turn it on or off.', hi: 'इसे चालू या बंद करने के लिए Alt और H दबाएँ।' },
  // A pasted text is never converted by itself: the advocate asks for it with this button.
  'hindi.switch.convert': { en: 'Convert the pasted text', hi: 'चिपकाया हुआ पाठ देवनागरी में बदलें' },

  // The help panel: it is closed until it is opened.
  'hindi.help.open': { en: 'Sound key', hi: 'ध्वनि तालिका' },
  'hindi.help.close': { en: 'Close the sound key', hi: 'ध्वनि तालिका बंद करें' },
  'hindi.help.typed': { en: 'You type', hi: 'आप लिखते हैं' },
  'hindi.help.result': { en: 'It gives', hi: 'यह बनता है' },
  'hindi.help.rules': { en: 'How it reads a word', hi: 'शब्द कैसे पढ़ा जाता है' },

  // The rules, one short line each. The core names them (HindiSoundRuleId). The English line names no Devanagari letter:
  // the letters themselves are in the table above it, so the two columns teach them and the line only says the rule.
  'hindi.help.rule.consonants': {
    en: 'Each consonant letter is one sound and one letter in Devanagari.',
    hi: 'हर व्यंजन अक्षर एक ध्वनि है: k तो क, sh तो श।',
  },
  'hindi.help.rule.vowels': {
    en: 'A vowel letter after a consonant is its vowel sign: one a is short, aa is long, i is the short i.',
    hi: 'व्यंजन के बाद का स्वर अक्षर उसका मात्रा चिह्न है: ka तो क, kaa तो का, ki तो कि।',
  },
  'hindi.help.rule.join': {
    en: 'Two consonants with no vowel between them join with a halant, a small stroke under the first.',
    hi: 'बीच में स्वर न हो तो दो व्यंजन हलंत से जुड़ते हैं: ny तो न्य, st तो स्त, ksh तो क्ष।',
  },
  'hindi.help.rule.end': {
    en: 'A word that ends in a consonant keeps the short a sound.',
    hi: 'व्यंजन पर खत्म होने वाले शब्द में छोटा अ रहता है: kal तो कल।',
  },
  'hindi.help.rule.ya': {
    en: 'A ya inside a word takes the long aa, and a ya at the end of a word stays short.',
    hi: 'शब्द के बीच का ya वही लंबा आ है जो न्याय में सुनाई देता है, और अंत का ya छोटा रहता है: nyayalaya तो न्यायालय, laya तो लय।',
  },
  'hindi.help.rule.english': {
    en: 'A word with a capital letter stays in English, and so does an email address, a web address, a file name or a mask: type a word in small letters to have it changed.',
    hi: 'जिस शब्द में कोई बड़ा अक्षर हो वह अंग्रेज़ी में ही रहता है, और ईमेल पता, वेब पता, फ़ाइल का नाम और मास्क भी: बदलवाने के लिए शब्द छोटे अक्षरों में लिखें।',
  },
  'hindi.help.rule.danda': {
    en: 'A typed | becomes a danda, the full stop of Hindi. Numbers follow the draft: Latin digits, or Devanagari digits when the draft asks for them.',
    hi: 'लिखा हुआ | दंड । बन जाता है। अंक मसौदे के अनुसार रहते हैं: लैटिन अंक, या देवनागरी अंक जब मसौदा उन्हें माँगता है।',
  },

  // The forms of one word, beside the word.
  'hindi.choices.title': { en: 'Choose the form', hi: 'रूप चुनें' },
  'hindi.choice.as_typed': { en: 'As typed', hi: 'जैसा लिखा' },
  'hindi.choice.long': { en: 'Long vowels', hi: 'दीर्घ स्वर' },
  'hindi.choice.halant': { en: 'Halant at the end', hi: 'अंत में हलंत' },
  'hindi.choice.anusvara': { en: 'Anusvara', hi: 'अनुस्वार' },
  'hindi.choice.chandrabindu': { en: 'Chandrabindu', hi: 'चंद्रबिंदु' },
  'hindi.choice.nukta': { en: 'Nukta', hi: 'नुक़्ता' },
  'hindi.choice.retroflex': { en: 'Retroflex letters', hi: 'मूर्धन्य अक्षर' },

  // One quiet line over the Hindi typing switches: open at first only when the draft's language is Hindi.
  // translator: check
  'hindi.typing.title': { en: 'Typing in Hindi', hi: 'हिन्दी में टाइप करें' },

  // Shusha keys (piece p8-shusha): the legacy typewriter layout many Hindi typists in UP courts use.
  'hindi.shusha.switch.label': { en: 'Type Hindi with Shusha keys', hi: 'शुशा कीबोर्ड से हिन्दी लिखें' },
  'hindi.shusha.switch.on': { en: 'Shusha: On', hi: 'शुशा: चालू' },
  'hindi.shusha.switch.off': { en: 'Shusha: Off', hi: 'शुशा: बंद' },
  'hindi.shusha.switch.hint': {
    en: 'The Shusha typewriter key layout: the short i matra is typed before its consonant and the reph after its syllable. The draft is saved in Unicode Devanagari (Mangal).',
    hi: 'शुशा टाइपराइटर कीबोर्ड: छोटी इ की मात्रा व्यंजन से पहले और रेफ अक्षर के बाद लिखा जाता है। मसौदा यूनिकोड देवनागरी (मंगल) में ही सुरक्षित रहता है।',
  },
  'hindi.shusha.switch.shortcut': {
    en: 'Press Alt and J to turn it on or off.',
    hi: 'इसे चालू या बंद करने के लिए Alt और J दबाएँ।',
  },
  'hindi.shusha.switch.convert': {
    en: 'Convert the pasted text with Shusha keys',
    hi: 'चिपकाया हुआ पाठ शुशा कीबोर्ड से देवनागरी में बदलें',
  },
  'hindi.shusha.help.open': { en: 'Shusha key chart', hi: 'शुशा कीबोर्ड तालिका' },
  'hindi.shusha.help.close': { en: 'Close the Shusha key chart', hi: 'शुशा कीबोर्ड तालिका बंद करें' },
  'hindi.shusha.help.typed': { en: 'You type', hi: 'आप लिखते हैं' },
  'hindi.shusha.help.result': { en: 'It gives', hi: 'यह बनता है' },
  'hindi.shusha.help.sources': { en: 'Where the key mapping comes from', hi: 'कीबोर्ड मैपिंग के स्रोत' },
  'hindi.shusha.help.rules': { en: 'Comma and full stop rules', hi: 'कॉमा और पूर्ण विराम के नियम' },
  'hindi.shusha.help.rule.comma': {
    en: 'A comma after a letter that takes a nukta (k, K, ga, ja, D, Z, f) adds the nukta; anywhere else it types a plain comma.',
    hi: 'क, ख, ग, ज, ड, ढ या फ के बाद कॉमा दबाने पर नुक़्ता लगता है; कहीं और यह साधारण कॉमा लिखता है।',
  },
  'hindi.shusha.help.rule.comma_again': {
    en: 'A second comma straight after that nukta removes the nukta and leaves the plain letter followed by a plain comma (ek,, ends with the letter and a comma).',
    hi: 'उस नुक़्ते के तुरंत बाद दूसरा कॉमा दबाने पर नुक़्ता हट जाता है और साधारण अक्षर के बाद साधारण कॉमा लिखा जाता है (ek,, से एक, बनता है)।',
  },
  'hindi.shusha.help.rule.fullstop': {
    en: 'A full stop after a letter becomes a danda; after a digit or anywhere else it stays a plain full stop (1.5 and 1.).',
    hi: 'किसी अक्षर के बाद फुल स्टॉप दंड । बन जाता है; किसी अंक के बाद या कहीं और वह साधारण फुल स्टॉप (.) ही रहता है (1.5 और 1.)।',
  },
  'hindi.shusha.help.rule.fullstop_again': {
    en: 'A second full stop straight after a freshly typed danda replaces it with a plain full stop.',
    hi: 'नए लिखे दंड के तुरंत बाद दूसरा फुल स्टॉप दबाने पर वह साधारण फुल स्टॉप (.) से बदल जाता है।',
  },
}
