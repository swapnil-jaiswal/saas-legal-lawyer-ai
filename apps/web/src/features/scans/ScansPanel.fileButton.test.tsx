// The file picker of the scans panel reads in the interface language: the browser's own "Choose Files" button and
// "No file chosen" words are never on the screen.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { ScansPanel } from './ScansPanel';

const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);

describe('ScansPanel file picker', () => {
  it('is a Hindi button that opens the hidden file input', () => {
    render(<ScansPanel t={hi} title="Invented writ" save={vi.fn()} onClose={vi.fn()} />);
    const input = screen.getByLabelText(hi('scans.add')) as HTMLInputElement;
    expect(input.className).toContain('visually-hidden');
    const opened = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: hi('scans.add') }));
    expect(opened).toHaveBeenCalledTimes(1);
  });
});
