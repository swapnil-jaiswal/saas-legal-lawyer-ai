// The screen words of the vakalatnama tool. Every key starts with "vakalatnama.". The printed wording is in ../vakalatnama/wording.ts.
import type { UiCatalogue } from '../signaturesNext'

export const vakalatnamaWords: UiCatalogue = {
  // translator: check
  'vakalatnama.open': { en: 'Vakalatnama', hi: 'वकालतनामा' },
  // translator: check
  'vakalatnama.intro': {
    en: 'Arzi fills in this short paper from the draft: the cause title, the parties and the advocate. Read it before your client signs.',
    hi: 'Arzi इस छोटे काग़ज़ को मसौदे से भरता है: मामले का शीर्षक, पक्षकार और अधिवक्ता। मुवक्किल के हस्ताक्षर से पहले इसे पढ़ लें।',
  },
  // translator: check
  'vakalatnama.unconfirmed': {
    en: 'A lawyer has not yet confirmed this wording. Compare it with the form your court uses.',
    hi: 'इस शब्दावली की पुष्टि अभी किसी अधिवक्ता ने नहीं की है। इसकी तुलना अपने न्यायालय के प्रपत्र से कर लें।',
  },
  // translator: check
  'vakalatnama.who_signs': { en: 'Who signs?', hi: 'कौन हस्ताक्षर करे?' },
  // translator: check
  'vakalatnama.no_parties': { en: 'Add the parties to the draft first.', hi: 'पहले मसौदे में पक्षकार जोड़ें।' },
  // translator: check
  'vakalatnama.advocates': { en: 'Advocates (one on each line)', hi: 'अधिवक्ता (प्रत्येक पंक्ति में एक)' },
  // translator: check
  'vakalatnama.address': { en: 'Your address for service', hi: 'तामील के लिए आपका पता' },
  // translator: check
  'vakalatnama.mobile': { en: 'Mobile', hi: 'मोबाइल' },
  // translator: check
  'vakalatnama.email': { en: 'E-mail (optional)', hi: 'ई-मेल (वैकल्पिक)' },
  // translator: check
  'vakalatnama.signatory': { en: 'Who signs for a company or an office? (optional)', hi: 'कंपनी या कार्यालय की ओर से कौन हस्ताक्षर करे? (वैकल्पिक)' },
  // translator: check
  'vakalatnama.signatory_hint': { en: 'Name and designation', hi: 'नाम और पदनाम' },
  // translator: check
  'vakalatnama.signatory_for': { en: 'Who does this person sign for?', hi: 'यह व्यक्ति किसकी ओर से हस्ताक्षर करे?' },
  // translator: check
  'vakalatnama.signatory_for_gap': {
    en: 'Choose who this person signs for. Until then the name is not printed.',
    hi: 'चुनें कि यह व्यक्ति किसकी ओर से हस्ताक्षर करे। तब तक नाम नहीं छपेगा।',
  },
  // translator: check. LAWYER TO CONFIRM the wording: a minor needs a guardian or next friend to sign.
  'vakalatnama.guardian_gap': {
    en: '{name} is under 18. Type the guardian or next friend who signs, and choose this client.',
    hi: '{name} की आयु 18 वर्ष से कम है। वह अभिभावक या अगला मित्र लिखें जो हस्ताक्षर करेगा, और यह मुवक्किल चुनें।',
  },
  // The age box is not a plain number of completed years (and not a readable date of birth).
  // translator: check
  'vakalatnama.age_unknown_gap': {
    en: 'The age of {name} could not be read. Type the age in completed years, and say whether {name} is a minor who needs a guardian or next friend to sign.',
    hi: '{name} की आयु नहीं पढ़ी जा सकी। पूर्ण वर्षों में आयु लिखें, और बताएँ कि क्या {name} नाबालिग है और उसके लिए अभिभावक या अगले मित्र के हस्ताक्षर चाहिए।',
  },
  // translator: check
  'vakalatnama.role.other_person': { en: 'person to be added', hi: 'जोड़े जाने वाला व्यक्ति' },
  // translator: check
  'vakalatnama.place': { en: 'Place', hi: 'स्थान' },
  // translator: check
  'vakalatnama.date': { en: 'Date', hi: 'दिनांक' },
  // translator: check
  'vakalatnama.powers_legend': { en: 'Extra powers (off unless you tick them)', hi: 'अतिरिक्त अधिकार (चिह्नित करने पर ही लागू)' },
  // translator: check
  'vakalatnama.settle': { en: 'Settle, compromise or withdraw the case', hi: 'मामले में समझौता करना, राजीनामा करना या मामला वापस लेना' },
  // translator: check
  'vakalatnama.settle_hint': {
    en: "Take the client's clear instructions before you use this power.",
    hi: 'इस अधिकार का उपयोग करने से पहले मुवक्किल के स्पष्ट निर्देश लें।',
  },
  // translator: check
  'vakalatnama.money': { en: 'Receive money for the client', hi: 'मुवक्किल के लिए राशि प्राप्त करना' },
  // translator: check
  'vakalatnama.witness': { en: 'Add a line for a witness', hi: 'साक्षी के लिए एक पंक्ति जोड़ें' },
  // translator: check
  'vakalatnama.stamps': {
    en: "Check the court fee, the advocates' welfare stamp and any roll number your court asks for. Arzi does not add them.",
    hi: 'न्यायालय शुल्क, अधिवक्ता कल्याण टिकट और आपके न्यायालय द्वारा माँगी गई रोल संख्या जाँच लें। Arzi इन्हें नहीं जोड़ता।',
  },
  // translator: check
  'vakalatnama.gaps': { en: 'These will print as a blank line: {list}.', hi: 'ये हाथ से भरने के लिए खाली रेखा के रूप में छपेंगे: {list}।' },
  // translator: check
  'vakalatnama.gap.court': { en: 'Court', hi: 'न्यायालय' },
  // translator: check
  'vakalatnama.gap.bench': { en: 'Bench', hi: 'न्यायपीठ' },
  // translator: check
  'vakalatnama.gap.case_number': { en: 'Case number', hi: 'मुकदमा संख्या' },
  // translator: check
  'vakalatnama.gap.clients': { en: 'Who signs', hi: 'कौन हस्ताक्षर करे' },
  // translator: check
  'vakalatnama.gap.advocates': { en: 'Advocates', hi: 'अधिवक्ता' },
  // translator: check
  'vakalatnama.gap.address': { en: 'Address for service', hi: 'तामील का पता' },
  // translator: check
  'vakalatnama.gap.mobile': { en: 'Mobile', hi: 'मोबाइल नंबर' },
  // translator: check
  'vakalatnama.gap.place': { en: 'Place', hi: 'स्थान' },
  // translator: check
  'vakalatnama.gap.date': { en: 'Date', hi: 'दिनांक' },
  // translator: check
  'vakalatnama.download': { en: 'Download the vakalatnama (Word)', hi: 'वकालतनामा डाउनलोड करें (Word)' },
  // translator: check
  'vakalatnama.downloaded': { en: 'Downloaded.', hi: 'डाउनलोड हो गया।' },
  // translator: check
  'vakalatnama.no_template': { en: 'Choose a court template for this draft first.', hi: 'इस मसौदे के लिए पहले न्यायालय का साँचा चुनें।' },
  // A party whose role was never chosen stops the download; the message names that party. Hindi waits for a check.
  // translator: check
  'vakalatnama.role_not_chosen': {
    en: 'Choose a role for {party} before downloading the vakalatnama.',
    hi: 'वकालतनामा डाउनलोड करने से पहले {party} के लिए भूमिका चुनें।',
  },
  // translator: check
  'vakalatnama.failed': { en: 'The file could not be made. Try again.', hi: 'फ़ाइल नहीं बन सकी। फिर से प्रयास करें।' },
  // The same sentence the ordinary export gives for a name that was never put back (messages.ts, messagesHi.ts).
  // translator: check
  'vakalatnama.hidden_name': {
    en: 'A masked name was never put back, so its token would print. Write the name out in that place, then export again.',
    hi: 'एक छिपाया गया नाम वापस नहीं रखा गया, इसलिए उसका संकेत छप जाएगा। उस स्थान पर नाम लिखें, फिर दोबारा निर्यात करें।',
  },
  // translator: check
  'vakalatnama.client_kind': { en: 'This client', hi: 'यह मुवक्किल' },
  // translator: check
  'vakalatnama.kind.adult': { en: 'Adult (signs personally)', hi: 'वयस्क (स्वयं हस्ताक्षर करेंगे)' },
  // translator: check
  'vakalatnama.kind.minor': { en: 'Minor or needs a guardian', hi: 'नाबालिग या अभिभावक की आवश्यकता' },
  // translator: check
  'vakalatnama.kind.not_answered': { en: 'Not answered', hi: 'उत्तर नहीं दिया' },
  // translator: check
  'vakalatnama.client_unanswered_gap': {
    en: '{name}: say whether this client is an adult, or a minor who needs a guardian. Until then the paper prints “through __________”.',
    hi: '{name}: बताएँ कि यह मुवक्किल वयस्क है या नाबालिग जिसे अभिभावक की आवश्यकता है। तब तक काग़ज़ पर “द्वारा __________” छपेगा।',
  },
  // translator: check
  'vakalatnama.client_age_conflict_gap': {
    en: '{name} is marked as an adult, but the age is under 18. Check which is right.',
    hi: '{name} को वयस्क चुना गया है, पर आयु 18 वर्ष से कम है। जाँचें कि कौन सा सही है।',
  },
  // translator: check
  'vakalatnama.close': { en: 'Close', hi: 'बंद करें' },
}
