// Common words of Hindi pleadings that the sound scheme cannot spell: English letters have no sign for the anusvara, the
// chandrabindu, the nukta, ष or the letters ट ठ ड ढ ण. Each is known by its usual spelling in small English letters, the
// whole word only. A spelling that is also another common word or a common name is left out, and so is a word the scheme
// already spells in an accepted way (सम्बन्ध, अन्तिम).
export const KNOWN_HINDI_ROWS: readonly (readonly [string, string])[] = [
  // Small words
  ['में', 'mein men'], ['मैं', 'main'], ['हैं', 'hain'], ['हूँ', 'hoon hun'], ['नहीं', 'nahin nahiin naheen'],
  ['यहाँ', 'yahan yahaan'], ['वहाँ', 'vahaan wahan'], ['जहाँ', 'jahan jahaan'], ['कहाँ', 'kahan kahaan'],
  ['हाँ', 'haan'], ['इन्हें', 'inhen inhein'], ['उन्हें', 'unhen unhein'], ['जिन्हें', 'jinhen jinhein'],
  ['उन्होंने', 'unhone unhonne'], ['इन्होंने', 'inhone inhonne'], ['जिन्होंने', 'jinhone jinhonne'],
  ['क्योंकि', 'kyonki kyunki'], ['क्यों', 'kyon kyun'], ['दोनों', 'donon'], ['लोगों', 'logon'], ['एवं', 'evam'],
  ['स्वयं', 'svayam swayam'],
  ['संपूर्ण', 'sampurn sampoorn'],
  ['कारण', 'kaaran'], ['पूर्ण', 'purn poorn'],
  // Courts, papers and parties
  ['संविधान', 'samvidhan samvidhaan'], ['संलग्न', 'sanlagn samlagn'], ['संलग्नक', 'sanlagnak samlagnak'],
  ['संख्या', 'sankhya sankhyaa'], ['दिनांक', 'dinank dinaank'], ['अंक', 'ank'], ['अंश', 'ansh'], ['संशोधन', 'sanshodhan'],
  ['संशोधित', 'sanshodhit'], ['संज्ञान', 'sangyan sangyaan'], ['संज्ञेय', 'sangyey'], ['संदर्भ', 'sandarbh'],
  ['संक्षिप्त', 'sankshipt'], ['संयुक्त', 'sanyukt'], ['संस्था', 'sanstha sansthaa'], ['संस्थान', 'sansthan sansthaan'],
  ['संरक्षण', 'sanrakshan'], ['संपत्ति', 'sampatti'], ['संशय', 'sanshay'], ['संदेह', 'sandeh'],
  ['प्रकरण', 'prakaran'], ['निर्णय', 'nirnay'], ['निर्णीत', 'nirniit nirneet'],
  ['पुनरीक्षण', 'punarikshan punareekshan'], ['पुनर्निरीक्षण', 'punarnirikshan'], ['परीक्षण', 'parikshan pareekshan'],
  ['निरीक्षण', 'nirikshan nireekshan'], ['सर्वेक्षण', 'sarvekshan'], ['प्रशिक्षण', 'prashikshan'], ['आरक्षण', 'aarakshan'],
  ['विवरण', 'vivaran'], ['स्पष्टीकरण', 'spashtikaran spashteekaran'], ['प्रमाण', 'pramaan'], ['प्रमाणित', 'pramanit pramaanit'],
  ['प्रमाणपत्र', 'pramanpatra pramaanpatra'], ['साक्ष्यांकन', 'saakshyankan'], ['विशेष', 'vishesh'], ['विषय', 'vishay'],
  ['दोष', 'dosh'], ['दोषी', 'doshi'], ['दोषसिद्धि', 'doshsiddhi'], ['निर्दोष', 'nirdosh'],
  ['घोषणा', 'ghoshana ghoshna'], ['घोषित', 'ghoshit'], ['वर्ष', 'varsh'], ['कृषि', 'krishi'], ['पुरुष', 'purush'],
  ['कष्ट', 'kasht'], ['स्पष्ट', 'spasht'], ['पुष्टि', 'pushti'], ['दृष्टि', 'drishti'], ['संतुष्ट', 'santusht'],
  ['उत्कृष्ट', 'utkrisht'], ['भ्रष्टाचार', 'bhrashtachar'], ['शिष्टाचार', 'shishtachar'], ['राष्ट्रपति', 'rashtrapati'],
  ['राष्ट्रीय', 'rashtriya'], ['ज्येष्ठ', 'jyeshth'], ['वरिष्ठ', 'varishth'], ['कनिष्ठ', 'kanishth'], ['पृष्ठ', 'prishth'],
  ['धोखाधड़ी', 'dhokhadhadi'], ['पीड़ित', 'pidit peedit'], ['पीड़िता', 'pidita peedita'], ['सड़क', 'sadak'],
  ['झगड़ा', 'jhagda'], ['लड़का', 'ladka'], ['लड़की', 'ladki'], ['पड़ोसी', 'padosi'], ['गाड़ी', 'gadi gaadi'],
  ['थोड़ा', 'thoda'], ['बड़ा', 'bada'], ['बड़ी', 'badi'], ['बड़े', 'bade'], ['पढ़ा', 'padha'], ['पढ़ाई', 'padhai'],
  ['दंड', 'dand'], ['दंडनीय', 'dandniya'], ['दंडित', 'dandit'], ['दंडादेश', 'dandadesh'], ['खंड', 'khand'],
  ['खंडपीठ', 'khandpith khandpeeth'], ['पीठ', 'pith peeth'], ['डिक्री', 'dikri'], ['डाक', 'daak'],
  ['मंडल', 'mandal'], ['मंडलायुक्त', 'mandalayukt'], ['पंजीकरण', 'panjikaran'], ['पंजीकृत', 'panjikrit'],
  ['पंचायत', 'panchayat'], ['गाँव', 'gaanv gaon'], ['पाँच', 'paanch'],
  ['माँग', 'maang'], ['जाँच', 'jaanch janch'], ['चोट', 'chot'], ['चोटें', 'choten chotein'], ['घटना', 'ghatna ghatnaa'],
  ['घंटा', 'ghanta'], ['घंटे', 'ghante'], ['टिप्पणी', 'tippani'], ['हटाना', 'hatana'], ['हटाया', 'hataya'],
  ['ज़मानत', 'zamanat'], ['ज़मीन', 'zameen zamin'], ['ज़िला', 'zila'], ['ज़िलाधिकारी', 'ziladhikari'],
  ['ऋण', 'rin'], ['प्राण', 'praan'], ['क्षण', 'kshan'], ['दक्षिण', 'dakshin'],
  ['निर्माण', 'nirman nirmaan'], ['अपहरण', 'apaharan apharan'], ['हरण', 'haran'], ['अतिक्रमण', 'atikraman'],
  ['स्थानांतरण', 'sthanantaran'], ['कंपनी', 'kampani'], ['बैंक', 'baink'],
]

const KNOWN: ReadonlyMap<string, string> = new Map(
  KNOWN_HINDI_ROWS.flatMap(([hindi, spellings]) => spellings.split(' ').map((roman): [string, string] => [roman, hindi])),
)

/** The Hindi of a whole word typed in small English letters, or null when it is not in the list. */
export const knownHindiWord = (roman: string): string | null => KNOWN.get(roman) ?? null
