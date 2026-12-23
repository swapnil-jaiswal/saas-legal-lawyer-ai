// The wide-screen one-topic view asks "Not applicable" as a pressed button: pressing it again clears the mark, as the
// narrow checkbox does.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InterviewAnswer } from '@arzi/core/matter';
import type { InterviewProps } from '../../contract';
import { Interview } from './Interview';

const WIDE_MATCH_MEDIA = ((query: string): MediaQueryList => ({
  matches: true,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
} as unknown as MediaQueryList)) as typeof window.matchMedia;

describe('Interview wide screen: Not applicable is a toggle', () => {
  const win = window as unknown as Record<string, unknown>;
  let originalMatchMedia: unknown;
  beforeEach(() => {
    originalMatchMedia = win.matchMedia;
    win.matchMedia = WIDE_MATCH_MEDIA;
  });
  afterEach(() => {
    if (originalMatchMedia === undefined) delete win.matchMedia;
    else win.matchMedia = originalMatchMedia;
  });

  it('clears notApplicable when the pressed button is pressed again', async () => {
    const onAnswer = vi.fn();
    const answers: InterviewAnswer[] = [{ key: 'territorial_jurisdiction', answer: '', notApplicable: true,
      answeredAt: '2026-01-02T10:00:00.000Z' }];
    render(<Interview answers={answers} mode="interview" onModeChange={vi.fn()} onAnswer={onAnswer}
      stay={{ sought: false, interimRelief: '' }} onStayChange={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Not applicable' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button);
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({
      key: 'territorial_jurisdiction', notApplicable: false,
    }));
  });
});
