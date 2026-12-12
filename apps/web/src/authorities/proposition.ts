// The sentence a claim sits in, for a marker that stands after the full stop.
// The shared proposition rule asks for the sentence holding the marker; when the marker follows the
// closing full stop there is none, so the sentence it follows is the claim. Citation markers are taken
// out, whitespace is collapsed, as in the shared rule.
import { CITE_MARKER_SOURCE } from '@arzi/core/citations';

const MARKER = new RegExp(CITE_MARKER_SOURCE, 'g');
const SENTENCE_END = new Set(['.', '!', '?']);

export const precedingSentence = (text: string, at: number): string => {
  const before = text.slice(0, Math.max(0, Math.min(at, text.length)));
  const end = before.replace(/\s+$/, '').length;
  let start = 0;
  for (let i = end - 2; i >= 0; i -= 1) {
    if (SENTENCE_END.has(text.charAt(i)) && /\s/.test(text.charAt(i + 1))) {
      start = i + 1;
      break;
    }
  }
  return before.slice(start, end)
    .replace(MARKER, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
};

/** The shared rule first; the sentence before the marker when it finds nothing to stand on. */
export const propositionAt = (text: string, at: number, shared: (text: string, at: number) => string): string => {
  const found = shared(text, at);
  return found.trim() === '' ? precedingSentence(text, at) : found;
};
