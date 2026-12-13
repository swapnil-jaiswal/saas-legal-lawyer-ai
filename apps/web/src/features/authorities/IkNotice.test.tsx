import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { IkCredit, IkNotConnected } from './IkNotice';

const w = (key: string): string => s2CiteWords[key]?.en ?? key;

describe('IkNotConnected', () => {
  it('says search is not connected yet and what to do meanwhile, as a status not an alert', () => {
    render(<IkNotConnected />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(w('s2cite.ik.not_connected'));
    expect(status).toHaveTextContent(w('s2cite.ik.meanwhile'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('reads wholly in Hindi', () => {
    const { container } = renderHindi(<IkNotConnected />);
    expect(englishLeft(container)).toEqual([]);
  });
});

describe('IkCredit', () => {
  it('shows the attribution the relay sent as a link that opens safely', () => {
    render(<IkCredit attribution={{ text: 'Source: Indian Kanoon', url: 'https://indiankanoon.org/' }} />);
    const link = screen.getByRole('link', { name: 'Source: Indian Kanoon' });
    expect(link).toHaveAttribute('href', 'https://indiankanoon.org/');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
  });
  it('falls back to its own words when there is no attribution yet', () => {
    render(<IkCredit attribution={null} />);
    expect(screen.getByText(w('s2cite.ik.credit'))).toBeInTheDocument();
  });
  it('never links to an address that is not http or https', () => {
    render(<IkCredit attribution={{ text: 'Credit', url: 'javascript:alert(1)' }} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Credit')).toBeInTheDocument();
  });
  it('shows a logo only when the owner supplies one, with the credit as its text', () => {
    const { container, rerender } = render(<IkCredit attribution={null} />);
    expect(container.querySelector('img')).toBeNull();
    rerender(<IkCredit attribution={null} logoUrl="/owner/credit.svg" />);
    expect(screen.getByRole('img', { name: w('s2cite.ik.credit') })).toHaveAttribute('src', '/owner/credit.svg');
  });
});
