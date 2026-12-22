// Interface words of the admin page's announcement end date (English and Hindi). The Hindi text waits for a check by
// a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const adminWords: UiCatalogue = {
  'admin.announcement.show_until': { en: 'Show until', hi: 'कब तक दिखाएँ' },
  'admin.announcement.no_end_date': { en: 'No end date', hi: 'अंतिम तिथि नहीं' },
  'admin.announcement.shown_until': { en: 'Shown until {date}', hi: '{date} तक दिखाया जाएगा' },
  'admin.announcement.none': { en: 'No announcement set', hi: 'कोई घोषणा सेट नहीं' },
  'admin.announcement.invalid_date': {
    en: 'Enter a real date, or leave Show until empty.',
    hi: 'असली तिथि दर्ज करें, या "कब तक दिखाएँ" को खाली छोड़ दें।',
  },
  'admin.announcement.until_out_of_range': {
    en: 'Choose a date from today up to {days} days ahead.',
    hi: 'आज से {days} दिन आगे तक की तिथि चुनें।',
  },
  'admin.override.cap_reached': {
    en: 'That value is above the cap, or the list of advocates who may hold an override is full.',
    hi: 'यह मान सीमा से अधिक है, या ओवरराइड रखने वाले अधिवक्ताओं की सूची भरी हुई है।',
  },
  'admin.override.limits_line': {
    en: 'Overrides may be up to {factor}× the base limit; at most {max} accounts can hold one.',
    hi: 'ओवरराइड आधार सीमा के अधिकतम {factor}× तक हो सकते हैं; एक समय अधिकतम {max} खाते ही ओवरराइड रख सकते हैं।',
  },
  'admin.refresh.failed_figures_time': {
    en: 'Showing the figures from {time} IST.',
    hi: '{time} IST के आंकड़े दिखाए जा रहे हैं।',
  },
  // The lock reason and the not-refreshed line: the Hindi waits for a check by a native speaker.
  'admin.stale_figures.reason': {
    en: 'The latest figures could not be read. Save and Renew are off until they are read again.',
    hi: 'नवीनतम आंकड़े नहीं पढ़े जा सके। दोबारा पढ़े जाने तक सेव और नवीनीकरण बंद हैं।',
  },
  'admin.figures.not_refreshed': {
    en: 'Not refreshed. Showing the figures from {time}.',
    hi: 'ताज़ा नहीं किया गया। {time} के आंकड़े दिखाए जा रहे हैं।',
  },
  'admin.caps.largest_call_unknown': {
    en: "Largest call unknown, so the low-limit warning can't be checked.",
    hi: 'सबसे बड़ी कॉल की राशि पता नहीं है, इसलिए सीमा कम होने की चेतावनी जाँची नहीं जा सकती।',
  },
  // The allowance card when the current allowance has reached one of its caps.
  'admin.allowance.used_up': {
    en: 'This allowance is used up.',
    hi: 'यह सीमा पूरी हो गई है।',
  },
  // The drafting refusal when only a new matter is blocked: a matter already counted or open can still go on.
  'admin.refusal.drafts_new_matter': {
    en: 'Drafts on matters already started can continue.',
    hi: 'जिन मामलों पर काम पहले शुरू हो चुका है, उन पर मसौदा जारी रह सकता है।',
  },
  // One advocate's drafting counters could not be read (a damaged period, plan or throttle record).
  'admin.refusal.unreadable': {
    en: 'Could not be read',
    hi: 'पढ़ा नहीं जा सका',
  },
  // The drafting block is judged on the smallest reserve a real draft claim can send. The Hindi text waits for a
  // check by a native speaker.
  'admin.refusal.smallest_draft': {
    en: 'On the smallest draft; a larger document may be stopped earlier.',
    hi: 'सबसे छोटे मसौदे के आधार पर; बड़ा दस्तावेज़ पहले भी रुक सकता है।',
  },
  // A lost renewal was asked about under its kept id when the figures had moved on. The Hindi waits for a native
  // speaker, as every other key in this area does.
  'admin.renew.moved': {
    en: 'An earlier renewal had no answer, and the allowance shown is now number {n}.',
    hi: 'पहले के नवीनीकरण का कोई उत्तर नहीं मिला था, और अब दिखाया गया भत्ता क्रमांक {n} है।',
  },
  'admin.renew.moved_confirm': {
    en: 'Renew the allowance shown (number {n})',
    hi: 'दिखाया गया भत्ता नवीनीकृत करें (क्रमांक {n})',
  },
  // After a repeat in the moved branch the earlier renewal was applied, so the prompt no longer says "had no answer".
  // The Hindi waits for a native speaker, as every other key in this area does.
  'admin.renew.moved_repeat': {
    en: 'The allowance shown is now number {n}.',
    hi: 'अब दिखाया गया भत्ता क्रमांक {n} है।',
  },
  // The card's Renew actions are off while the moved confirm is up; this says why. Hindi waits for a native speaker.
  'admin.renew.moved_hint': {
    en: 'The earlier renewal is being checked. Use the button below to renew the allowance shown.',
    hi: 'पहले के नवीनीकरण की जाँच हो रही है। दिखाया गया भत्ता नवीनीकृत करने के लिए नीचे दिया बटन इस्तेमाल करें।',
  },
  // After a repeat in the moved branch the earlier renewal went through, so the hint no longer says it is being
  // checked. The Hindi waits for a native speaker, as every other key in this area does.
  'admin.renew.moved_repeat_hint': {
    en: 'The earlier renewal went through. Use the button below to renew the allowance shown.',
    hi: 'पहले का नवीनीकरण हो चुका है। दिखाया गया भत्ता नवीनीकृत करने के लिए नीचे दिया बटन इस्तेमाल करें।',
  },
  // The confirm of a lost plan+save renewal was refused with 409: the chosen plan and save were not applied and why.
  // The Hindi waits for a native speaker, as every other key in this area does.
  'admin.renew.plan_not_applied': {
    en: 'The allowance has changed since the page was read, so the plan change was not applied. '
      + 'The values you chose are in Renew with changes.',
    hi: 'पढ़े जाने के बाद से भत्ता बदल चुका है, इसलिए योजना का बदलाव लागू नहीं हुआ। '
      + 'आपके चुने हुए मान "बदलाव के साथ नवीनीकरण" में रखे गए हैं।',
  },
}
