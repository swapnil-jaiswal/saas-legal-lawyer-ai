// Interface words added by design piece G (the citation guard on a paragraph's Save). Every key holds English and
// Hindi. The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designGWords: UiCatalogue = {
  // Save found a whole citation mark that is a cut copy of one the paragraph holds (its code lost a character).
  'design_g.cite_broken': {
    en: 'A citation in the box has a cut code: {name}. Nothing is saved until you choose.',
    hi: 'बॉक्स में एक उद्धरण का कोड कटा हुआ है: {name}। आपके चुनने तक कुछ सहेजा नहीं जाएगा।',
  },
  // After "Remove citation": the pieces are out of the box, which stays open; nothing is saved yet.
  'design_g.cite_removed': {
    en: 'The citation is out of the box: {name}. Check the paragraph, then save.',
    hi: 'उद्धरण बॉक्स से हट गया है: {name}। अनुच्छेद देख लें, फिर सहेजें।',
  },
  // A citation whose leftover characters could not be told for certain: the box is unchanged there.
  'design_g.cite_unsure': {
    en: 'Arzi could not tell for certain which characters are left of {name}, so that text is unchanged. Change it by hand, then save.',
    hi: 'Arzi पक्का नहीं बता सका कि {name} के कौन-से अक्षर बचे हैं, इसलिए वह पाठ नहीं बदला गया। उसे स्वयं ठीक करें, फिर सहेजें।',
  },
}
