// A paragraph shows text on paper only if something is left once the export sweeps its leftover placeholder marks: a
// paragraph of only "}}" or "[[]]" prints nothing, so like a paragraph with no text it takes no number and no gap.
import { scrubExportText } from './exportRefs';
import { hasVisibleText } from './visibleText';

export const showsText = (text: string): boolean => hasVisibleText(scrubExportText(text).text);
