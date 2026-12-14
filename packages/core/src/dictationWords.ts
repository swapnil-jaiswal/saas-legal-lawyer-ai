// Short lists of ordinary legal words sent as the speech model's hint, one prompt text for each language.
// The lists are plain data: no names, citations or numbers. English is one list; Hindi is short because
// Hindi words take more of the hint; mixed holds both scripts with the same words in each pair.
import type { DictationLanguage } from './apiDictation'

export const DICTATION_WORDS: Readonly<Record<DictationLanguage, string>> = {
  en: 'Bail, anticipatory bail, FIR, charge sheet, complaint, remand, custody, cognizance, summons, warrant, evidence, witness, Exhibit, affidavit, annexure, counter affidavit, rejoinder, written statement, plaint, written arguments, stay order, interim relief, injunction, writ petition, habeas corpus, mandamus, certiorari, appeal, revision, review, conviction, acquittal, sentence, compensation, jurisdiction, limitation, cause of action, decree, execution, notice, application, order, judgment.',
  hi: 'ज़मानत, अग्रिम ज़मानत, प्राथमिकी, आरोप पत्र, धारा, साक्ष्य, गवाह, शपथ पत्र, अनुलग्नक, प्रतिपत्र, पुनर्निवेदन, स्थगन आदेश, अंतरिम राहत, रिट याचिका, अपील, पुनरीक्षण, दोषसिद्धि, दोषमुक्ति, सज़ा, मुआवज़ा, अधिकार क्षेत्र, परिसीमा, डिक्री, आदेश, निर्णय।',
  mix: 'ज़मानत bail, FIR, धारा Section, साक्ष्य evidence, गवाह witness, शपथ पत्र affidavit, अनुलग्नक annexure, स्थगन आदेश stay order, रिट याचिका writ petition, अपील appeal, पुनरीक्षण revision, अधिकार क्षेत्र jurisdiction, परिसीमा limitation.',
}

/** The hint text for one dictation language. */
export const promptFor = (language: DictationLanguage): string => DICTATION_WORDS[language]
