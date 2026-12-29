// The ordinary Hindi words of court papers and everyday prose: the list, its spelling variants and the rule that a
// person's name, surname, caste or community title or honorific is never on it.
import { describe, expect, it } from 'vitest'
import { HINDI_ORDINARY_WORDS, isMostlyName, isOrdinaryHindiWord, isOrdinaryWordAndName } from './hindiOrdinaryWords'

// The second constant: words that are a person's first name, surname, caste or community title or an honorific in
// India. They are never ordinary words, even when a word is also ordinary (प्रकाश light, आशा hope, कमल lotus).
const PERSON_NAMES: readonly string[] = [
  'अंकित', 'अंकुर', 'अंसारी', 'अग्रवाल', 'अजय', 'अधिकारी', 'अनिता', 'अनिल', 'अनुज', 'अनूप', 'अभय', 'अभिषेक',
  'अमन', 'अमर', 'अमित', 'अरविंद', 'अर्जुन', 'अवस्थी', 'अशोक', 'आँचल', 'आकांक्षा', 'आचार्य', 'आदरणीय',
  'आदिति', 'आदित्य', 'आदेश', 'आनंद', 'आनंदी', 'आर्य', 'आशा', 'आशी', 'आशीष', 'आशुतोष', 'इंदिरा', 'इदरीसी',
  'इमरान', 'इशिता', 'ईसाई', 'उत्तम', 'उपाध्याय', 'उमेश', 'उषा', 'ऊषा', 'ऋषि', 'एकता', 'ओझा', 'ओम', 'कनिका',
  'कपिल', 'कपूर', 'कमल', 'कमला', 'करण', 'करुणा', 'कर्ण', 'कविता', 'कश्यप', 'कहार', 'काजल', 'कादिर', 'कामिनी',
  'कायस्थ', 'कार्तिक', 'किरण', 'किशोर', 'कुणाल', 'कुमार', 'कुमारी', 'कुम्हार', 'कुरैशी', 'कुसुम', 'कृति',
  'कृष्ण', 'केतकी', 'केशरी', 'केशव', 'कैलाश', 'कोमल', 'कोहली', 'खत्री', 'खरे', 'खान', 'खुशी', 'गंगवार',
  'गड़रिया', 'गणेश', 'गर्ग', 'गांधी', 'गीता', 'गुप्ता', 'गुर्जर', 'गोविंद', 'गोस्वामी', 'गौड़', 'गौरव',
  'गौरी', 'घोष', 'चंदन', 'चंदा', 'चंदेल', 'चंद्र', 'चंद्रशेखर', 'चतुर्वेदी', 'चमार', 'चित्रा', 'चेतन',
  'चौधरी', 'चौहान', 'जगदीश', 'जनाब', 'जय', 'जयंत', 'जया', 'जयेश', 'जाट', 'जानकी', 'जायसवाल', 'जितेंद्र',
  'जी', 'जुगल', 'जैन', 'जोशी', 'ज्ञान', 'ज्ञानेश', 'ज्योति', 'झा', 'झांसी', 'ठाकुर', 'डॉ', 'तंवर', 'तनुजा',
  'तन्वी', 'तरुण', 'तरुणा', 'तिवारी', 'तुलसी', 'तेजस', 'तेली', 'त्यागी', 'त्रिपाठी', 'दत्तात्रेय', 'दया',
  'दिनेश', 'दिव्या', 'दीक्षित', 'दीपक', 'दीपिका', 'दीपेश', 'दीप्ति', 'दुबे', 'दुर्गा', 'देव', 'देवि', 'देवी',
  'देवेंद्र', 'द्विवेदी', 'धनंजय', 'धरा', 'धर्म', 'धर्मेंद्र', 'धवन', 'धानुक', 'धीर', 'धोबी', 'ध्रुव',
  'नंदा', 'नंदिनी', 'नगर', 'नम्रता', 'नयना', 'नरेंद्र', 'नाई', 'नायक', 'नारायण', 'निगम', 'नितिन', 'निधि',
  'निषाद', 'नीतू', 'नीरज', 'नेगी', 'नेहा', 'न्याय', 'पंकज', 'पंडित', 'पटेल', 'पद्मा', 'परेश', 'पलक',
  'पल्लवी', 'पवन', 'पांडे', 'पाठक', 'पायल', 'पारसी', 'पाराशर', 'पारुल', 'पासी', 'पीर', 'पुजारी', 'पुनीत',
  'पुरी', 'पुरोहित', 'पूजा', 'पूर्णिमा', 'पोद्दार', 'प्रकाश', 'प्रगति', 'प्रजापति', 'प्रज्ञा', 'प्रणव',
  'प्रतिभा', 'प्रतिमा', 'प्रतीक', 'प्रतीक्षा', 'प्रदीप', 'प्रधान', 'प्रभात', 'प्रमोद', 'प्रवीण', 'प्रशांत',
  'प्रार्थना', 'प्रिंस', 'प्रियंका', 'प्रीति', 'प्रेम', 'प्रोफेसर', 'बंसल', 'बक्शी', 'बजाज', 'बढ़ई',
  'बनर्जी', 'बनिया', 'बबीता', 'बरनवाल', 'बर्मन', 'बलराम', 'बसंत', 'बाजपेई', 'बाल्मीकि', 'बिंदु', 'बिजेंद्र',
  'बिष्ट', 'बुखारी', 'बौद्ध', 'ब्राह्मण', 'भगत', 'भट्ट', 'भरत', 'भाटिया', 'भारती', 'भारद्वाज', 'भार्गव',
  'भावना', 'भास्कर', 'भूपेंद्र', 'भूषण', 'मंजू', 'मजूमदार', 'मधु', 'मनीष', 'मनीषा', 'मनोज', 'ममता', 'मल्लाह',
  'मल्होत्रा', 'महेश', 'महोदय', 'महोदया', 'माननीय', 'मान्यवर', 'माया', 'मालती', 'माला', 'माहेश्वरी',
  'मित्तल', 'मिथुन', 'मिश्रा', 'मीना', 'मीरा', 'मुकेश', 'मुखर्जी', 'मुखिया', 'मुस्लिम', 'मेहता', 'मोदी',
  'मोना', 'मोहन', 'मोहित', 'मौलवी', 'मौलाना', 'यश', 'यशोदा', 'यादव', 'योगी', 'योगेश', 'रंजन', 'रघुवंशी',
  'रजनी', 'रजनीश', 'रतन', 'रत्ना', 'रमा', 'रमेश', 'रवि', 'रश्मि', 'रस्तोगी',
  'राजपूत', 'राजीव',
  'राजेश', 'राठौर', 'राधा', 'रानी', 'रामेश्वर', 'राय', 'राव', 'राहुल', 'रिया', 'रीना', 'रुचि', 'रेखा',
  'रेड्डी', 'रॉय', 'रोशनी', 'रोहित', 'लक्ष्मी', 'लता', 'ललित', 'लाल', 'लाला', 'लीला', 'लोधी', 'लोहार',
  'वंदना', 'वकील', 'वरुण', 'वर्मा', 'वर्षा', 'वशिष्ठ', 'वसुधा', 'वालिया', 'विकास', 'विक्रम', 'विजय',
  'विजेंद्र', 'विद्या', 'विद्वान', 'विधि', 'विनय', 'विपिन', 'विमल', 'विमला', 'विवेक', 'विशाल', 'विश्वकर्मा',
  'विश्वास', 'वीरेंद्र', 'वृषाली', 'शंकर', 'शकुंतला', 'शर्मा', 'शशांक', 'शशि', 'शांति', 'शारदा', 'शालिनी',
  'शाह', 'शिल्पा', 'शिव', 'शिवानी', 'शुक्ल', 'शुभम', 'शुभ्रा', 'शेख', 'शेट्टी', 'शेफाली', 'शैली', 'शैलेश',
  'शोभा', 'श्याम', 'श्रद्धा', 'श्री', 'श्रीमती', 'श्रीमान', 'श्रीवास्तव', 'श्रेयस', 'श्वेता', 'संगीता',
  'संजय', 'संतोष', 'संध्या', 'सक्सेना', 'सचिन', 'सतीश', 'सत्य', 'सनत', 'सपना', 'समीर', 'सरकार', 'सरपंच',
  'सरिता', 'सरीन', 'सरोज', 'सलूजा', 'सविता', 'सहाय', 'साक्षी', 'सागर', 'साधना', 'सारिका', 'साहब',
  'सिंघानिया', 'सिंह', 'सिख', 'सिद्धार्थ', 'सिन्हा', 'सीता', 'सीमा', 'सुजाता', 'सुजीत', 'सुदीप', 'सुधा',
  'सुनंदा', 'सुनिता', 'सुनील', 'सुब्रमण्यम', 'सुमन', 'सुमित्रा', 'सुरभि', 'सुरेंद्र', 'सुरेश', 'सुशीला',
  'सुश्री', 'सुषमा', 'सुहानी', 'सूरज', 'सेठ', 'सेन', 'सोनम', 'सोना', 'सोनी', 'सोहन', 'सौरभ', 'स्नेहा',
  'स्मिता', 'स्वप्निल', 'स्वर्गीय', 'स्वाति', 'स्वामी', 'हरीश', 'हर्ष', 'हल्दर', 'हिंदू', 'हिन्दू',
  'हिमांशु', 'हुजूर', 'हुसैन', 'हेमलता', 'हेमा', 'हैदर',
]

// The words the old COMMON list of hindiNames held before this piece: today's behaviour is kept for them and they
// are named in the report.
const LEGACY_COMMON_NAMES: readonly string[] = [
  'अधिकारी', 'आदेश', 'नगर', 'प्रार्थना', 'वकील', 'विधि', 'सरकार', 'साक्षी',
]

const REMOVED_FROM_ORDINARY: readonly string[] = [
  'काटे', 'काटकर', 'काटा', 'काटी', 'भाग', 'निष्कर्ष', 'व्याख्या', 'परिभाषा', 'प्रस्तावना', 'समापन',
  'इशारा', 'मतलब', 'संस्कृत', 'परिवर्तन', 'जटिल', 'दृष्टांत', 'वर्णन', 'शुद्ध', 'अध्याय', 'बुलेट',
  'सीधी', 'लाइन', 'कोर्ट', 'अक्षर', 'सारांश', 'निर्देश', 'निर्देशन', 'विकल्प', 'संदर्भ', 'उल्लेख',
  'समाप्ति', 'भाषा', 'ज़िक्र', 'जिक्र', 'तुलना', 'आसान', 'लहजा', 'गठन', 'सपाट', 'दिनांक',
]

describe('ordinary Hindi words', () => {
  it('holds at least 2,500 ordinary Hindi words with their inflected forms', () => {
    expect(HINDI_ORDINARY_WORDS.size).toBeGreaterThanOrEqual(2500)
  })

  it('reads the ordinary legal words of the problem', () => {
    for (const word of ['अस्थायी', 'निषेधाज्ञा', 'अपूरणीय', 'क्षति', 'विवादित', 'भूमि', 'राजस्व', 'अभिलेखों',
      'अंतिम', 'निर्णय', 'प्रथम', 'दृष्टया', 'दृष्ट्या']) {
      expect(isOrdinaryHindiWord(word), word).toBe(true)
    }
    // Inflected forms too.
    for (const word of ['निषेधाज्ञाएँ', 'निषेधाज्ञाओं', 'क्षतियाँ', 'क्षतियों', 'भूमियाँ', 'भूमियों', 'निर्णयों',
      'अभिलेख', 'राजस्व', 'अस्थायी', 'प्रथम', 'दृष्ट्या']) {
      expect(isOrdinaryHindiWord(word), word).toBe(true)
    }
  })

  it('folds the nukta, the anusvara and the half nasal, and the chandrabindu', () => {
    for (const [a, b] of [['कागज', 'काग़ज़'], ['संबंध', 'सम्बन्ध'], ['हिंदी', 'हिन्दी'], ['गाँव', 'गांव']] as const) {
      expect(isOrdinaryHindiWord(a), a).toBe(isOrdinaryHindiWord(b))
    }
    expect(isOrdinaryHindiWord('संबंध')).toBe(true)
    expect(isOrdinaryHindiWord('सम्बन्ध')).toBe(true)
    expect(isOrdinaryHindiWord('काग़ज़')).toBe(true)
    expect(isOrdinaryHindiWord('कागज')).toBe(true)
    expect(isOrdinaryHindiWord('')).toBe(false)
    expect(isOrdinaryHindiWord('a')).toBe(false)
    expect(isOrdinaryHindiWord(null as unknown as string)).toBe(false)
  })

  it('keeps every person name, surname, title and honorific off the list', () => {
    expect(PERSON_NAMES.length).toBeGreaterThanOrEqual(300)
    const legacy = new Set(LEGACY_COMMON_NAMES)
    const met = PERSON_NAMES.filter((name) => isOrdinaryHindiWord(name))
    // The two never meet, save the old COMMON words whose behaviour is kept as it was.
    expect(new Set(met)).toEqual(new Set(legacy))
    for (const name of PERSON_NAMES) {
      if (legacy.has(name)) continue
      expect(isOrdinaryHindiWord(name), name).toBe(false)
    }
    // राम and राज are ordinary words of everyday Hindi (राम नवमी, राज का मामला) and are not carried as single
    // aliases; a full name such as Ram Prasad still carries its words as a name. Decision of rv-crn2 H2.
    for (const word of ['प्रकाश', 'विजय', 'आशा', 'ज्योति', 'शांति', 'विकास', 'कमल', 'प्रेम', 'सत्य', 'आनंद',
      'दीपक', 'किरण', 'पूजा', 'न्याय', 'धर्म', 'लाल', 'सिंह', 'देव', 'मोहन', 'संतोष', 'अमर', 'अजय', 'विनय',
      'करुणा', 'ममता', 'रेखा', 'सीमा', 'माया', 'लक्ष्मी', 'चौधरी', 'प्रधान', 'पटेल', 'मिश्रा']) {
      expect(isOrdinaryHindiWord(word), word).toBe(false)
    }
  })

  it('reads a double-meaning word that is mostly a name as both ordinary and a name part', () => {
    for (const word of ['गुरु', 'मंगल']) {
      expect(isOrdinaryHindiWord(word), word).toBe(true)
      expect(isOrdinaryWordAndName(word), word).toBe(true)
      expect(isMostlyName(word), word).toBe(true)
    }
    // भारत and चरण head common legal phrases (भारत देश, प्रथम चरण): they stay ordinary-and-name only, never mostly a name.
    for (const word of ['भारत', 'चरण']) {
      expect(isOrdinaryHindiWord(word), word).toBe(true)
      expect(isOrdinaryWordAndName(word), word).toBe(true)
      expect(isMostlyName(word), word).toBe(false)
    }
    // A word that is ordinary as well as a name but not mostly a name stays out of the mostly-name rule.
    for (const word of ['मूल', 'रूप', 'राशि']) {
      expect(isOrdinaryWordAndName(word), word).toBe(true)
      expect(isMostlyName(word), word).toBe(false)
    }
  })

  it('reads the words of a public body or a court caption as ordinary, never a name', () => {
    for (const word of ['संघ', 'बनाम', 'गणराज्य', 'सरकार', 'राज्य', 'प्रदेश']) {
      expect(isOrdinaryHindiWord(word), word).toBe(true)
      expect(isOrdinaryWordAndName(word), word).toBe(false)
      expect(isMostlyName(word), word).toBe(false)
    }
  })

  it('leaves out the honorifics and community titles of the older lists', () => {
    for (const word of ['श्री', 'श्रीमती', 'कुमारी', 'डॉ', 'प्रोफेसर', 'साहब', 'महोदय', 'जी', 'माननीय', 'विद्वान',
      'यादव', 'जाट', 'राजपूत', 'ब्राह्मण']) {
      expect(isOrdinaryHindiWord(word), word).toBe(false)
    }
  })

  it('treats each word held out of the ordinary list as before the branch', () => {
    for (const word of REMOVED_FROM_ORDINARY) {
      expect(isOrdinaryHindiWord(word), word).toBe(false)
      expect(isOrdinaryWordAndName(word), word).toBe(false)
      expect(isMostlyName(word), word).toBe(false)
    }
  })
})
