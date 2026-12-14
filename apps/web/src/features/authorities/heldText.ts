// Text that would leave for a search or a support check is held when it still shows a part of a party's name, a
// telephone or an Aadhaar-like number. The warning names what is visible, never the digits of a number.
import type { MaskMap } from '@arzi/core/masking';
import { previewMask, visibleNameParts } from '@arzi/core/masking';
import type { Party } from '@arzi/core/matter';

export interface HeldText {
  names: string[];
  numbers: ('phone' | 'aadhaar_like')[];
}

type NamedParty = Pick<Party, 'id' | 'name' | 'aliases' | 'hidden'>;

export const heldTextOf = (text: string, map: MaskMap, parties: NamedParty[]): HeldText | null => {
  const preview = previewMask(text, map);
  const names = [...new Set(visibleNameParts(preview.masked, parties).map((part) => part.word))];
  const numbers = [...preview.warnings];
  if (names.length === 0 && numbers.length === 0) return null;
  return { names, numbers };
};
