// The words of the case diary screen, English and Hindi, one entry per key (stream S4A). Hindi is in
// caseDiaryMessagesHi.ts, key for key, and diaryWord is how the panel reads them, so the panel has no words of its own.
// Plain words: no dashes, " and" rather than ", and". No key names a party, a date or any text the advocate typed.
import type { UiLang } from './signaturesNext'

export const CASE_DIARY_WORDS = {
  'diary.summary': {
    en: 'Case diary',
    hi: 'केस डायरी',
  },
  'diary.notice': {
    en: 'These entries stay in your own Drive with the draft and are not printed in the Word file. '
      + 'The saved text is not sent to the service. '
      + 'Speech you dictate into them is sent through Arzi\'s server to Cloudflare\'s speech service to be turned into text.',
    hi: 'ये प्रविष्टियाँ मसौदे के साथ आपके अपने Drive में रहती हैं और Word फ़ाइल में नहीं छपतीं। '
      + 'सहेजा गया पाठ सेवा को नहीं भेजा जाता। '
      + 'इनमें बोलकर लिखा गया पाठ Arzi के सर्वर से होकर Cloudflare की वाणी सेवा को पाठ में बदलने के लिए भेजा जाता है।',
  },
  'diary.list': {
    en: 'Case diary entries',
    hi: 'केस डायरी की प्रविष्टियाँ',
  },
  'diary.empty': {
    en: 'No diary entries yet.',
    hi: 'अभी कोई डायरी प्रविष्टि नहीं है।',
  },
  // Said when the diary holds its full share of entries, counting the ones kept as removed.
  'diary.full': {
    en: 'This diary is full. It keeps 200 entries, deleted ones included.',
    hi: 'यह डायरी भरी हुई है। इसमें हटाई गई प्रविष्टियों सहित 200 प्रविष्टियाँ रहती हैं।',
  },
  // The label of a diary box whose entry has no date yet, with its place in the list.
  'diary.entry': {
    en: 'Entry',
    hi: 'प्रविष्टि',
  },
  'diary.legacy': {
    en: 'Next date and note saved with the draft',
    hi: 'मसौदे के साथ सुरक्षित अगली तिथि और नोट',
  },
  'diary.field.hearing_date': {
    en: 'Date of hearing',
    hi: 'सुनवाई की तिथि',
  },
  'diary.field.order_note': {
    en: 'Order in short',
    hi: 'आदेश संक्षेप में',
  },
  'diary.field.next_date': {
    en: 'Next date',
    hi: 'अगली तिथि',
  },
  'diary.field.court': {
    en: 'Court or judge',
    hi: 'न्यायालय या न्यायाधीश',
  },
  'diary.field.to_do': {
    en: 'What is to be done',
    hi: 'क्या करना है',
  },
  'diary.add': {
    en: 'Add an entry',
    hi: 'प्रविष्टि जोड़ें',
  },
  'diary.delete': {
    en: 'Delete',
    hi: 'हटाएँ',
  },
  'diary.undo': {
    en: 'Undo delete',
    hi: 'हटाना वापस लें',
  },
  'diary.next_notice': {
    en: 'The latest next date fills the tracker next date unless you set another.',
    hi: 'नवीनतम अगली तिथि ट्रैकर की अगली तिथि में भर जाती है, जब तक आप कोई और तिथि न रखें।',
  },
  'diary.no_limitation': {
    en: 'The app does not work out a limitation date from a hearing. Check it yourself.',
    hi: 'यह ऐप सुनवाई की तिथि से परिसीमा की तिथि नहीं निकालता। उसे आप स्वयं जाँच लें।',
  },
} as const satisfies Readonly<Record<string, Readonly<Record<UiLang, string>>>>

export type DiaryKey = keyof typeof CASE_DIARY_WORDS

/** One line of the diary screen in the interface language. Parameters are written {name} and are the same in both. */
export const diaryWord = (lang: UiLang, key: DiaryKey,
  params?: Readonly<Record<string, string | number>>): string => {
  const line = CASE_DIARY_WORDS[key][lang]
  if (params === undefined) return line
  return Object.entries(params).reduce((text, [name, value]) => text.split(`{${name}}`).join(String(value)), line)
}
