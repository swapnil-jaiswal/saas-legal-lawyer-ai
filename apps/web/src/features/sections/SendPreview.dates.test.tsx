// The pre-send preview reads the day the request carries in its body in words, never as YYYY-MM-DD, in both
// languages; the body itself is not changed.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { renderHindi } from '../../i18n/testing';
import { SendPreview } from './SendPreview';

const BODY = '{"task":"draft_section","maskedText":"[[PARTY_1]] was dismissed.","today":"2026-12-30"}';

const setup = (hindi = false) => {
  const props = { json: BODY, outOfDate: false, busy: false, busyReason: null, omitted: null,
    onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn() };
  if (hindi) renderHindi(<SendPreview {...props} />);
  else render(<SendPreview {...props} />);
  return props;
};

// The exact body behind its fold keeps the bytes sent, ISO day included; the readable view must not show it.
const isoInReadableView = (): Element[] => screen.queryAllByText(/2026-12-30/).filter((el) => el.closest('pre') === null);

describe('SendPreview date line', () => {
  it('writes the day sent in words, and the readable view shows it in words too', () => {
    setup();
    expect(screen.getByText('Today’s date sent with this request: 30 Dec 2026.')).toBeInTheDocument();
    expect(screen.getByText('30 Dec 2026')).toBeInTheDocument();
    expect(isoInReadableView()).toEqual([]);
  });

  it('writes the day in words in Hindi, with the Hindi month', () => {
    setup(true);
    expect(screen.getByText('इस अनुरोध के साथ भेजी गई आज की तिथि: 30 दिसम्बर 2026।')).toBeInTheDocument();
    expect(screen.getByText('30 दिसम्बर 2026')).toBeInTheDocument();
    expect(isoInReadableView()).toEqual([]);
    cleanup();
  });
});
