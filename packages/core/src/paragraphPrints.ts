// One shared test for "does this stored paragraph print". The export clean-up takes out the delimiters the file never
// prints ("[[ ]]" loses its brackets and becomes a space) and the shared visible-character test then decides whether
// any visible character is left. Numbering, references, the screen, the gate and the Word file all read this one
// answer, so a paragraph counted is a paragraph printed.
import { hasVisibleText } from './visibleText';
import { scrubExportText } from './exportRefs';

export const printsAfterCleanup = (text: string): boolean =>
  hasVisibleText(scrubExportText(text).text);

export const paragraphPrints = (paragraph: { readonly text: string }): boolean =>
  printsAfterCleanup(paragraph.text);
