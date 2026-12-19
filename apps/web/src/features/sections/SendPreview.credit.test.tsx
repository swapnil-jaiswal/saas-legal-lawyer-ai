// GX3 part C: the send preview shows a passage of Indian Kanoon, so it shows the credit there, once, above the body.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SendPreview } from './SendPreview';

const PASSAGE = 'a passage of the invented judgment about notice';
const TITLE = 'Invented Board v. Invented Clerk';
const CITATION = '(2031) 4 ZQX 912';
const bodyWith = (over: Record<string, unknown>): string => JSON.stringify({
  task: 'draft_section', matterId: 'd-1', requestId: 'r-1', sectionId: 'grounds', ...over,
});
const BODY = bodyWith({ authorities: [{ id: 'a1', title: TITLE, citation: CITATION,
  passages: [{ id: 'p1', text: PASSAGE }] }] });
const NO_PASSAGE = bodyWith({ authorities: [{ id: 'a1', title: 'Invented Board v. Invented Clerk', citation: '(2031) 4 ZQX 912',
  passages: [] }] });

const props = (over: Partial<Parameters<typeof SendPreview>[0]> = {}) => ({
  json: BODY, outOfDate: false, busy: false, busyReason: null, omitted: null,
  onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), ...over,
});

describe('SendPreview: the Indian Kanoon credit', () => {
  it('stands once above the body when the body carries a marked passage', () => {
    const { container } = render(<SendPreview {...props()} />);
    const grounds = Array.from(container.querySelectorAll('.ik-credit-mark__ground'));
    expect(grounds).toHaveLength(1);
    // Decision 6.10: the exact body is behind its fold; the credit stands above it, fold open or closed.
    fireEvent.click(screen.getByRole('button', { name: 'View exact technical text' }));
    const pre = screen.getByLabelText('Body to be sent');
    expect((grounds[0] as Element).compareDocumentPosition(pre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Powered by Indian Kanoon' });
    expect(link).toHaveAttribute('href', 'https://indiankanoon.org/');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('draws no credit for a body with no passage of the service', () => {
    const { container } = render(<SendPreview {...props({ json: NO_PASSAGE })} />);
    expect(container.querySelector('.ik-credit-mark__ground')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Powered by Indian Kanoon' })).toBeNull();
  });

  it('credits a single passage body too', () => {
    const { container } = render(<SendPreview {...props({ json: bodyWith({ task: 'support_check', passage: PASSAGE }) })} />);
    expect(container.querySelector('.ik-credit-mark__ground')).not.toBeNull();
  });

  it('reads the credit in Hindi, with no English credit left', () => {
    renderHindi(<SendPreview {...props()} />);
    expect(screen.getByRole('link', { name: 'इंडियन कानून द्वारा संचालित' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Powered by Indian Kanoon' })).toBeNull();
    // The readable parts are in Hindi; the body's own words (the judgment title, its citation and the passage) are
    // data and stay as sent. They are named here so nothing else English is left.
    expect(screen.getByRole('heading', { name: 'तैयार किया जाने वाला खंड' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'उद्धृत अंश' })).toBeInTheDocument();
    expect(englishLeft(document.body, [BODY, TITLE, CITATION, PASSAGE])).toEqual([]);
  });
});
