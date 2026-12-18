import { createElement } from 'react';
import { ICON_SHAPES } from './icons';
import type { IconName } from './icons';

/**
 * A small line icon that sits beside a word. It is decoration: a screen reader skips it and it never takes focus, so the
 * name of a button or heading stays exactly its words.
 */
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICON_SHAPES[name].map(([tag, attrs], index) => createElement(tag, { key: index, ...attrs }))}
    </svg>
  );
}
