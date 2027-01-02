// Parties and case details: the interface words of this area in English and Hindi. Every key starts with "parties.".
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const partiesWords: UiCatalogue = {
  // The party register. Every name and alias is masked before text goes to the AI model; the label the masker gives
  // a party is a token, not a word, so it is not in the catalogue.
  'parties.register.mask_note': {
    en: 'Party names and aliases in the register are masked before your text is sent to the AI model.',
    // translator: check
    hi: 'रजिस्टर में लिखे पक्षकारों के नाम और उपनाम एआई मॉडल को पाठ भेजने से पहले छिपा दिए जाते हैं।',
  },
  'parties.register.empty': { en: 'No parties yet', hi: 'अभी कोई पक्षकार नहीं है' },
  'parties.register.add': { en: 'Add party', hi: 'पक्षकार जोड़ें' },
  // Under names a reading found in the text: the person the advocate adds who is not one of them.
  // translator: check
  'parties.register.add_another': { en: 'Add another person', hi: 'एक और व्यक्ति जोड़ें' },
  'parties.register.name': { en: 'Name', hi: 'नाम' },
  'parties.register.aliases': { en: 'Aliases', hi: 'अन्य नाम' },
  'parties.register.role': { en: 'Role', hi: 'भूमिका' },
  'parties.register.description': { en: 'Description', hi: 'विवरण' },
  'parties.register.move_up': { en: 'Move up', hi: 'ऊपर ले जाएँ' },
  'parties.register.move_down': { en: 'Move down', hi: 'नीचे ले जाएँ' },
  'parties.register.remove': { en: 'Remove', hi: 'हटाएँ' },
  // Under the only petitioner row's name when the paper prints the earlier-petition sentence and the name may hold
  // several persons. It only asks; today's count stands preselected and no choice prints as today.
  // translator: check
  'parties.register.row_persons_question': { en: 'Is this one person or several?', hi: 'क्या यह एक व्यक्ति है या कई?' },
  'parties.register.row_persons_one': { en: 'One', hi: 'एक' },
  // translator: check
  'parties.register.row_persons_several': { en: 'Several', hi: 'कई' },

  // The role a party has. The value stored in the matter stays the code's own word in either language.
  'parties.role.petitioner': { en: 'Petitioner', hi: 'याचिकाकर्ता' },
  'parties.role.respondent': { en: 'Respondent', hi: 'प्रतिवादी' },
  'parties.role.proforma_respondent': { en: 'Proforma respondent', hi: 'प्रपत्र प्रतिवादी' },
  // translator: check
  'parties.role.proforma_defendant': { en: 'Proforma defendant', hi: 'प्रपत्र प्रतिवादी' },
  'parties.role.deponent': { en: 'Deponent', hi: 'शपथकर्ता' },
  'parties.role.other_person': { en: 'Other person', hi: 'अन्य व्यक्ति' },
  // The check before download for a paper whose first or second party is empty, and the question about a person
  // already filed as Other person. {side} is the paper's own side word, {name} the person's name.
  // translator: check
  'parties.side_missing.no_side': { en: 'No {side} is named yet', hi: 'अभी कोई {side} नहीं लिखा है' },
  // translator: check
  'parties.side_missing.ask_other': {
    en: '{name} is filed as Other person. Is this the {side}?',
    hi: '{name} अन्य व्यक्ति के रूप में दर्ज है। क्या यह {side} है?',
  },
  // The one-press answer to the question, and the button under a missing side that opens Add party with that role.
  // translator: check
  'parties.side_missing.yes_role': { en: 'Yes, {side}', hi: 'हाँ, {side}' },
  // translator: check
  'parties.side_missing.add_side': { en: 'Add a {side}', hi: '{side} जोड़ें' },
  // translator: check
  'parties.side_missing.add_side_an': { en: 'Add an {side}', hi: '{side} जोड़ें' },
  // The in-place role question beside a name found in the text: the role the facts suggest is offered first, the
  // paper's own roles next, and Someone else last. Nothing is filed until a role is pressed.
  // translator: check
  'parties.ask.name_role': { en: 'Role of {name}', hi: '{name} की भूमिका' },
  // translator: check
  'parties.ask.someone_else': { en: 'Someone else', hi: 'कोई और व्यक्ति' },
  // The printed side word of an appeal. It is not a register role, so it has no parties.role key of its own.
  'parties.side.appellant': { en: 'Appellant', hi: 'अपीलार्थी' },
  // The side words of the five general applications and suit papers. Not a register role: the stored role stays
  // petitioner or respondent; only the word shown changes.
  // translator: check
  'parties.side.applicant': { en: 'Applicant', hi: 'आवेदक' },
  // translator: check
  'parties.side.opposite_party': { en: 'Opposite party', hi: 'प्रत्यर्थी' },
  // The hint on the party sheet of the five general applications: whichever side they are on in the main case, the
  // party who files this application is the applicant.
  // translator: check
  'parties.application_side_hint': {
    en: 'The applicant is the one who files this application, whichever side they are on in the main case.',
    hi: 'आवेदक वही है जो यह आवेदन दाख़िल करता है, मुख्य मामले में वह चाहे किसी भी पक्ष पर हो।',
  },
  // The printed side words of a suit paper (injunction, replication, evidence affidavit).
  // translator: check
  'parties.side.plaintiff': { en: 'Plaintiff', hi: 'वादी' },
  // translator: check
  'parties.side.defendant': { en: 'Defendant', hi: 'प्रतिवादी' },
  // Shown in the party register of a notice only. Not a side word: a side word would also change what a Hindi paper prints.
  'parties.shown.sender': { en: 'Sender', hi: 'प्रेषक' },
  'parties.shown.addressee': { en: 'Addressee', hi: 'प्रेषिती' },
  // Screen word of a revision. Kept under parties.shown so a Hindi paper keeps the side word it prints today.
  // translator: check
  'parties.shown.revisionist': { en: 'Revisionist', hi: 'पुनरीक्षणकर्ता' },

  // The case details form: one label and one line of help for each detail.
  'parties.case.heading': { en: 'Case details', hi: 'मुकदमे का विवरण' },
  'parties.case.intro': {
    en: 'These values are printed on the file. They stay in this browser, and a field left empty prints as a line to fill in by hand.',
    hi: 'ये जानकारियाँ फ़ाइल पर छपती हैं। ये इसी ब्राउज़र में रहती हैं, और खाली छोड़ा गया खाना हाथ से भरने के लिए एक खाली पंक्ति के रूप में छपता है।',
  },
  'parties.case.court': { en: 'Court', hi: 'न्यायालय' },
  'parties.case.court_hint': {
    en: 'The court the file goes to, in the words the court uses.',
    hi: 'वह न्यायालय जहाँ फ़ाइल जाती है, उन्हीं शब्दों में जो न्यायालय खुद इस्तेमाल करता है।',
  },
  'parties.case.bench': { en: 'Bench', hi: 'न्यायपीठ' },
  'parties.case.bench_hint': {
    en: 'The bench, if the court sits in more than one.',
    hi: 'न्यायपीठ, अगर न्यायालय की एक से ज़्यादा पीठें हों।',
  },
  'parties.case.case_number': { en: 'Case number', hi: 'वाद संख्या' },
  'parties.case.case_number_hint': {
    en: 'The number on the file, if the registry has given one.',
    hi: 'फ़ाइल पर लिखी संख्या, अगर रजिस्ट्री ने कोई संख्या दी हो।',
  },
  'parties.case.advocate_name': { en: 'Advocate name', hi: 'अधिवक्ता का नाम' },
  'parties.case.advocate_name_hint': {
    en: 'Your name as it should appear on the file.',
    hi: 'आपका नाम जैसा वह फ़ाइल पर दिखना चाहिए।',
  },
  'parties.case.advocate_enrolment': { en: 'Advocate enrolment', hi: 'अधिवक्ता का नामांकन' },
  'parties.case.advocate_enrolment_hint': {
    en: 'Your enrolment number, as your certificate shows it.',
    hi: 'आपका नामांकन क्रमांक, जैसा आपका प्रमाणपत्र दिखाता है।',
  },
  'parties.case.counsel_for': { en: 'Counsel for', hi: 'किसकी ओर से' },
  'parties.case.counsel_for_hint': {
    en: 'The side you appear for, in your own words.',
    hi: 'जिस पक्ष की ओर से आप उपस्थित होते हैं, आपके अपने शब्दों में।',
  },
  'parties.case.deponent': { en: 'Deponent', hi: 'शपथकर्ता' },
  'parties.case.deponent_hint': {
    en: 'The person who signs the affidavit.',
    hi: 'जो व्यक्ति हलफ़नामे पर हस्ताक्षर करता है।',
  },
  'parties.case.application_number': { en: 'Stay application number', hi: 'स्थगन प्रार्थना-पत्र संख्या' },
  'parties.case.application_number_hint': {
    en: 'The number on the stay application, if the registry has given one.',
    hi: 'स्थगन प्रार्थना-पत्र की संख्या, यदि रजिस्ट्री ने दी हो।',
  },
  'parties.case.earlier': { en: 'Earlier petition on this cause', hi: 'इस वाद-कारण पर पूर्व याचिका' },
  'parties.case.earlier_hint': {
    en: 'Answered here, the file states it; left unanswered, the file states nothing.',
    hi: 'यहाँ उत्तर देने पर फ़ाइल में वही लिखा जाता है; उत्तर न देने पर फ़ाइल कुछ नहीं कहती।',
  },
  'parties.case.earlier_unanswered': { en: 'Not answered yet', hi: 'अभी उत्तर नहीं दिया' },
  'parties.case.earlier_none': { en: 'No earlier petition was filed', hi: 'पहले कोई याचिका दाख़िल नहीं हुई' },
  'parties.case.earlier_filed': { en: 'An earlier petition was filed', hi: 'पहले एक याचिका दाख़िल हुई थी' },
  'parties.case.earlier_print_question': { en: 'Print that no earlier petition was filed?', hi: 'क्या यह छापा जाए कि पहले कोई याचिका दाख़िल नहीं हुई?' }, // translator: check
  'parties.case.earlier_print_yes': { en: 'Yes, print it', hi: 'हाँ, यह छापें' }, // translator: check
  'parties.case.earlier_print_no': { en: 'No', hi: 'नहीं' },
  'parties.case.pending_print_question': { en: 'Print your answer about the pending case as the case number?', hi: 'क्या लंबित मामले में दिया गया आपका उत्तर वाद संख्या के रूप में छापा जाए?' }, // translator: check
  'parties.case.pending_print_yes': { en: 'Yes, print it', hi: 'हाँ, यह छापें' },
  'parties.case.pending_print_no': { en: 'No, leave it blank', hi: 'नहीं, खाली छोड़ें' }, // translator: check
  'parties.register.age': { en: 'Age', hi: 'आयु' },
  'parties.register.parentage': { en: 'Parentage (for example son of ...)', hi: 'माता-पिता का नाम (जैसे पुत्र श्री ...)' },
  'parties.register.address': { en: 'Address', hi: 'पता' },
  // The capacity a deponent signs in for another person, and the words the paper prints for that capacity.
  'parties.register.signing_as': { en: 'Signs as', hi: 'किस रूप में हस्ताक्षर करता है' }, // translator: check
  'parties.register.signing_as_none': { en: 'In own person', hi: 'स्वयं' }, // translator: check
  'parties.register.signing_as_guardian': { en: 'Guardian of a minor', hi: 'नाबालिग का संरक्षक' }, // translator: check
  'parties.register.signing_as_next_friend': { en: 'Next friend', hi: 'निकट मित्र' }, // translator: check
  'parties.register.signing_as_attorney': { en: 'Attorney (power of attorney)', hi: 'मुख्तार (अधिकारपत्र)' }, // translator: check
  'parties.register.signing_for': { en: 'Signs for (name)', hi: 'किसके लिए हस्ताक्षर करता है (नाम)' }, // translator: check
  'parties.register.signing_hint': {
    en: 'When the deponent signs for a minor, a person of unsound mind or under a power of attorney, the capacity prints in brackets beside the signature and in the affidavit.',
    hi: 'जब शपथकर्ता किसी नाबालिग, विकृतचित्त व्यक्ति या अधिकारपत्र के तहत हस्ताक्षर करता है, तो वह पद हस्ताक्षर के पास कोष्ठक में और शपथपत्र में छपता है।', // translator: check
  },
  'parties.capacity.guardian': { en: 'guardian of the minor', hi: 'नाबालिग का संरक्षक' }, // translator: check
  'parties.capacity.next_friend': { en: 'next friend', hi: 'निकट मित्र' }, // translator: check
  'parties.capacity.attorney': { en: 'attorney', hi: 'मुख्तार' }, // translator: check
  'parties.capacity.authority': {
    en: 'I, {deponent}, the deponent, state that I am duly authorised to sign this affidavit as {capacity}.',
    hi: 'मैं, {deponent}, शपथकर्ता, घोषणा करता/करती हूँ कि मैं {capacity} के रूप में इस शपथपत्र पर हस्ताक्षर करने के लिए विधिवत अधिकृत हूँ।', // translator: check
  },
  'parties.register.particulars_hint': {
    en: 'Description and address print under the party\'s name in the memo of parties, where the paper has one. Age, parentage and address print in the deponent\'s affidavit line.',
    hi: 'काग़ज़ में पक्षकारों का ज्ञापन हो तो विवरण और पता वहाँ पक्षकार के नाम के नीचे छपते हैं। आयु, माता-पिता का नाम और पता शपथकर्ता की शपथपत्र वाली पंक्ति में छपते हैं।',
  },
  // The same hint while the new papers are switched on: the vakalatnama prints parentage and address too. Say it
  // only then, since the paper is not offered while the switch is off.
  'parties.register.particulars_hint_new_papers': {
    en: 'Description and address print under the party\'s name in the memo of parties, where the paper has one. Age, parentage and address print in the deponent\'s affidavit line. Parentage and address also print in the vakalatnama.',
    hi: 'काग़ज़ में पक्षकारों का ज्ञापन हो तो विवरण और पता वहाँ पक्षकार के नाम के नीचे छपते हैं। आयु, माता-पिता का नाम और पता शपथकर्ता की शपथपत्र वाली पंक्ति में छपते हैं। माता-पिता का नाम और पता वकालतनामे में भी छपते हैं।',
  },
  'parties.case.place': { en: 'Place', hi: 'स्थान' },
  'parties.case.place_hint': { en: 'The place written above the signature.', hi: 'हस्ताक्षर के ऊपर लिखा गया स्थान।' },
  'parties.case.date': { en: 'Date', hi: 'दिनांक' },
  'parties.case.date_hint': {
    en: 'The date written above the signature, as you want it written.',
    hi: 'हस्ताक्षर के ऊपर लिखी गई तिथि, जैसे आप उसे लिखना चाहें।',
  },
}
