// One shared test for "does this stored paragraph print". The export clean-up takes out the delimiters the file never
// prints ("[[ ]]" loses its brackets and becomes a space) and the shared visible-character test then decides whether
// any visible character is left. Numbering, references, the screen, the gate and the Word file all read this one
// answer, so a paragraph counted is a paragraph printed.
import { hasVisibleText } from './visibleText';
import { scrubExportText } from './exportRefs';

// Characters XML 1.0 forbids (docxXml.ts) are dropped before the Word file is written, so a paragraph of only these
// prints nothing there either.
const xmlForbidden = (code: number): boolean => (code < 0x20 && code !== 0x9 && code !== 0xa && code !== 0xd)
  || (code >= 0xd800 && code <= 0xdfff) || code === 0xfffe || code === 0xffff;

const withoutForbidden = (text: string): string => {
  let out = '';
  for (const ch of text) if (!xmlForbidden(ch.codePointAt(0) ?? 0)) out += ch;
  return out;
};

export const printsAfterCleanup = (text: string): boolean =>
  hasVisibleText(withoutForbidden(scrubExportText(text).text));

export const paragraphPrints = (paragraph: { readonly text: string }): boolean =>
  printsAfterCleanup(paragraph.text);
