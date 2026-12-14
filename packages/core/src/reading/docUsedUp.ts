// FX5: a document that has used its own calls. Its refusal is its own reason code with its own words in English and
// Hindi, so a screen can tell "the reading of this document is complete" from "your allowance for this month is
// used". A used-up month and a finished document are two different things to the advocate: one waits for the month
// to start again, the other is answered by reading a new copy of the document.
//
// The code is what the relay's document ledger answers (ledgerDoc.ts). The words are what the advocate reads; both
// languages stand beside the code so no screen can fall back on the words of a spent month.
// Nothing here decides anything and nothing here is sent: local words only.

/** The reason code of a read refused because this document's own calls are used up. */
export const DOCUMENT_USED_UP = 'document_used_up' as const

/** Its words, in the two languages of the app. */
export const DOCUMENT_USED_UP_WORDS = {
  en: 'The reading of this document is complete: its parts, their join and its follow-up questions are used up. Read a new copy to read it again.',
  hi: 'इस दस्तावेज़ का पढ़ना पूरा हो चुका है: इसके हिस्से, उनका जोड़ और आगे के सवाल सब खर्च हो चुके हैं। फिर पढ़ने के लिए दस्तावेज़ की नई प्रति पढ़ें।',
} as const

/** True for the code above: a relay answer is read once, and a screen asks this instead of comparing strings. */
export const isDocumentUsedUp = (code: unknown): boolean => code === DOCUMENT_USED_UP
