// A piece of the advocate's text with a word marked in it. The text is always shown whole and once: a mark that does
// not fit, or that crosses an earlier one, is passed over.
import type { ReactNode } from 'react';
import type { MarkedText } from './contract';

export const MarkedSentence = ({ piece }: { piece: MarkedText }) => {
  const { text } = piece;
  const marks = piece.marks
    .filter(([start, end]) => Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= text.length)
    .sort((a, b) => a[0] - b[0]);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of marks) {
    if (start < at) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<mark key={start} className="case-names__mark">{text.slice(start, end)}</mark>);
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
};
