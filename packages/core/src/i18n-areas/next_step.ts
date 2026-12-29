// Interface words of the one line "what to do next" (nextStep). Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const nextStepWords: UiCatalogue = {
  'next_step.petitioner': { en: 'Next: name the petitioner', hi: 'आगे: याचिकाकर्ता का नाम लिखें' }, // translator: check
  'next_step.respondent': { en: 'Next: name the respondent', hi: 'आगे: प्रत्यर्थी का नाम लिखें' }, // translator: check
  'next_step.order': { en: 'Next: give the order and the facts', hi: 'आगे: आदेश और तथ्य दीजिए' }, // translator: check
  'next_step.facts_one': { en: 'Next: check {n} fact', hi: 'आगे: {n} तथ्य जाँचें' }, // translator: check
  'next_step.facts_many': { en: 'Next: check {n} facts', hi: 'आगे: {n} तथ्य जाँचें' }, // translator: check
  'next_step.dates_one': { en: 'Next: check {n} date', hi: 'आगे: {n} तिथि जाँचें' }, // translator: check
  'next_step.dates_many': { en: 'Next: check {n} dates', hi: 'आगे: {n} तिथियाँ जाँचें' }, // translator: check
  'next_step.review': { en: 'Next: look again at {name}', hi: 'आगे: {name} फिर देखें' }, // translator: check
  'next_step.read_approve': { en: 'Next: read and approve {name}', hi: 'आगे: {name} पढ़कर स्वीकृत करें' }, // translator: check
  'next_step.questions_one': { en: 'Next: answer {n} question that stops the paper', hi: 'आगे: कागज़ रोकने वाला {n} प्रश्न हल करें' }, // translator: check
  'next_step.questions_many': { en: 'Next: answer {n} questions that stop the paper', hi: 'आगे: कागज़ रोकने वाले {n} प्रश्न हल करें' }, // translator: check
  'next_step.section': { en: 'Next: draft the {name}', hi: 'आगे: {name} तैयार करें' }, // translator: check
  'next_step.basis_one': { en: 'Next: choose the basis for paragraph {paras}', hi: 'आगे: अनुच्छेद {paras} का आधार चुनें' }, // translator: check
  'next_step.basis_many': { en: 'Next: choose the basis for paragraphs {paras}', hi: 'आगे: अनुच्छेद {paras} के आधार चुनें' }, // translator: check
  'next_step.blocked_one': { en: 'Next: fix {n} thing that stops the download', hi: 'आगे: डाउनलोड रोकने वाली {n} बात ठीक करें' }, // translator: check
  'next_step.blocked_many': { en: 'Next: fix {n} things that stop the download', hi: 'आगे: डाउनलोड रोकने वाली {n} बातें ठीक करें' }, // translator: check
  'next_step.download': { en: 'Next: download the Word file', hi: 'आगे: Word फ़ाइल डाउनलोड करें' }, // translator: check
  'next_step.authorities_add': { en: 'Next: add the judgments you rely on, then draft the {name}.', hi: 'आगे: जिन निर्णयों पर आप भरोसा करते हैं उन्हें जोड़ें, फिर {name} तैयार करें।' }, // translator: check
  'next_step.authorities_mark_one': { en: 'Next: mark the passage you rely on in 1 judgment.', hi: 'आगे: 1 निर्णय में जिस अंश पर आप भरोसा करते हैं उसे चिह्नित करें।' }, // translator: check
  'next_step.authorities_mark_many': { en: 'Next: mark the passage you rely on in {n} judgments.', hi: 'आगे: {n} निर्णयों में जिस अंश पर आप भरोसा करते हैं उसे चिह्नित करें।' }, // translator: check
  'next_step.go_authorities': { en: 'Go to Authorities', hi: 'प्राधिकार पर जाएँ' }, // translator: check
  'next_step.draft_without_judgments': { en: 'Draft without judgments', hi: 'निर्णयों के बिना तैयार करें' }, // translator: check
  'next_step.revise_grounds': { en: 'Revise Grounds using this passage', hi: 'इस अंश का उपयोग करके आधार फिर से तैयार करें' }, // translator: check
  'next_step.revise_grounds_instruction': { en: 'Use the marked passage from {title}.', hi: '{title} के चिह्नित अंश का उपयोग करें।' }, // translator: check
  'next_step.check_before_download': { en: 'Next: check before download', hi: 'आगे: डाउनलोड से पहले जाँचें' }, // translator: check
  'next_step.nothing': { en: 'Nothing left to do.', hi: 'अब कुछ बाकी नहीं है।' }, // translator: check
  'next_step.nothing_last': { en: 'Nothing left to do. Last download {date}', hi: 'अब कुछ बाकी नहीं है। पिछला डाउनलोड {date}' }, // translator: check
  'next_step.saved_today': { en: 'Saved today, {time}.', hi: 'आज {time} बजे सहेजा गया।' }, // translator: check
  'next_step.saved_yesterday': { en: 'Saved yesterday, {time}.', hi: 'कल {time} बजे सहेजा गया।' }, // translator: check
  'next_step.saved_on': { en: 'Saved on {date}, {time}.', hi: '{date} को {time} बजे सहेजा गया।' }, // translator: check
  'next_step.sample': { en: 'Sample', hi: 'नमूना' }, // translator: check
}
