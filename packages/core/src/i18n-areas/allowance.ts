// PLAN3 3b and 3c: the advocate's notices. The drafting-allowance banner, its Request more note form and the cost
// question before a long document is read. Every key starts with "allowance.". English is the wording the guide
// quotes; Hindi is plain court-office Hindi. The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const allowanceWords: UiCatalogue = {
  // The banner, one line per state.
  'allowance.title': { en: 'Drafting allowance', hi: 'मसौदों की सीमा' },
  'allowance.near': {
    en: 'You have used {percent}% of your drafting allowance.',
    hi: 'आपने मसौदों की सीमा का {percent}% इस्तेमाल कर लिया है।',
  },
  'allowance.ended': {
    en: 'Your drafting allowance is used up. You can still open, edit and download your drafts.',
    hi: 'मसौदों की आपकी सीमा पूरी हो गई है। आप अपने मसौदे अब भी खोल सकते हैं, संपादित कर सकते हैं और डाउनलोड कर सकते हैं।',
  },
  'allowance.document': {
    en: 'This document has reached its safety limit. Your finished parts are saved. Ask for more if you need to go on.',
    hi: 'यह दस्तावेज़ अपनी सुरक्षा सीमा तक पहुँच गया है। आपके तैयार हुए भाग सहेजे गए हैं। आगे बढ़ना हो तो और माँगें।',
  },
  'allowance.hour': {
    en: 'You have reached the limit for one hour. Your finished parts are saved. You can go on at {time}.',
    hi: 'आप एक घंटे की सीमा तक पहुँच गए हैं। आपके तैयार हुए भाग सहेजे गए हैं। आप {time} आगे बढ़ सकते हैं।',
  },
  'allowance.day': {
    en: "You have reached today's limit. Your finished parts are saved. You can go on at {time} on {date}.",
    hi: 'आप आज की सीमा तक पहुँच गए हैं। आपके तैयार हुए भाग सहेजे गए हैं। आप {date} को {time} आगे बढ़ सकते हैं।',
  },
  // The same three states on a page where no document is open: nothing is said about finished parts.
  'allowance.document_closed': {
    en: 'This document has reached its safety limit. Ask for more if you need to go on.',
    hi: 'यह दस्तावेज़ अपनी सुरक्षा सीमा तक पहुँच गया है। आगे बढ़ना हो तो और माँगें।',
  },
  'allowance.hour_closed': {
    en: 'You have reached the limit for one hour. You can go on at {time}.',
    hi: 'आप एक घंटे की सीमा तक पहुँच गए हैं। आप {time} आगे बढ़ सकते हैं।',
  },
  'allowance.day_closed': {
    en: "You have reached today's limit. You can go on at {time} on {date}.",
    hi: 'आप आज की सीमा तक पहुँच गए हैं। आप {date} को {time} आगे बढ़ सकते हैं।',
  },

  // Request more and its note form.
  'allowance.request_more': { en: 'Request more', hi: 'और माँगें' },
  'allowance.note_label': { en: 'Note', hi: 'टिप्पणी' },
  'allowance.note_count': { en: '{count} of {max}', hi: '{max} में से {count}' },
  'allowance.note_hint': {
    en: 'Do not enter client names or case details.',
    hi: 'मुवक्किल के नाम या मामले का विवरण न लिखें।',
  },
  'allowance.send_request': { en: 'Send request', hi: 'अनुरोध भेजें' },
  'allowance.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'allowance.sent': {
    en: 'Your request was sent. You will be able to go on once it is approved.',
    hi: 'आपका अनुरोध भेज दिया गया है। मंज़ूरी मिलने पर आप आगे बढ़ सकेंगे।',
  },
  'allowance.failed': {
    en: 'The request could not be sent. Please try again.',
    hi: 'अनुरोध नहीं भेजा जा सका। कृपया फिर कोशिश करें।',
  },

  // The cost question before a document of more than 50 pages is read.
  'allowance.cost_title': { en: 'This document has {pages} pages', hi: 'इस दस्तावेज़ में {pages} पृष्ठ हैं' },
  'allowance.cost_about': {
    en: 'Reading it will use about {estimate} of your {left} left.',
    hi: 'इसे पढ़ने में आपके बचे हुए {left} में से लगभग {estimate} लगेंगे।',
  },
  // No dollar limit applies, so nothing is said about an allowance.
  'allowance.cost_no_limit': {
    en: 'This reading will cost about {estimate}.',
    hi: 'इसे पढ़ने में लगभग {estimate} खर्च होंगे।',
  },
  // The estimate is unknown: true with and without a limit, and no figure is shown.
  'allowance.cost_unknown': {
    en: 'The cost of this reading could not be worked out in advance.',
    hi: 'इसे पढ़ने का खर्च पहले से नहीं आँका जा सका।',
  },
  'allowance.cost_too_much': {
    en: 'This is more than you have left. Only a part may be read.',
    hi: 'यह आपकी बची हुई राशि से ज़्यादा है। शायद इसका एक भाग ही पढ़ा जा सकेगा।',
  },
  'allowance.cost_check': {
    en: 'Please check that this is the right document.',
    hi: 'कृपया जाँच लें कि यह सही दस्तावेज़ है।',
  },
  'allowance.cost_choose_another': { en: 'Choose another', hi: 'दूसरा चुनें' },
  'allowance.cost_read': { en: 'Read the document', hi: 'दस्तावेज़ पढ़ें' },
}
