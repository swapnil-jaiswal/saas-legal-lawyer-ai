// The details of the facts the drafted facts do not say again: the interface words of this area, English and Hindi.
// Every key starts with "fact_details.". The list is calm and never blocks the download; the words say so.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const factDetailsWords: UiCatalogue = {
  // The heading and the reason it is shown.
  'fact_details.heading': {
    en: 'These details are in your facts but not in this draft',
    hi: 'ये विवरण आपके तथ्यों में हैं, पर इस मसौदे में नहीं',
  },
  'fact_details.intro': {
    en: 'The draft may say each of them again. Nothing on this page changes the draft by itself.',
    hi: 'मसौदा इनमें से हर विवरण फिर से लिख सकता है। इस पृष्ठ से अपने आप मसौदे में कुछ नहीं बदलता।',
  },

  // One line: where the detail comes from.
  'fact_details.from_fact': { en: 'From this fact: {text}', hi: 'इस तथ्य से: {text}' },
  'fact_details.from_notes': { en: 'From your notes', hi: 'आपके नोट्स से' },

  // What a detail is, so the line reads as a sentence.
  'fact_details.kind.date': { en: 'date', hi: 'तिथि' },
  'fact_details.kind.amount': { en: 'amount', hi: 'राशि' },
  'fact_details.kind.number': { en: 'number', hi: 'संख्या' },
  'fact_details.kind.place': { en: 'place', hi: 'स्थान' },
  'fact_details.kind.person': { en: 'person', hi: 'व्यक्ति' },

  // What the advocate may do: leave the detail out, or ask the Facts card to keep it (one sentence put into that
  // card's instruction box, nothing sent), or, for a detail whose fact is not yet confirmed, the way to that fact.
  'fact_details.leave_out': { en: 'Leave it out', hi: 'इसे छोड़ दें' },
  'fact_details.keep': { en: 'Keep it', hi: 'इसे रखें' },
  'fact_details.confirm_first': { en: 'Confirm this fact first', hi: 'पहले इस तथ्य की पुष्टि करें' }, // translator: check
  'fact_details.keep_instruction': {
    en: 'Keep the {kind} {detail} from my facts in this draft.',
    hi: 'मेरे तथ्यों में दिया {kind} {detail} इस मसौदे में रखें।', // translator: check
  },
  'fact_details.revise_hint': {
    en: 'To keep a detail, ask for a revision in the card below and name it in your instruction.',
    hi: 'कोई विवरण रखना हो तो नीचे के कार्ड में संशोधन माँगें और अपने निर्देश में उसे लिखें।',
  },
  'fact_details.left_out_one': { en: 'One detail is left out of this draft.', hi: 'एक विवरण इस मसौदे से छोड़ा गया है।' },
  'fact_details.left_out_many': {
    en: '{count} details are left out of this draft.', hi: '{count} विवरण इस मसौदे से छोड़े गए हैं।',
  },
  'fact_details.bring_back': { en: 'Show them again', hi: 'फिर दिखाएँ' },
  'fact_details.nothing_changed': {
    en: 'This check runs on this device. Your facts and names are never sent for it.',
    hi: 'यह जाँच इसी डिवाइस पर होती है। इसके लिए आपके तथ्य और नाम कहीं नहीं भेजे जाते।',
  },
}
