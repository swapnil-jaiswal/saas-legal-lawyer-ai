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
  // The honest line under the daily drafts box while the daily rule is off: the daily value stops nobody and the
  // monthly limit is what really stops new drafts. The Hindi waits for a native speaker.
  'admin.caps.rule_off': {
    en: 'Only counted for now. This limit stops nobody. New drafts stop at the monthly limit, which is {n}.',
    hi: 'अभी केवल गिना जा रहा है। यह सीमा किसी को नहीं रोकती। नए ड्राफ्ट मासिक सीमा {n} पर रुकते हैं।',
  },
  'admin.caps.rule_off_bonus': {
    en: 'That includes {b} extra for this month.',
    hi: 'इसमें इस महीने के {b} अतिरिक्त शामिल हैं।',
  },
  'admin.caps.raise_button': {
    en: 'Raise the monthly limit to {d}',
    hi: 'मासिक सीमा {d} तक बढ़ाएँ',
  },
  'admin.caps.raise_max': {
    en: 'The monthly limit can be raised to at most {m}.',
    hi: 'मासिक सीमा को अधिकतम {m} तक ही बढ़ाया जा सकता है।',
  },
  'admin.caps.raise_dialog': {
    en: 'Confirm monthly limit',
    hi: 'मासिक सीमा की पुष्टि करें',
  },
  'admin.caps.raise_confirm_line': {
    en: 'Drafts a month: {n} → {d}',
    hi: 'महीने में ड्राफ्ट: {n} → {d}',
  },
  'admin.caps.raise_confirm_stays': {
    en: 'The monthly limit stays at {d} every month until you change it.',
    hi: 'मासिक सीमा हर महीने {d} ही रहेगी जब तक आप इसे नहीं बदलते।',
  },
  'admin.caps.raise_confirm_bonus': {
    en: 'The new total this month is {total}, with {b} extra.',
    hi: 'इस महीने का नया कुल {total} होगा, जिसमें {b} अतिरिक्त शामिल हैं।',
  },
  'admin.caps.raise_yes': {
    en: 'Yes, raise it',
    hi: 'हाँ, बढ़ाएँ',
  },
  'admin.override.rule_on_note': {
    en: 'Not used to stop new drafts while allowances are on.',
    hi: 'भत्ते चालू रहने तक नए ड्राफ्ट रोकने के लिए इसका उपयोग नहीं होता।',
  },
  'admin.override.heading': {
    en: "This advocate's own limits",
    hi: 'इस अधिवक्ता की अपनी सीमाएँ',
  },
  'admin.caps.largest_call_unknown': {
    en: "Largest call unknown, so the low-limit warning can't be checked.",
    hi: 'सबसे बड़ी कॉल की राशि पता नहीं है, इसलिए सीमा कम होने की चेतावनी जाँची नहीं जा सकती।',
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
  // A renewal press with no answer (a network failure, 503 or 429): the renewal may have gone through, with its
  // plan change, so nothing says "not applied"; the chosen values stay in Renew with changes. The Hindi waits for a
  // native speaker, as every other key in this area does.
  'admin.renew.plan_change_unknown': {
    en: 'No answer came, so the renewal may have gone through and the plan change may have been applied. '
      + 'Retry is safe; it is not applied twice. The values you chose are in Renew with changes.',
    hi: 'कोई उत्तर नहीं आया, इसलिए नवीनीकरण हो चुका हो सकता है और योजना का बदलाव भी लागू हो सकता है। '
      + 'फिर से कोशिश करना सुरक्षित है; यह दो बार लागू नहीं होता। आपके चुने हुए मान "बदलाव के साथ नवीनीकरण" में रखे गए हैं।',
  },
  // A renewal press with no answer that carried NO plan, while a refused plan+save is still held: only the renewal
  // may have gone through, never the plan change (that press sent none). The kept values stay in Renew with
  // changes. The Hindi waits for a native speaker, as every other key in this area does.
  'admin.renew.unknown_no_plan': {
    en: 'No answer came, so the renewal may have gone through. Retry is safe; it is not applied twice. '
      + 'The values you kept are still in Renew with changes.',
    hi: 'कोई उत्तर नहीं आया, इसलिए नवीनीकरण हो चुका हो सकता है। फिर से कोशिश करना सुरक्षित है; यह दो बार लागू नहीं होता। '
      + 'आपके रखे हुए मान अभी भी "बदलाव के साथ नवीनीकरण" में हैं।',
  },
  // A renewal from the Requests-for-more list got no readable answer (network, 503 including an unreadable 200, or
  // 429): the renewal may have gone through and the kept id makes a retry safe. The Hindi waits for a native
  // speaker, as every other key in this area does.
  'admin.renew.list_unknown': {
    en: 'The renewal may have gone through. Retry is safe; it is not applied twice.',
    hi: 'नवीनीकरण हो चुका हो सकता है। फिर से कोशिश करना सुरक्षित है; यह दो बार लागू नहीं होता।',
  },
  // A later renewal press that was not applied after a definite refusal: the kept plan and save were
  // not applied either, and they are still in Renew with changes. The Hindi waits for a native speaker.
  'admin.renew.plan_not_applied_failed': {
    en: 'The renewal did not go through, so the plan change was not applied. '
      + 'The values you chose are in Renew with changes.',
    hi: 'नवीनीकरण पूरा नहीं हुआ, इसलिए योजना का बदलाव लागू नहीं हुआ। '
      + 'आपके चुने हुए मान "बदलाव के साथ नवीनीकरण" में रखे गए हैं।',
  },
}
