// S2-7: what the notice and the credit must never do: show markup as markup, link a script address, show a logo the
// owner did not supply, or show an English word to a Hindi reader.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { IkCredit, IkNotConnected } from './IkNotice';

const w = (key: string): string => s2CiteWords[key]?.en ?? key;

describe('IkCredit: the address it links', () => {
  it('links a web address in either case and opens it away from this page', () => {
    render(<IkCredit attribution={{ text: 'Source', url: 'HTTPS://ik.example/doc' }} />);
    const link = screen.getByRole('link', { name: 'Source' });
    expect(link).toHaveAttribute('href', 'HTTPS://ik.example/doc');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toMatch(/noreferrer/);
    expect(link.getAttribute('rel')).toMatch(/noopener/);
  });

  it('refuses every address that is not http or https', () => {
    for (const url of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<b>x</b>',
      'file:///etc/passwd', '//evil.example/x', 'https://', '  ', '/relative/path']) {
      const { unmount } = render(<IkCredit attribution={{ text: 'Credit', url }} />);
      expect(screen.queryByRole('link')).toBeNull();
      expect(screen.getByText('Credit')).toBeInTheDocument();
      unmount();
    }
  });
});

describe('IkCredit: the words it shows', () => {
  it('shows attribution text holding markup as text, never as markup', () => {
    const { container } = render(<IkCredit attribution={{ text: '<b>Credit</b> &amp; source', url: 'https://ik.example' }} />);
    const link = screen.getByRole('link', { name: '<b>Credit</b> &amp; source' });
    expect(link.querySelector('b')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(link.textContent).toBe('<b>Credit</b> &amp; source');
  });

  it('falls back to its own words when the attribution sent no words', () => {
    render(<IkCredit attribution={{ text: '   ', url: 'https://ik.example' }} />);
    expect(screen.getByRole('link', { name: w('s2cite.ik.credit') })).toBeInTheDocument();
  });
});

describe('IkCredit: the logo', () => {
  it('shows a logo the owner supplied from a web address or from this site only', () => {
    const { container, rerender } = render(<IkCredit attribution={null} logoUrl="https://owner.example/credit.svg" />);
    expect(screen.getByRole('img', { name: w('s2cite.ik.credit') }))
      .toHaveAttribute('src', 'https://owner.example/credit.svg');
    rerender(<IkCredit attribution={null} logoUrl="javascript:alert(1)" />);
    expect(container.querySelector('img')).toBeNull();
    rerender(<IkCredit attribution={null} logoUrl="//evil.example/credit.svg" />);
    expect(container.querySelector('img')).toBeNull();
    rerender(<IkCredit attribution={null} logoUrl="  " />);
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('the notice and the credit in Hindi', () => {
  it('reads wholly in Hindi, with no English left in a read-aloud attribute', () => {
    const { container } = renderHindi(<IkCredit attribution={null} logoUrl="/owner/credit.svg" />);
    expect(englishLeft(container)).toEqual([]);
    expect(container.querySelector('img')?.getAttribute('alt')).toBe(s2CiteWords['s2cite.ik.credit']?.hi);
  });

  it('keeps the notice one status line and no alert at all', () => {
    const { container } = renderHindi(<IkNotConnected />);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('the catalogue names the credit and the notice need', () => {
  it('carries both streams of words in English and Hindi', () => {
    for (const key of ['s2cite.ik.not_connected', 's2cite.ik.meanwhile', 's2cite.ik.credit']) {
      const entry = s2CiteWords[key];
      expect(entry?.en.trim()).toBeTruthy();
      expect(entry?.hi.trim()).toBeTruthy();
      expect(entry?.hi).toMatch(/[\u0900-\u097F]/);
    }
  });
});
