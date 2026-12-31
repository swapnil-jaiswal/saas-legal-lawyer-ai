// Touch targets on the Questions step (Interview): the tick box row and its label take the phone row height
// (--tap-row, 48 px on a phone), so "Not applicable" and "Stay sought" are at least 44 px high at 360 px.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { InterviewProps } from '../../contract';
import { Interview } from './Interview';

const props: InterviewProps = {
  answers: [], mode: 'full_form', onModeChange: vi.fn(), onAnswer: vi.fn(),
  stay: { sought: false, interimRelief: '' }, onStayChange: vi.fn(),
};

describe('Interview touch targets', () => {
  it('a tick box label takes the phone row height', () => {
    render(<Interview {...props} />);
    const ticks = screen.getAllByRole('checkbox', { name: /Not applicable|Stay sought/ });
    expect(ticks.length).toBeGreaterThan(1);
    for (const box of ticks) {
      const label = box.id === '' ? null : document.querySelector<HTMLLabelElement>('label[for="' + CSS.escape(box.id) + '"]');
      expect(label).not.toBeNull();
      expect(label!.style.minHeight).toBe('var(--tap-row, 24px)');
      expect(label!.parentElement!.style.minHeight).toBe('var(--tap-row, 32px)');
    }
  });
});
