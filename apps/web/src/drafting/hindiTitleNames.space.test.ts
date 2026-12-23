// A name hidden after a Hindi title comes back exactly as it stood: no space is taken into the hidden words, so
// putting the name back never adds one. Invented names only.
import { describe, expect, it } from 'vitest';
import { mask, unmask } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { withHindiTitleHidden } from './hindiTitleNames';

const base = (original: string): MaskMap =>
  ({ entries: [{ original, token: '[[PARTY_1]]', hidden: true }] }) as unknown as MaskMap;

describe('a name hidden after a Hindi title', () => {
  it.each([
    ['श्री ज़ोरवन', 'श्री ज़ोरवन क्विलफ़ेदर ने कहा।'],
    ['अधिवक्ता मीरा', 'अधिवक्ता मीरा कुमार ने कहा।'],
  ])('comes back with the same spaces when the map holds %s', (held, text) => {
    const map = withHindiTitleHidden(base(held), [text]);
    for (const entry of map.entries) expect(entry.original).toBe(entry.original.trim());
    expect(unmask(mask(text, map), map)).toBe(text);
  });
});
