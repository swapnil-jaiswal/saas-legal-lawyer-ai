import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InterviewAnswer } from '@arzi/core/matter';
import { Interview } from './Interview';

const WIDE = ((query: string) => ({ matches: true, media: query, onchange: null, addListener: () => {},
  removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
let original: unknown;
beforeEach(() => { const w = window as unknown as Record<string, unknown>; original = w.matchMedia; w.matchMedia = WIDE; });
afterEach(() => { const w = window as unknown as Record<string, unknown>; if (original === undefined) delete w.matchMedia; else w.matchMedia = original; });

const stay = { sought: false, interimRelief: '' };

describe('wide interview toggles', () => {
  it('Not applicable, once pressed, can be turned off again', async () => {
    const onAnswer = vi.fn();
    const answers: InterviewAnswer[] = [{ key: 'territorial_jurisdiction', answer: '', notApplicable: true, answeredAt: '2026-01-02T10:00:00.000Z' } as InterviewAnswer];
    render(<Interview answers={answers} mode="interview" onModeChange={vi.fn()} onAnswer={onAnswer} stay={stay} onStayChange={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'Not applicable' });
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(btn);
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ key: 'territorial_jurisdiction', notApplicable: false }));
  });
});
