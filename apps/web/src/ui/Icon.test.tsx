import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Icon } from './Icon';
import { ICON_SHAPES } from './icons';
import type { IconName } from './icons';

describe('Icon', () => {
  it('adds nothing to the name of the button it sits in and cannot take focus', () => {
    render(
      <button type="button">
        <Icon name="plus" />
        New draft
      </button>,
    );
    const svg = screen.getByRole('button', { name: 'New draft' }).querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.childElementCount).toBeGreaterThan(0);
  });

  it('draws every icon in the list', () => {
    for (const name of Object.keys(ICON_SHAPES) as IconName[]) {
      const { container, unmount } = render(<Icon name={name} size={16} />);
      expect(container.querySelector('svg')!.childElementCount, name).toBe(ICON_SHAPES[name].length);
      unmount();
    }
  });
});
