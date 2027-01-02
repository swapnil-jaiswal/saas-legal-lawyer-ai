// Where the keyboard stands once the send preview goes away: "Confirm and send" closes it while the button that opened
// it is waiting for the answer, or has been taken off the card, so it cannot take the focus back.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { SendPreview } from './SendPreview';

const BODY = JSON.stringify({ task: 'draft_section', matterId: 'd-1', requestId: 'r-1', sectionId: 'grounds' });

const Card = ({ after }: { after: 'disabled' | 'gone' }) => {
  const [step, setStep] = useState<'idle' | 'preview' | 'sent'>('idle');
  return (
    <>
      {step === 'preview' ? (
        <SendPreview json={BODY} outOfDate={false} busy={false} busyReason={null} omitted={null}
          onConfirm={() => setStep('sent')} onCancel={() => setStep('idle')} onRefresh={vi.fn()} />
      ) : null}
      <section aria-label="Grounds">
        {step === 'sent' && after === 'gone' ? null : (
          <button type="button" disabled={step === 'sent'} onClick={() => setStep('preview')}>Draft this section</button>
        )}
      </section>
    </>
  );
};

describe('SendPreview: the focus after Confirm and send', () => {
  it.each(['disabled', 'gone'] as const)('goes to the card when the opening button is %s', (after) => {
    render(<Card after={after} />);
    const open = screen.getByRole('button', { name: 'Draft this section' });
    open.focus();
    fireEvent.click(open);
    const confirm = screen.getAllByRole('button', { name: 'Confirm and send' })[0]!;
    confirm.focus();
    fireEvent.click(confirm);
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Grounds' }));
  });
});
