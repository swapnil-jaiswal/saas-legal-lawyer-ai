// Document types on the screen: the words of each type in English and Hindi, for the screens that show a draft's type
// or a short label of it. Every key starts with "doctype.title." or "doctype.short." and ends with the type's id.
// The Hindi is the usual Hindi court word followed by the English term in brackets, as advocates use it. The printed
// document and the stored type id are not touched here: this table is only what the screen shows.
import type { UiCatalogue } from '../signaturesNext'

export const doctypeWords: UiCatalogue = {
  // Suggested follow-up documents and annexure for a draft (appeals: condonation when late, the impugned order).
  'doctype.suggestions.heading': { en: 'Suggested for this draft', hi: 'इस मसौदे के लिए सुझाव' },
  'doctype.suggestions.follow_up': { en: 'Follow-up document: {title}', hi: 'अनुवर्ती दस्तावेज़: {title}' },
  'doctype.suggestions.annexure': { en: 'Suggested annexure: {description}', hi: 'सुझाया गया संलग्नक: {description}' },
  // The headings of the document type list. A heading with no paper of its family in the list is left out.
  'doctype.group.petitions_and_suits': {
    en: 'Petitions and suits',
    // translator: check
    hi: 'याचिकाएँ और वाद',
  },
  'doctype.group.applications': {
    en: 'Applications',
    // translator: check
    hi: 'आवेदन',
  },
  'doctype.group.appeals': {
    en: 'Appeals',
    // translator: check
    hi: 'अपीलें',
  },
  'doctype.group.affidavits_and_replies': {
    en: 'Affidavits and replies',
    // translator: check
    hi: 'शपथपत्र और उत्तर',
  },
  'doctype.group.notices': {
    en: 'Notices',
    // translator: check
    hi: 'नोटिसें',
  },
  // The names of the document types, one per definition in packages/core/src/doctypes/.
  'doctype.title.petition': { en: 'Writ petition', hi: 'रिट याचिका (Writ petition)' },
  'doctype.title.stay': { en: 'Stay application', hi: 'स्थगन आवेदन (Stay application)' },
  'doctype.title.misc_application': { en: 'Miscellaneous application', hi: 'विविध आवेदन (Miscellaneous application)' },
  'doctype.title.condonation_application': {
    en: 'Condonation of delay',
    hi: 'विलंब की क्षमा (Condonation of delay)',
  },
  'doctype.title.early_hearing_application': {
    en: 'Early hearing application',
    hi: 'शीघ्र सुनवाई आवेदन (Early hearing application)',
  },
  'doctype.title.amendment_application': { en: 'Amendment application', hi: 'संशोधन आवेदन (Amendment application)' },
  'doctype.title.substitution_application': {
    en: 'Substitution application',
    hi: 'प्रतिस्थापन आवेदन (Substitution application)',
  },
  'doctype.title.interim_relief_application': {
    en: 'Interim relief application',
    hi: 'अंतरिम राहत आवेदन (Interim relief application)',
  },
  'doctype.title.injunction_application': {
    en: 'Application for temporary injunction',
    hi: 'अस्थायी निषेधाज्ञा आवेदन (Application for temporary injunction)',
  },
  // The printed Hindi title alone, without the screen's English gloss.
  'doctype.print_title.injunction_application': {
    en: 'Application for temporary injunction',
    hi: 'अस्थायी निषेधाज्ञा आवेदन', // translator: check
  },
  'doctype.title.notice_tpa_106': {
    en: 'Notice under section 106 of the Transfer of Property Act',
    hi: 'संपत्ति अंतरण अधिनियम की धारा 106 का नोटिस (Notice under section 106 of the Transfer of Property Act)',
  },
  'doctype.title.notice_ni_138': {
    en: 'Notice under section 138 of the Negotiable Instruments Act',
    hi: 'परक्राम्य लिखत अधिनियम की धारा 138 का नोटिस (Notice under section 138 of the Negotiable Instruments Act)',
  },
  'doctype.title.replication': {
    en: 'Replication to a written statement',
    hi: 'लिखित कथन का प्रत्युत्तर (Replication to a written statement)',
  },
  'doctype.title.rejoinder': {
    en: 'Rejoinder to a replication',
    hi: 'पुनः उत्तर (Rejoinder to a replication)',
  },
  // gf40: the printed paper title is EVIDENCE AFFIDAVIT (the catalogue's en names the title the paper prints).
  'doctype.title.evidence_affidavit': { en: 'EVIDENCE AFFIDAVIT', hi: 'साक्ष्य शपथपत्र (EVIDENCE AFFIDAVIT)' }, // translator: check
  'doctype.title.first_appeal': { en: 'First appeal', hi: 'प्रथम अपील (First appeal)' },
  'doctype.title.second_appeal': { en: 'Second appeal', hi: 'द्वितीय अपील (Second appeal)' },
  'doctype.title.fafo': { en: 'First appeal from order', hi: 'आदेश के विरुद्ध प्रथम अपील (First appeal from order)' },
  'doctype.title.special_appeal': { en: 'Special appeal', hi: 'विशेष अपील (Special appeal)' },
  'doctype.title.counter_affidavit': { en: 'Counter affidavit', hi: 'प्रति शपथपत्र (Counter affidavit)' },

  // The short labels a draft row shows beside its title.
  'doctype.short.petition': { en: 'Writ', hi: 'रिट (Writ)' },
  'doctype.short.stay': { en: 'Stay', hi: 'स्थगन (Stay)' },
  'doctype.short.misc_application': { en: 'Misc', hi: 'विविध (Misc)' },
  'doctype.short.condonation_application': { en: 'Condonation', hi: 'विलंब क्षमा (Condonation)' },
  'doctype.short.early_hearing_application': { en: 'Early hearing', hi: 'शीघ्र सुनवाई (Early hearing)' },
  'doctype.short.amendment_application': { en: 'Amendment', hi: 'संशोधन (Amendment)' },
  'doctype.short.substitution_application': { en: 'Substitution', hi: 'प्रतिस्थापन (Substitution)' },
  'doctype.short.interim_relief_application': {
    en: 'Interim relief',
    hi: 'अंतरिम राहत (Interim relief)',
  },
  'doctype.short.injunction_application': {
    en: 'Injunction',
    hi: 'निषेधाज्ञा (Injunction)',
  },
  'doctype.short.notice_tpa_106': { en: 'Legal', hi: 'लीगल नोटिस (Legal)' },
  'doctype.short.notice_ni_138': { en: 'Legal', hi: 'लीगल नोटिस (Legal)' },
  'doctype.short.replication': { en: 'Replication', hi: 'प्रत्युत्तर (Replication)' },
  'doctype.short.rejoinder': { en: 'Rejoinder', hi: 'पुनः उत्तर (Rejoinder)' },
  'doctype.short.evidence_affidavit': { en: 'Affidavit', hi: 'शपथपत्र (Affidavit)' },
  'doctype.short.first_appeal': { en: 'First appeal', hi: 'प्रथम अपील (First appeal)' },
  'doctype.short.second_appeal': { en: 'Second appeal', hi: 'द्वितीय अपील (Second appeal)' },
  'doctype.short.fafo': { en: 'FAFO', hi: 'आदेश अपील (FAFO)' },
  'doctype.short.special_appeal': { en: 'Special appeal', hi: 'विशेष अपील (Special appeal)' },
  'doctype.short.counter_affidavit': { en: 'Counter', hi: 'प्रति शपथपत्र (Counter)' },

  // The dates a document type asks for, by the field's own key (definition.dateFields[].label is the English one).
  'doctype.date.cheque_date': { en: 'Date on the cheque', hi: 'चेक की तिथि (Date on the cheque)' },
  'doctype.date.copy_applied_date': {
    en: 'Date the certified copy was applied for',
    hi: 'प्रमाणित प्रति के लिए आवेदन की तिथि (Date the certified copy was applied for)',
  },
  'doctype.date.copy_ready_date': {
    en: 'Date the certified copy was ready',
    hi: 'प्रमाणित प्रति तैयार होने की तिथि (Date the certified copy was ready)',
  },
  'doctype.date.death_date': { en: 'Date of death', hi: 'मृत्यु की तिथि (Date of death)' },
  'doctype.date.decree_date': { en: 'Date of the decree', hi: 'डिक्री की तिथि (Date of the decree)' },
  'doctype.date.filing_date': { en: 'Date of filing', hi: 'दाख़िले की तिथि (Date of filing)' },
  'doctype.date.knowledge_date': { en: 'Date of knowledge', hi: 'जानकारी की तिथि (Date of knowledge)' },
  'doctype.date.notice_date': { en: 'Date of the notice', hi: 'नोटिस की तिथि (Date of the notice)' },
  'doctype.date.order_date': { en: 'Date of the order', hi: 'आदेश की तिथि (Date of the order)' },
  'doctype.date.presentation_date': {
    en: 'Date the cheque was presented',
    hi: 'चेक प्रस्तुत करने की तिथि (Date the cheque was presented)',
  },
  'doctype.date.reply_served_date': {
    en: 'Date the reply was served',
    hi: 'जवाब तामील होने की तिथि (Date the reply was served)',
  },
  'doctype.date.return_memo_date': {
    en: "Date of the bank's return memo",
    // translator: check
    hi: 'बैंक के वापसी मेमो की तिथि (Date of the bank’s return memo)',
  },
  'doctype.date.tenancy_start_date': {
    en: 'Date the tenancy began',
    hi: 'किरायेदारी शुरू होने की तिथि (Date the tenancy began)',
  },

  // The typed particulars of an appeal (definition.fields[].label is the English one) and the panel that asks for them.
  'doctype.appeal_particulars.heading': { en: 'Appeal particulars', hi: 'अपील के विवरण (Appeal particulars)' },
  'doctype.appeal_particulars.required': { en: 'Required', hi: 'आवश्यक' },

  // The questions a document type asks, by the question's own key and by the type and key where two types share a key
  // with different words. The English is the definition's own label.
  'doctype.questions_heading': { en: 'Questions this document type asks', hi: 'इस दस्तावेज़ के प्रकार के प्रश्न' },
  'doctype.more_details': { en: 'More details', hi: 'अधिक विवरण (More details)' }, // translator: check
  'doctype.question.required': { en: 'Required', hi: 'आवश्यक' },
  'doctype.answer.yes': { en: 'Yes', hi: 'हाँ' },
  'doctype.answer.no': { en: 'No', hi: 'नहीं' },
  'doctype.answer.clear': { en: 'Clear answer', hi: 'उत्तर हटाएँ' }, // translator: check
  // Answers the draft already holds for a question (a confirmed fact, the order read in or the case details).
  // translator: check
  'doctype.answer.from_facts': { en: 'From your facts', hi: 'आपके तथ्यों से (From your facts)' },
  // translator: check
  'doctype.answer.from_case_details': { en: 'From the case details', hi: 'केस विवरण से (From the case details)' },
  // translator: check
  'doctype.answer.from_order': { en: 'From the order', hi: 'आदेश से (From the order)' },
  // translator: check
  'doctype.answer.from_answer': { en: 'From your answer', hi: 'आपके उत्तर से (From your answer)' },
  // translator: check
  'doctype.answer.likely': {
    en: 'Likely answer: {answer}',
    hi: 'संभावित उत्तर: {answer} (Likely answer)',
  },
  // translator: check
  'doctype.answer.use_offer': { en: 'Use this answer', hi: 'यह उत्तर लें (Use this answer)' },
  'doctype.question.territorial_jurisdiction': {
    en: 'Territorial jurisdiction',
    hi: 'क्षेत्रीय अधिकारिता (Territorial jurisdiction)',
  },
  // translator: check
  'doctype.question.maintainability_alternative_remedy': {
    en: 'Maintainability and alternative remedy',
    hi: 'ग्राह्यता और वैकल्पिक उपचार (Maintainability and alternative remedy)',
  },
  // translator: check
  'doctype.question.delay': { en: 'Delay', hi: 'देरी (Delay)' },
  // translator: check
  'doctype.question.replication.delay': {
    en: 'Is this reply being filed late? If so, why?',
    hi: 'क्या यह जवाब देर से दाख़िल हो रहा है? यदि हाँ, तो क्यों?',
  },
  // translator: check
  'doctype.question.rejoinder.delay': {
    en: 'Is this reply being filed late? If so, why?',
    hi: 'क्या यह जवाब देर से दाख़िल हो रहा है? यदि हाँ, तो क्यों?',
  },
  // translator: check
  'doctype.question.replication.new_facts': {
    en: 'Which new facts in the reply must be answered?',
    hi: 'जवाब में किन नए तथ्यों का उत्तर देना है?',
  },
  // translator: check
  'doctype.question.rejoinder.new_facts': {
    en: 'Which new facts in the reply must be answered?',
    hi: 'जवाब में किन नए तथ्यों का उत्तर देना है?',
  },
  // translator: check
  'doctype.question.replication.leave_of_court': {
    en: 'Has the court allowed this paper? Give the order and its date.',
    hi: 'क्या न्यायालय ने इस आलेख की अनुमति दी है? आदेश और उसकी तिथि लिखें।',
  },
  // translator: check
  'doctype.question.rejoinder.leave_of_court': {
    en: 'Has the court allowed this paper? Give the order and its date.',
    hi: 'क्या न्यायालय ने इस आलेख की अनुमति दी है? आदेश और उसकी तिथि लिखें।',
  },
  // translator: check
  'doctype.guidance.replication.new_facts': {
    en: 'Explain or deny them. Do not start a new case here.',
    hi: 'उन्हें समझाएँ या नकारें। यहाँ नया मुकदमा शुरू न करें।',
  },
  // translator: check
  'doctype.guidance.rejoinder.new_facts': {
    en: 'Explain or deny them. Do not start a new case here.',
    hi: 'उन्हें समझाएँ या नकारें। यहाँ नया मुकदमा शुरू न करें।',
  },
  // translator: check
  'doctype.guidance.replication.leave_of_court': {
    en: "The court's leave is needed, except to answer a set-off or counter-claim.",
    hi: 'सम-दावा (set-off) या प्रति-दावे (counter-claim) का उत्तर देने के अतिरिक्त न्यायालय की अनुमति आवश्यक है।',
  },
  // translator: check
  'doctype.guidance.rejoinder.leave_of_court': {
    en: "The court's leave is needed, except to answer a set-off or counter-claim.",
    hi: 'सम-दावा (set-off) या प्रति-दावे (counter-claim) का उत्तर देने के अतिरिक्त न्यायालय की अनुमति आवश्यक है।',
  },
  // translator: check
  'doctype.question.earlier_proceedings': {
    en: 'Earlier proceedings',
    hi: 'पूर्व कार्यवाहियाँ (Earlier proceedings)',
  },
  'doctype.question.necessary_parties': { en: 'Necessary parties', hi: 'आवश्यक पक्षकार (Necessary parties)' },
  'doctype.question.urgency': { en: 'Urgency', hi: 'तात्कालिकता (Urgency)' },
  'doctype.question.deponent_authority': { en: "Deponent's authority", hi: 'शपथकर्ता का अधिकार (Deponent\'s authority)' },
  'doctype.question.proposed_amendment': {
    en: 'What change is proposed to the filing?',
    hi: 'दाख़िले में क्या बदलाव प्रस्तावित है? (What change is proposed to the filing?)',
  },
  'doctype.question.deceased_party': {
    en: 'Which party has died?',
    hi: 'कौन सा पक्षकार मृत्यु को प्राप्त हुआ है? (Which party has died?)',
  },
  'doctype.question.legal_representatives': {
    en: 'Who should take the place of that party?',
    hi: 'उस पक्षकार का स्थान कौन ले? (Who should take the place of that party?)',
  },
  // translator: check
  'doctype.question.setting_aside_abatement': {
    en: 'Is setting aside of abatement also sought?',
    hi: 'क्या अभिहिति (abatement) को अपास्त करना भी माँगा गया है? (Is setting aside of abatement also sought?)',
  },
  // translator: check
  'doctype.guidance.first_appeal.decree_under_appeal': {
    en: 'The Word file does not print this answer. Write the decree and its date in the Facts section.',
    hi: 'Word फ़ाइल यह उत्तर नहीं छापती। डिक्री और उसकी तिथि तथ्य अनुभाग में लिखें।',
  },
  // translator: check
  'doctype.guidance.second_appeal.decree_under_appeal': {
    en: 'The Word file does not print this answer. Write the decree and its date in the Facts section.',
    hi: 'Word फ़ाइल यह उत्तर नहीं छापती। डिक्री और उसकी तिथि तथ्य अनुभाग में लिखें।',
  },
  // translator: check
  'doctype.guidance.fafo.order_under_appeal': {
    en: 'The Word file does not print this answer. Write the order and its date in the Facts section.',
    hi: 'Word फ़ाइल यह उत्तर नहीं छापती। आदेश और उसकी तिथि तथ्य अनुभाग में लिखें।',
  },
  // translator: check
  'doctype.guidance.special_appeal.order_under_appeal': {
    en: 'The Word file does not print this answer. Write the order and its date in the Facts section.',
    hi: 'Word फ़ाइल यह उत्तर नहीं छापती। आदेश और उसकी तिथि तथ्य अनुभाग में लिखें।',
  },
  // translator: check
  'doctype.question.decree_under_appeal': {
    en: 'Which decree is under appeal?',
    hi: 'किस डिक्री (decree) के विरुद्ध अपील है? (Which decree is under appeal?)',
  },
  'doctype.question.order_under_appeal': {
    en: 'Which order is under appeal?',
    hi: 'किस आदेश के विरुद्ध अपील है? (Which order is under appeal?)',
  },
  'doctype.question.questions_of_law': {
    en: 'Which questions of law arise for decision?',
    hi: 'निर्णय के लिए कौन से विधि-प्रश्न उठते हैं? (Which questions of law arise for decision?)',
  },
  'doctype.question.sender_label': {
    en: "The sender's label",
    hi: 'भेजने वाले का लेबल (The sender\'s label)',
  },
  'doctype.guidance.notice_tpa_106.sender_label': {
    en: 'What the notice calls the sender, for example Landlord or Lessor.',
    hi: 'नोटिस में भेजने वाले को क्या कहा जाए, जैसे Landlord या Lessor। (What the notice calls the sender, for example Landlord or Lessor.)',
  },
  'doctype.guidance.notice_tpa_106.notice_mode': {
    en: 'Check which tenancy law applies to this property before you send the notice.',
    hi: 'नोटिस भेजने से पहले जाँच लें कि इस संपत्ति पर कौन सा किरायेदारी कानून लागू होता है। (Check which tenancy law applies to this property before you send the notice.)', // translator: check
  },
  'doctype.guidance.notice_ni_138.sender_label': {
    en: 'What the notice calls the sender, for example Payee or Holder in due course.',
    hi: 'नोटिस में भेजने वाले को क्या कहा जाए, जैसे Payee या Holder in due course। (What the notice calls the sender, for example Payee or Holder in due course.)',
  },
  'doctype.question.notice_mode': {
    en: 'How the notice is sent',
    hi: 'नोटिस कैसे भेजा गया (How the notice is sent)',
  },
  'doctype.question.notice_address': {
    en: 'The address the notice goes to',
    hi: 'जिस पते पर नोटिस भेजा गया (The address the notice goes to)',
  },
  'doctype.question.cheque_particulars': {
    en: 'The particulars of the cheque',
    hi: 'चेक का विवरण (The particulars of the cheque)',
  },
  'doctype.question.cheque_number': {
    en: 'The cheque number',
    hi: 'चेक नंबर (The cheque number)',
  }, // translator: check
  'doctype.question.cheque_bank': {
    en: 'The bank the cheque is drawn on',
    hi: 'जिस बैंक का चेक है (The bank the cheque is drawn on)',
  }, // translator: check
  'doctype.question.cheque_branch': {
    en: 'The branch of the bank',
    hi: 'बैंक की शाखा (The branch of the bank)',
  }, // translator: check
  // translator: check
  'doctype.question.cheque_amount': {
    en: 'The amount of the cheque',
    hi: 'चेक की राशि',
  },
  // translator: check
  'doctype.guidance.notice_ni_138.cheque_amount': {
    en: 'The figure written on the cheque.',
    hi: 'चेक पर लिखी हुई राशि।',
  },
  // translator: check
  'doctype.question.demand_amount': {
    en: 'The amount demanded in the notice',
    hi: 'नोटिस में माँगी गई राशि',
  },
  // translator: check
  'doctype.guidance.notice_ni_138.demand_amount': {
    en: 'Demand exactly the cheque amount. State interest or costs apart from it. The notice asks the drawer to pay within 15 days of receiving it.',
    hi: 'ठीक चेक की राशि की माँग करें। ब्याज या खर्च उससे अलग लिखें। माँग नोटिस चेक जारी करने वाले से कहता है कि वह इसे प्राप्त करने के 15 दिन के भीतर भुगतान करे।',
  },
  'doctype.question.return_reason': {
    en: 'Why the cheque was returned',
    hi: 'चेक किस कारण वापस हुआ (Why the cheque was returned)',
  }, // translator: check
  'doctype.guidance.notice_ni_138.return_reason': {
    en: 'The reason the bank gave, for example Funds insufficient.',
    hi: 'बैंक ने जो कारण दिया, जैसे कोष अपर्याप्त (Funds insufficient)।',
  }, // translator: check
  'doctype.question.deponent_knowledge': {
    en: 'How the deponent knows the facts',
    hi: 'शपथकर्ता को तथ्यों का ज्ञान कैसे है (How the deponent knows the facts)',
  },
  'doctype.question.reply_being_answered': {
    en: 'Which reply this answers',
    hi: 'यह किस उत्तर का जवाब है (Which reply this answers)',
  },
  'doctype.question.main_case': {
    en: 'In which pending case is this application filed?',
    hi: 'यह आवेदन किस लंबित वाद में दायर है? (In which pending case is this application filed?)',
  },
  'doctype.question.interim_relief': {
    en: 'What interim relief is sought?',
    hi: 'कौन सी अंतरिम राहत माँगी गई है? (What interim relief is sought?)',
  },
  'doctype.question.injunction_application.court': {
    en: 'Court',
    hi: 'न्यायालय (Court)',
  },
  'doctype.court.choose': {
    en: 'Choose a court',
    hi: 'न्यायालय चुनें', // translator: check
  },
  'doctype.court.other': {
    en: 'Other court, as typed',
    hi: 'अन्य न्यायालय, जैसा लिखा हो', // translator: check
  },
  'doctype.court_place': {
    en: 'Place or district',
    hi: 'स्थान या ज़िला', // translator: check
  },
  'doctype.court_number': {
    en: 'Court number',
    hi: 'कोर्ट नंबर', // translator: check
  },
  'doctype.court_number_needs_court': {
    en: 'Choose a court to add a court number',
    hi: 'कोर्ट नंबर जोड़ने के लिए न्यायालय चुनें', // translator: check
  },
  'doctype.question.injunction_application.suit_number': {
    en: 'Suit number and date of filing',
    hi: 'वाद संख्या और दाख़िले की तिथि (Suit number and date of filing)',
  },
  // gf40: the evidence affidavit asks its own court and suit number, as the injunction application does.
  // translator: check
  'doctype.question.evidence_affidavit.court': {
    en: 'Court',
    hi: 'न्यायालय (Court)',
  },
  // translator: check
  'doctype.question.evidence_affidavit.suit_number': {
    en: 'Suit number and date of filing',
    hi: 'वाद संख्या और दाख़िले की तिथि (Suit number and date of filing)',
  },
  'doctype.guidance.injunction_application.filed_under': {
    en: 'Section 151 is optional; it asks the court to use its inherent power.',
    hi: 'धारा 151 वैकल्पिक है; यह न्यायालय से अपनी अंतर्निहित शक्ति का प्रयोग करने को कहती है। (Section 151 is optional; it asks the court to use its inherent power.)',
  },
  'doctype.question.subject_matter': {
    en: 'What is the property or subject matter?',
    hi: 'संपत्ति या विषय-वस्तु क्या है? (What is the property or subject matter?)',
  },
  'doctype.question.act_restrained': {
    en: 'What act is to be restrained?',
    hi: 'किस कार्य पर रोक माँगी गई है? (What act is to be restrained?)',
  },
  // translator: check
  'doctype.question.ex_parte_ad_interim': {
    en: 'Is an ex parte ad interim order sought?',
    hi: 'क्या एकपक्षीय अंतरिम आदेश माँगा गया है? (Is an ex parte ad interim order sought?)',
  },
  // translator: check
  'doctype.question.ex_parte_reasons': {
    en: 'Reasons for not giving notice before seeking an ex parte order',
    hi: 'एकपक्षीय आदेश माँगने से पहले नोटिस न देने के कारण (Reasons for not giving notice before seeking an ex parte order)',
  },
  // translator: check
  'doctype.question.injunction_application.urgency': {
    en: 'Why is the injunction urgent?',
    hi: 'निषेधाज्ञा क्यों तात्कालिक है? (Why is the injunction urgent?)',
  },
  // translator: check
  'doctype.guidance.injunction_application.ex_parte_ad_interim': {
    en: 'If an ex parte order is sought, state the reasons for not giving notice first (the proviso to Rule 3).',
    hi: 'यदि एकपक्षीय आदेश माँगा गया है, तो पहले नोटिस न देने के कारण लिखें (नियम 3 का परंतुक)। (If an ex parte order is sought, state the reasons for not giving notice first (the proviso to Rule 3).)',
  },
  // Questions whose label differs from another type sharing the same key.
  'doctype.question.first_appeal.earlier_proceedings': {
    en: 'Are there earlier proceedings between the parties?',
    hi: 'क्या पक्षकारों के बीच पूर्व कार्यवाही हुई है? (Are there earlier proceedings between the parties?)',
  },
  'doctype.question.second_appeal.earlier_proceedings': {
    en: 'Are there earlier proceedings between the parties?',
    hi: 'क्या पक्षकारों के बीच पूर्व कार्यवाही हुई है? (Are there earlier proceedings between the parties?)',
  },
  'doctype.question.fafo.earlier_proceedings': {
    en: 'Are there earlier proceedings between the parties?',
    hi: 'क्या पक्षकारों के बीच पूर्व कार्यवाही हुई है? (Are there earlier proceedings between the parties?)',
  },
  'doctype.question.special_appeal.earlier_proceedings': {
    en: 'Are there earlier proceedings between the parties?',
    hi: 'क्या पक्षकारों के बीच पूर्व कार्यवाही हुई है? (Are there earlier proceedings between the parties?)',
  },
  'doctype.question.condonation_application.delay': {
    en: 'What has held up the filing?',
    hi: 'दाख़िला किस कारण से रुका रहा? (What has held up the filing?)',
  },
  'doctype.question.early_hearing_application.urgency': {
    en: 'Why should the hearing be brought forward?',
    hi: 'सुनवाई पहले क्यों मँगाई जानी चाहिए? (Why should the hearing be brought forward?)',
  },
  'doctype.question.interim_relief_application.urgency': {
    en: 'Why is the interim relief urgent?',
    hi: 'अंतरिम राहत क्यों तात्कालिक है? (Why is the interim relief urgent?)',
  },
  'doctype.question.counter_affidavit.reply_being_answered': {
    en: 'Which writ petition this answers',
    hi: 'यह किस रिट याचिका का जवाब है (Which writ petition this answers)',
  },
  'doctype.question.counter_affidavit.deponent_authority': {
    en: 'Whether the deponent is the respondent or an officer authorised by the respondent',
    hi: 'क्या शपथकर्ता प्रतिवादी है या प्रतिवादी द्वारा अधिकृत अधिकारी है (Whether the deponent is the respondent or an officer authorised by the respondent)',
  },

  // A title the document takes when a yes/no answer selects it.
  'doctype.title_variant.substitution_application.setting_aside_abatement.yes': {
    en: 'Application for substitution and for setting aside abatement',
    hi: 'प्रतिस्थापन और अभिहिति (abatement) को अपास्त करने का आवेदन (Application for substitution and for setting aside abatement)',
  },
  // The questions and typed particulars added with the December lawyer changes. The definition keeps the English
  // label for the draft and the register; the screen reads these lines in the reader's language.
  'doctype.question.filed_under': {
    en: 'Filed under (section, order or rule, and the Act)',
    hi: 'किस धारा, आदेश या नियम और अधिनियम के अंतर्गत दायर',
  },
  'doctype.question.appeal_late': {
    en: 'Is the appeal filed after the limitation period?',
    hi: 'क्या अपील परिसीमा अवधि के बाद दायर की गई है?',
  },
  'doctype.field.court_fee': {
    en: 'Court fee paid on the memo of appeal',
    hi: 'अपील के ज्ञापन पर दिया गया न्यायालय शुल्क',
  },
  'doctype.field.valuation': {
    en: 'Valuation of the appeal',
    hi: 'अपील का मूल्यांकन',
  },
  'doctype.field.other_proceedings': {
    en: 'Declaration about other proceedings',
    hi: 'अन्य कार्यवाहियों के बारे में घोषणा',
  },
  'doctype.field.maintainability': {
    en: 'Maintainability of the appeal',
    hi: 'अपील की पोषणीयता',
  },
  // The one annexure an appeal suggests for its impugned decree or order.
  'doctype.annexure.impugned_decree': { en: 'Impugned decree', hi: 'आक्षेपित डिक्री' },
  'doctype.annexure.impugned_order': { en: 'Impugned order', hi: 'आक्षेपित आदेश' },
  'doctype.question.deceased_side': {
    en: "Which side was the deceased party on: the applicant's or the opposite party's?",
    hi: 'मृतक पक्षकार किस पक्ष का था: आवेदक का या प्रत्यर्थी का?',
  },
  'doctype.question.right_to_sue_survives': {
    en: 'Does the right to sue survive?',
    hi: 'क्या वाद का अधिकार बचता है?',
  },
  'doctype.question.abatement_reason': {
    en: 'What is the reason for the delay?',
    hi: 'विलंब का कारण क्या है?',
  },
  'doctype.guidance.substitution_application.filed_under': {
    en: 'Order XXII, Rule 3 if a plaintiff or petitioner died, Rule 4 if a defendant or respondent died; add Rule 9 to set aside the abatement and Rule 11 in an appeal',
    hi: 'आदेश 22, नियम 3 यदि वादी या आवेदक की मृत्यु हुई हो, नियम 4 यदि प्रतिवादी या प्रत्यर्थी की मृत्यु हुई हो; अभिहिति को अपास्त करने के लिए नियम 9 और अपील में नियम 11 जोड़ें',
  },
  'doctype.guidance.substitution_application.legal_representatives': {
    en: "Each one's name, relation to the deceased, age and address",
    hi: 'प्रत्येक का नाम, मृतक से संबंध, आयु और पता',
  },
}
