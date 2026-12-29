// The interface words of the calendar file (piece N2): one area, English and Hindi, every key starting with
// "calendar.". A date, a case reference and a party name are data and are never keys. Plain words: no dashes, " and"
// rather than ", and". The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const calendarWords: UiCatalogue = {
  // The panel and what it says about the file: it is made here, and no calendar is ever connected.
  'calendar.heading': { en: 'Calendar file', hi: 'कैलेंडर फ़ाइल' },
  'calendar.intro': {
    en: 'The calendar file is made in this browser and is not sent anywhere. The app does not connect to any calendar.',
    hi: 'कैलेंडर फ़ाइल इसी ब्राउज़र में बनती है और कहीं भेजी नहीं जाती। ऐप किसी कैलेंडर से नहीं जुड़ता।',
  },

  // What the file shows. The party names are off unless the advocate turns them on.
  'calendar.names_question': { en: 'What the file shows', hi: 'फ़ाइल में क्या दिखे' },
  'calendar.names_reference': { en: 'Only the case reference', hi: 'केवल मुक़दमे का संदर्भ' },
  'calendar.names_parties': {
    en: 'The case reference and the party names',
    hi: 'मुक़दमे का संदर्भ और पक्षकारों के नाम',
  },
  'calendar.names_note': {
    en: 'A calendar sits on a phone others may see, so the party names and the draft title are not written into the file unless you choose them.',
    hi: 'कैलेंडर ऐसे फ़ोन पर रहता है जिसे दूसरे भी देख सकते हैं, इसलिए आपके चुनने तक पक्षकारों के नाम और मसौदे का शीर्षक फ़ाइल में नहीं लिखे जाते।',
  },

  // The dates to save: one of them, or every coming date.
  'calendar.dates_question': { en: 'Dates to save', hi: 'सहेजने की तिथियाँ' },
  'calendar.untitled_draft': { en: 'Untitled draft', hi: 'बिना नाम का मसौदा' },
  'calendar.untitled_draft_number': {
    en: 'Untitled draft {number}',
    hi: 'बिना नाम का मसौदा {number}',
  },
  'calendar.kind.hearing': { en: 'hearing', hi: 'सुनवाई' },
  'calendar.kind.next_date': { en: 'next date', hi: 'अगली तिथि' },
  'calendar.kind.due_date': { en: 'due date', hi: 'देय तिथि' },

  // The press, and its answer.
  'calendar.save': { en: 'Save as a calendar file', hi: 'कैलेंडर फ़ाइल के रूप में सहेजें' },
  'calendar.saved': {
    en: 'The calendar file is saved. Opening it again updates the same dates and adds no second copy.',
    hi: 'कैलेंडर फ़ाइल सहेजी गई। इसे दोबारा खोलने पर वही तिथियाँ अद्यतन होती हैं और दूसरी प्रति नहीं जुड़ती।',
  },
  'calendar.choose_one': { en: 'Choose at least one date.', hi: 'कम से कम एक तिथि चुनें।' },
  'calendar.none': {
    en: 'There is no date to save yet. Add a hearing in the case diary, or a due date in the drafts list.',
    hi: 'अभी सहेजने के लिए कोई तिथि नहीं है। केस डायरी में सुनवाई जोड़ें, या मसौदों की सूची में देय तिथि लिखें।',
  },
  // The reminder: off unless the advocate ticks it, and never stored.
  'calendar.remind_day_before': {
    en: 'Remind me at 9 AM the day before',
    hi: 'एक दिन पहले सुबह 9 बजे याद दिलाएँ',
  },
}
