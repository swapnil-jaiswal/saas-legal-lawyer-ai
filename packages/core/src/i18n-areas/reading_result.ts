// Reading a document: the result. Every key starts with "reading_result.". Owner: piece S1-10-RESULTVIEW. Merged by
// the wiring piece. The Hindi text waits for a check by a native speaker.
// Two words are fixed by the browser test: 'reading_result.points' is 'Points' and 'reading_result.not_found' is
// 'Not found in the document'. A heading is named for every PointHeading the contract allows, plus one for a heading a
// damaged stored result may carry. Places are built from the 'reading_result.place.*' words and the ' and' word, so a
// screen never writes "page 4 and page 9" in English while another language needs its own order.
import type { UiCatalogue } from '../signaturesNext'

export const readingResultWords: UiCatalogue = {
  // The screen itself and the line that says what the note is.
  'reading_result.heading': { en: 'Reading result', hi: 'पढ़ने का नतीजा' },
  'reading_result.document': { en: 'Document', hi: 'दस्तावेज़' },
  'reading_result.ai_note': {
    en: 'An AI made working note. Check every point against the document before you rely on it.',
    hi: 'यह कृत्रिम बुद्धि से बनी कामचलाऊ टिप्पणी है। हर बिंदु को दस्तावेज़ से मिलाकर जाँच लें।',
  },

  // Pages that were not read, named at the top of every result. Two keys: a PDF names pages ("Pages 4 and 9 were not
  // read"), and a place list that mixes pages and paragraphs is named with the words the list itself carries.
  'reading_result.unread': { en: 'Pages {numbers} were not read', hi: 'पृष्ठ {numbers} नहीं पढ़े गए' },
  // One place alone is named in the singular.
  // translator: check
  'reading_result.unread_one_page': { en: 'Page {n} was not read', hi: 'पृष्ठ {n} नहीं पढ़ा गया' },
  // translator: check
  'reading_result.unread_one_para': { en: 'Paragraph {n} was not read', hi: 'अनुच्छेद {n} नहीं पढ़ा गया' },
  'reading_result.unread_places': { en: '{places} were not read', hi: '{places} नहीं पढ़े जा सके' },
  // One page, one place: a count of one reads in the singular.
  'reading_result.unread_one': { en: 'Page {numbers} was not read', hi: 'पृष्ठ {numbers} नहीं पढ़ा गया' },
  'reading_result.unread_places_one': { en: '{places} was not read', hi: '{places} नहीं पढ़ा जा सका' },
  // A result whose answer was cut at the output limit: its points are shown, with this one plain line.
  'reading_result.incomplete': {
    en: 'This result is not complete because the answer was cut off before its end.',
    hi: 'जवाब अपने अंत से पहले काट दिया गया था, इसलिए यह नतीजा पूरा नहीं है।',
  },
  // The hidden-name guard stopped the join: the parts read are shown, never joined, because a hidden name was still
  // readable in them. A guard stop is not a cut-off answer.
  // translator: to confirm
  'reading_result.join_held': {
    en: 'The parts read are shown below, but they were not joined into one answer because a hidden name was still readable in them.',
    hi: 'पढ़े गए भाग नीचे दिखाए गए हैं, पर उन्हें एक जवाब में नहीं जोड़ा गया क्योंकि उनमें छिपाया गया एक नाम अब भी पढ़ने योग्य था।',
  },
  // A page with a damaged Hindi letterhead beside sound English: the readable part was kept and the Hindi part left out.
  // translator: to confirm
  'reading_result.hindi_left_out': {
    en: 'On {places} a damaged Hindi part was left out; the readable text of the page was kept.',
    hi: '{places} पर खराब हिंदी वाला भाग छोड़ दिया गया; पृष्ठ का पढ़ने योग्य पाठ रखा गया है।',
  },

  // A place: one page, many pages, one paragraph, many paragraphs, and the word between the last two.
  'reading_result.place.page_one': { en: 'page {n}', hi: 'पृष्ठ {n}' },
  'reading_result.place.page_many': { en: 'pages {numbers}', hi: 'पृष्ठ {numbers}' },
  'reading_result.place.para_one': { en: 'para {n}', hi: 'अनुच्छेद {n}' },
  'reading_result.place.para_many': { en: 'paragraphs {numbers}', hi: 'अनुच्छेद {numbers}' },
  'reading_result.and': { en: 'and', hi: 'और' },

  // The two lists, kept apart: what the check found on the page, and what it did not find there.
  'reading_result.points': { en: 'Points', hi: 'बिंदु' },
  'reading_result.not_found': { en: 'Not found in the document', hi: 'दस्तावेज़ में नहीं मिले' },
  'reading_result.no_points': {
    en: 'No point was found in the pages that were read.',
    hi: 'जो पृष्ठ पढ़े गए उनमें कोई बिंदु नहीं मिला।',
  },
  'reading_result.nothing_found': {
    en: 'Nothing was found in the document.',
    hi: 'दस्तावेज़ में कुछ नहीं मिला।',
  },
  'reading_result.quote': { en: 'Quote', hi: 'उद्धरण' },
  // Decision 10: where a review point stands in the second paper, under the point's own place and quote.
  'reading_result.reference_place': { en: 'In the second paper: {places}', hi: 'दूसरे काग़ज़ में: {places}' },

  // Every heading a point can carry.
  'reading_result.heading.ratio': { en: 'Ratio for your point', hi: 'आपके बिंदु का निर्णायक आधार' },
  'reading_result.heading.facts': { en: 'Facts', hi: 'तथ्य' },
  'reading_result.heading.issues': { en: 'Issues', hi: 'विवाद के बिंदु' },
  'reading_result.heading.findings': { en: 'Findings', hi: 'निष्कर्ष' },
  'reading_result.heading.order': { en: 'Order', hi: 'आदेश' },
  'reading_result.heading.admitted': { en: 'Admitted', hi: 'स्वीकार किया गया' },
  'reading_result.heading.denied': { en: 'Denied', hi: 'इनकार किया गया' },
  'reading_result.heading.unanswered': { en: 'Not answered', hi: 'जवाब नहीं दिया गया' },
  'reading_result.heading.contradiction': { en: 'Contradictions', hi: 'आपसी विरोध' },
  'reading_result.heading.missing_document': { en: 'Missing documents', hi: 'छूटे हुए दस्तावेज़' },
  'reading_result.heading.citation_to_check': { en: 'Citations to check', hi: 'जाँचने योग्य हवाले' },
  'reading_result.heading.answer': { en: 'Answer', hi: 'जवाब' },
  'reading_result.heading.other': { en: 'Other points', hi: 'दूसरे बिंदु' },
  // Under a review heading with no point: the heading still stands and says so in one muted line.
  'reading_result.heading_empty': { en: 'Nothing was found under this heading.', hi: 'इस शीर्षक के अंतर्गत कुछ नहीं मिला।' },
  // Under a review heading whose only points failed the quote check: the answer did say something there.
  'reading_result.heading_failed': {
    en: 'A point under this heading is listed under “Not found in the document”. Check it there.',
    hi: 'इस शीर्षक का एक बिंदु “दस्तावेज़ में नहीं मिले” के अंतर्गत दिया है। उसे वहाँ जाँचें।',
  },
  // Under a review heading a cut-off answer never reached: the heading was not checked, which is not the same as
  // checked and found empty.
  'reading_result.heading_not_assessed': {
    en: 'This heading may not have been assessed, because the answer was cut off.',
    hi: 'जवाब बीच में कट गया, इसलिए हो सकता है कि इस शीर्षक की जाँच न हुई हो।',
  },
  // A review stopped by a limit: one line naming the parts read and saying the headings without a point were not
  // assessed. The screen, the copied text and the Word note all carry this very line.
  'reading_result.stopped_parts': {
    en: 'Stopped by a limit: {done} of {of} parts were read.',
    hi: 'एक सीमा के कारण रुका: {of} में से {done} भाग पढ़े गए।',
  },
  'reading_result.stopped_review': {
    en: '{done} of {of} parts were read. The headings without a point were not assessed.',
    hi: '{of} में से {done} भाग पढ़े गए। जिन शीर्षकों के अंतर्गत कोई बिंदु नहीं है, उनकी जाँच नहीं हुई।',
  },
  // One part in all: the same two lines with a count of one.
  'reading_result.stopped_parts_one': {
    en: 'Stopped by a limit: {done} of {of} part was read.',
    hi: 'एक सीमा के कारण रुका: {of} में से {done} भाग पढ़ा गया।',
  },
  'reading_result.stopped_review_one': {
    en: '{done} of {of} part was read. The headings without a point were not assessed.',
    hi: '{of} में से {done} भाग पढ़ा गया। जिन शीर्षकों के अंतर्गत कोई बिंदु नहीं है, उनकी जाँच नहीं हुई।',
  },

  // What a result is: the first one and the follow-up answers after it.
  'reading_result.kind.summary': { en: 'Summary', hi: 'सार' },
  'reading_result.kind.review': { en: "Review of the other side's draft", hi: 'दूसरे पक्ष के मसौदे की समीक्षा' },
  'reading_result.kind.followup': { en: 'Follow-up answer', hi: 'पूछे गए सवाल का जवाब' },
  'reading_result.your_question': { en: 'Your question: {question}', hi: 'आपका सवाल: {question}' },
  'reading_result.looked_at': { en: 'Looked at {places}', hi: '{places} देखे गए' },
  // One place reads in the singular in Hindi ("पृष्ठ 5 देखा गया"); English says the same either way.
  'reading_result.looked_at_one': { en: 'Looked at {places}', hi: '{places} देखा गया' },

  // The follow-up box: its own name, the question, the button, the count, the warning and the sentence for none left.
  'reading_result.follow_up': { en: 'Ask a follow-up question', hi: 'आगे का सवाल पूछें' },
  'reading_result.question': { en: 'Your question', hi: 'आपका सवाल' },
  'reading_result.ask': { en: 'Ask', hi: 'पूछें' },
  'reading_result.left_one': { en: '1 question left', hi: '1 सवाल बाकी' },
  'reading_result.left': { en: '{count} questions left', hi: '{count} सवाल बाकी' },
  // One wording for one and for many: "Only 1 questions left" was wrong, and Hindi "1 सवाल बाकी हैं" disagreed too.
  'reading_result.few_left': {
    en: 'Only {count} left for this document. Ask what matters most.',
    hi: 'इस दस्तावेज़ के लिए सिर्फ़ {count} और सवाल पूछ सकते हैं। जो सबसे ज़रूरी हो वही पूछें।',
  },
  'reading_result.no_left': {
    en: 'No questions left for this document.',
    hi: 'इस दस्तावेज़ के लिए कोई सवाल नहीं बचा।',
  },
  'reading_result.busy': { en: 'Reading the document. Wait for the answer.', hi: 'दस्तावेज़ पढ़ा जा रहा है। जवाब का इंतज़ार करें।' },

  // The two ways out of the result, and the same two for one answer of it: the summary's buttons carry the summary,
  // and an answer carries its own question and its own points.
  'reading_result.copy': { en: 'Copy', hi: 'कॉपी करें' },
  'reading_result.download': { en: 'Download as Word', hi: 'वर्ड फ़ाइल के रूप में डाउनलोड करें' },
  'reading_result.copy_this': { en: 'Copy this answer', hi: 'यह जवाब कॉपी करें' },
  'reading_result.download_this': { en: 'Save this answer as Word', hi: 'यह जवाब वर्ड में सहेजें' },
  // With an answer on the screen the top pair still carries the summary or review, so it says so beside itself.
  'reading_result.summary_pair': {
    en: 'These two buttons give the summary or review, not the answer below',
    hi: 'ये दोनों बटन सारांश या समीक्षा देते हैं, नीचे का जवाब नहीं',
  },

  // A question that would go out with a word only the advocate can judge: shown as it would be sent, the doubtful
  // words marked, and the choice to hide them for this document or to send the question as it is.
  'reading_result.ask_preview': { en: 'This is how your question would go out', hi: 'आपका सवाल ऐसे जाएगा' },
  'reading_result.ask_doubtful': {
    en: 'These words could name a person: {words}. Hide them for this document, or send the question as it is.',
    hi: 'ये शब्द किसी व्यक्ति का नाम हो सकते हैं: {words}। इन्हें इस दस्तावेज़ में छिपाएँ, या सवाल जैसा है वैसा भेजें।',
  },
  'reading_result.ask_visible_one': {
    en: "Part of a party's name is still visible in your question: {word}. Tick that you have checked it before sending.",
    hi: 'आपके सवाल में किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है: {word}। भेजने से पहले निशान लगाएँ कि आपने इसे जाँच लिया है।',
  },
  'reading_result.ask_visible_many': {
    en: "Parts of a party's names are still visible in your question: {words}. Tick that you have checked them before sending.",
    hi: 'आपके सवाल में किसी पक्ष के नामों के कुछ हिस्से अभी दिख रहे हैं: {words}। भेजने से पहले निशान लगाएँ कि आपने इन्हें जाँच लिया है।',
  },
  'reading_result.ask_hide_send': { en: 'Hide them and send', hi: 'इन्हें छिपाकर भेजें' },
  'reading_result.ask_send': { en: 'Send it as it is', hi: 'जैसा है वैसा भेजें' },
  'reading_result.ask_cancel': { en: 'Do not send', hi: 'न भेजें' },
  'reading_result.asked_as_sent': { en: 'Your question, as it was sent: {question}', hi: 'आपका सवाल, जैसा भेजा गया: {question}' },

}
