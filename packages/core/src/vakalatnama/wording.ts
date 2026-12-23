// LAWYER TO CONFIRM. The printed words of the vakalatnama, in one place so that an answer changes one line. They were
// written for Arzi from the common parts of published forms (appointment, powers, acceptance, address for service); no
// court's own form is copied. {me}, {my} and {I} follow the number of clients who sign.
export interface VakalatnamaWording {
  heading: string
  /** {who} the clients, {side} their side in the case, {advocates} the advocates. */
  appointOne: string
  appointMany: string
  /** The same sentence for a notice, which is not filed in a case. */
  appointNoticeOne: string
  appointNoticeMany: string
  through: string
  /** The side of a person who asks to be added to the case. */
  joiningOne: string
  joiningMany: string
  powers: readonly string[]
  settle: string
  money: string
  closingOne: string
  closingMany: string
  /** {place} and {date}. */
  signedAt: string
  clientSigns: string
  witness: string
  accepted: string
  advocateSigns: string
  address: string
  mobile: string
  email: string
  and: string
}

export const VAKALATNAMA_WORDING: Readonly<Record<'en' | 'hi', VakalatnamaWording>> = {
  en: {
    heading: 'VAKALATNAMA',
    appointOne: 'I, {who}, {side} in the above case, appoint {advocates} as counsel to act for me in this case, and give authority to do the following on my behalf:',
    appointMany: 'We, {who}, {side} in the above case, appoint {advocates} as counsel to act for us in this case, and give authority to do the following on our behalf:',
    // translator: check
    appointNoticeOne: 'I, {who}, {side} in the above notice, appoint {advocates} as counsel to act for me in this notice, and give authority to do the following on my behalf:',
    // translator: check
    appointNoticeMany: 'We, {who}, {side} in the above notice, appoint {advocates} as counsel to act for us in this notice, and give authority to do the following on our behalf:',
    through: '{who}, through {signatory}',
    joiningOne: 'the person to be added as a party',
    joiningMany: 'the persons to be added as parties',
    powers: [
      'to appear, act and plead in this case, and in the applications, review and execution that arise from it in this Court;',
      'to sign and file the pleadings, applications and other papers that an advocate may sign, and to accept notices and copies;',
      'to deposit court fees and other sums, to inspect the record, and to apply for and take back copies and original documents;',
      'to engage another advocate to appear or assist in this case when needed;',
    ],
    settle: 'to settle, compromise or withdraw this case;',
    money: 'to receive money that becomes payable in this case and to give a receipt for it;',
    closingOne: 'I accept as my own every lawful act done under this vakalatnama.',
    closingMany: 'We accept as our own every lawful act done under this vakalatnama.',
    signedAt: 'Signed at {place} on {date}.',
    clientSigns: 'Signature of the client',
    witness: 'Signed in my presence (name, address and signature of the witness)',
    accepted: 'Accepted',
    advocateSigns: 'Signature of the advocate, with date',
    address: 'Address for service',
    mobile: 'Mobile',
    email: 'E-mail',
    and: ' and ',
  },
  hi: {
    heading: 'वकालतनामा',
    appointOne: 'मैं, {who}, उपर्युक्त मामले में {side}, इस मामले में {advocates} को अपना अधिवक्ता नियुक्त करता/करती हूँ और अपनी ओर से निम्नलिखित कार्य करने का अधिकार देता/देती हूँ:',
    appointMany: 'हम, {who}, उपर्युक्त मामले में {side}, इस मामले में {advocates} को अपना अधिवक्ता नियुक्त करते हैं और अपनी ओर से निम्नलिखित कार्य करने का अधिकार देते हैं:',
    // translator: check
    appointNoticeOne: 'मैं, {who}, उपर्युक्त नोटिस में {side}, इस नोटिस में {advocates} को अपना अधिवक्ता नियुक्त करता/करती हूँ और अपनी ओर से निम्नलिखित कार्य करने का अधिकार देता/देती हूँ:',
    // translator: check
    appointNoticeMany: 'हम, {who}, उपर्युक्त नोटिस में {side}, इस नोटिस में {advocates} को अपना अधिवक्ता नियुक्त करते हैं और अपनी ओर से निम्नलिखित कार्य करने का अधिकार देते हैं:',
    through: '{who}, द्वारा {signatory}',
    // translator: check
    joiningOne: 'पक्षकार के रूप में जोड़े जाने वाले व्यक्ति',
    // translator: check
    joiningMany: 'पक्षकारों के रूप में जोड़े जाने वाले व्यक्ति',
    powers: [
      'इस मामले में तथा इससे उत्पन्न होने वाले आवेदनों, पुनर्विलोकन और निष्पादन में इस न्यायालय में उपस्थित होना, कार्यवाही करना और बहस करना;',
      'वे अभिवचन, आवेदन और अन्य काग़ज़ात हस्ताक्षरित तथा दाखिल करना जिन पर अधिवक्ता हस्ताक्षर कर सकता है, और नोटिस तथा प्रतियाँ स्वीकार करना;',
      'न्यायालय शुल्क और अन्य राशि जमा करना, अभिलेख का निरीक्षण करना, और प्रतियों तथा मूल दस्तावेज़ों के लिए आवेदन करना और उन्हें वापस लेना;',
      'आवश्यक होने पर इस मामले में उपस्थित होने या सहायता के लिए किसी अन्य अधिवक्ता को नियुक्त करना;',
    ],
    settle: 'इस मामले में समझौता करना या इसे वापस लेना;',
    money: 'इस मामले में देय होने वाली राशि प्राप्त करना और उसकी रसीद देना;',
    closingOne: 'इस वकालतनामे के अधीन अधिवक्ता द्वारा किया गया प्रत्येक विधिसम्मत कार्य मुझे अपने कार्य के रूप में स्वीकार है।',
    closingMany: 'इस वकालतनामे के अधीन अधिवक्ता द्वारा किया गया प्रत्येक विधिसम्मत कार्य हमें अपने कार्य के रूप में स्वीकार है।',
    signedAt: 'स्थान {place} पर दिनांक {date} को हस्ताक्षरित।',
    clientSigns: 'मुवक्किल के हस्ताक्षर',
    witness: 'मेरी उपस्थिति में हस्ताक्षरित (साक्षी का नाम, पता और हस्ताक्षर)',
    accepted: 'स्वीकृत',
    advocateSigns: 'अधिवक्ता के हस्ताक्षर, दिनांक सहित',
    address: 'तामील का पता',
    mobile: 'मोबाइल',
    email: 'ई-मेल',
    and: ' और ',
  },
}

// The Hindi word of a document type's own side label for the vakalatnama, so the cause title and the sentence use
// one word. A label absent here falls back to the role's Hindi word. Translator: check.
// translator: check
export const VAKALATNAMA_HINDI_SIDES: Readonly<Record<string, string>> = {
  Petitioner: 'याचिकाकर्ता',
  Respondent: 'प्रतिवादी',
  'Proforma respondent': 'प्रपत्र प्रतिवादी',
  Appellant: 'अपीलार्थी',
  Applicant: 'आवेदक',
  'Opposite party': 'प्रत्यर्थी',
  Plaintiff: 'वादी',
  Defendant: 'प्रतिवादी',
  Sender: 'याचिकाकर्ता',
  Addressee: 'प्रतिवादी',
}
