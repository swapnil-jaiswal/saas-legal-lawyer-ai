// The Hindi half of the case diary words, key for key with caseDiaryMessages.ts (stream S4A). A key the English holds
// and this file does not is a compile error, so a screen is never left half translated.
import type { DiaryKey } from './caseDiaryMessages'

export const CASE_DIARY_WORDS_HI: Readonly<Record<DiaryKey, string>> = {
  'diary.summary': 'केस डायरी',
  'diary.notice': 'ये प्रविष्टियाँ मसौदे के साथ आपके अपने Drive में रहती हैं और Word फ़ाइल में नहीं छपतीं। '
    + 'सहेजा गया पाठ सेवा को नहीं भेजा जाता। '
    + 'इनमें बोलकर लिखा गया पाठ Arzi के सर्वर से होकर Cloudflare की वाणी सेवा को पाठ में बदलने के लिए भेजा जाता है।',
  'diary.list': 'केस डायरी की प्रविष्टियाँ',
  'diary.empty': 'अभी कोई डायरी प्रविष्टि नहीं है।',
  'diary.full': 'यह डायरी भरी हुई है। इसमें हटाई गई प्रविष्टियों सहित 200 प्रविष्टियाँ रहती हैं।',
  'diary.entry': 'प्रविष्टि',
  'diary.legacy': 'मसौदे के साथ सुरक्षित अगली तिथि और नोट',
  'diary.field.hearing_date': 'सुनवाई की तिथि',
  'diary.field.order_note': 'आदेश संक्षेप में',
  'diary.field.next_date': 'अगली तिथि',
  'diary.field.court': 'न्यायालय या न्यायाधीश',
  'diary.field.to_do': 'क्या करना है',
  'diary.add': 'प्रविष्टि जोड़ें',
  'diary.delete': 'हटाएँ',
  'diary.undo': 'हटाना वापस लें',
  'diary.next_notice': 'नवीनतम अगली तिथि ट्रैकर की अगली तिथि में भर जाती है, जब तक आप कोई और तिथि न रखें।',
  'diary.no_limitation': 'यह ऐप सुनवाई की तिथि से परिसीमा की तिथि नहीं निकालता। उसे आप स्वयं जाँच लें।',
}
