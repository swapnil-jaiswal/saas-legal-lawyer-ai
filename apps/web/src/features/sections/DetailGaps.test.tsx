// The list above the Facts section: what it says, the two things the advocate can do, and the Hindi words, with the
// detail itself (a real name, on the device) left exactly as the fact writes it.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { DetailGap } from '@arzi/core/factDetails';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { DetailGaps } from './DetailGaps';

const gap = (over: Partial<DetailGap> = {}): DetailGap => ({
  key: 'place|exampur',
  kind: 'place',
  detail: 'Exampur',
  from: '…The land is in village Exampur and village Rampur.…',
  factId: 'f1',
  fingerprint: 'a1b2c3d4e5f60718',
  ...over,
});

describe('DetailGaps', () => {
  it('draws nothing at all when every detail is in the draft', () => {
    const { container } = render(<DetailGaps gaps={[]} leftOutCount={0} onLeaveOut={vi.fn()} onBringBack={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  it('names the detail, the fact it comes from, and offers to leave it out', () => {
    const onLeaveOut = vi.fn();
    render(<DetailGaps gaps={[gap()]} leftOutCount={0} onLeaveOut={onLeaveOut} onBringBack={vi.fn()} />);
    const panel = screen.getByRole('region', { name: 'These details are in your facts but not in this draft' });
    expect(within(panel).getByText(/^place: Exampur$/u)).toBeTruthy();
    expect(within(panel).getByText(/The land is in village Exampur/u)).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Leave it out' }));
    expect(onLeaveOut).toHaveBeenCalledWith(expect.objectContaining({ key: 'place|exampur' }));
  });

  it('says a detail of the notes comes from the notes', () => {
    render(<DetailGaps gaps={[gap({ factId: null, from: '' })]} leftOutCount={0} onLeaveOut={vi.fn()} onBringBack={vi.fn()} />);
    expect(screen.getByText('From your notes')).toBeTruthy();
  });

  it('counts what is left out and offers it back', () => {
    const onBringBack = vi.fn();
    render(<DetailGaps gaps={[]} leftOutCount={2} onLeaveOut={vi.fn()} onBringBack={onBringBack} />);
    expect(screen.getByText('2 details are left out of this draft.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show them again' }));
    expect(onBringBack).toHaveBeenCalledTimes(1);
  });

  it('reads the panel in Hindi and keeps the name the fact wrote', () => {
    const { container } = renderHindi(
      <DetailGaps gaps={[gap({ kind: 'number', detail: 'Khasra 123/2' })]} leftOutCount={1}
        onLeaveOut={vi.fn()} onBringBack={vi.fn()} />,
    );
    expect(screen.getByText(/^संख्या: Khasra 123\/2$/u)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'इसे छोड़ दें' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'फिर दिखाएँ' })).toBeTruthy();
    // The detail and the quoted fact are the advocate's own words and are never translated.
    expect(englishLeft(container, ['Khasra 123/2', /…The land is in village Exampur and village Rampur\.…/u])).toEqual([]);
  });
});
