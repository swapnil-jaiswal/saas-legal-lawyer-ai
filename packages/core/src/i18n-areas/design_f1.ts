// Interface words added by fix piece F1 (review 22). Every key holds English and Hindi.
// The Hindi text waits for a check by a native speaker.
import type { UiCatalogue } from '../signaturesNext'

export const designF1Words: UiCatalogue = {
  // Save found a numbered token the box never showed for a citation: typed by hand or pasted from another paragraph.
  'design_f1.cite_problem_foreign_token': {
    en: '“{code}” was typed or pasted as a number, so Arzi cannot tell which citation it is. Copy the citation from its paragraph, or delete it.',
    hi: '“{code}” क्रमांक के रूप में लिखा या चिपकाया गया है, इसलिए Arzi नहीं बता सकता कि यह कौन सा उद्धरण है। उद्धरण को उसके अनुच्छेद से कॉपी करें, या इसे हटा दें।',
  },
}
