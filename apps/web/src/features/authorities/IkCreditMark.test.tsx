// The credit logo: the two files the owner placed in public/credits/, at exactly their own sizes, and the words that
// stay when a file is missing. Their terms: the logo whole and never altered, the words with it, and no dark-mode or
// filter change — the stylesheet chooses which file stands at which width and nothing else.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { IK_CREDIT_LOGOS, IkCreditMark } from './IkNotice';

const w = (key: string): string => s2CiteWords[key]?.en ?? key;

describe('IkCreditMark: the two files', () => {
  it('draws the owner files at the exact sizes they were made, with the required alternative text', () => {
    render(<IkCreditMark />);
    const images = screen.getAllByRole('img', { name: 'Powered by IKanoon' });
    expect(images).toHaveLength(2);
    const desktop = images.find((image) => image.getAttribute('src') === IK_CREDIT_LOGOS.desktop.src);
    const mobile = images.find((image) => image.getAttribute('src') === IK_CREDIT_LOGOS.mobile.src);
    expect(desktop).toBeDefined();
    expect(mobile).toBeDefined();
    expect(desktop?.getAttribute('width')).toBe('150');
    expect(desktop?.getAttribute('height')).toBe('61');
    expect(mobile?.getAttribute('width')).toBe('28');
    expect(mobile?.getAttribute('height')).toBe('42');
    // Neither is ever shrunk or stretched by the markup: no style and no max-width on either file.
    expect(desktop?.getAttribute('style')).toBeNull();
    expect(mobile?.getAttribute('style')).toBeNull();
  });

  it('carries the two paths and their sizes in one constant, as their own pixels', () => {
    expect(IK_CREDIT_LOGOS).toEqual({
      desktop: { src: '/credits/ikanoon-desktop.png', width: 150, height: 61 },
      mobile: { src: '/credits/ikanoon-mobile.png', width: 28, height: 42 },
    });
  });

  it('chooses one file by class at each width, never by a script', () => {
    const { container } = render(<IkCreditMark />);
    const ground = container.querySelector('.ik-credit-mark__ground');
    expect(ground).not.toBeNull();
    expect(container.querySelectorAll('.ik-credit-mark__desktop')).toHaveLength(1);
    expect(container.querySelectorAll('.ik-credit-mark__mobile')).toHaveLength(1);
    // Every image sits on the light ground, and nothing else is drawn with it.
    expect(ground?.querySelectorAll('img')).toHaveLength(2);
  });
});

describe('IkCreditMark: the words', () => {
  it('falls back to the words when a file cannot be loaded', () => {
    const { container } = render(<IkCreditMark showWords={false} />);
    const first = container.querySelector('img');
    expect(first).not.toBeNull();
    fireEvent.error(first as HTMLImageElement);
    // The words a panel would not have printed alone are printed now: only the file was missing.
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: w('s2cite.ik.credit') })).toHaveAttribute('href', 'https://indiankanoon.org/');
  });

  it('links the relay words and its address when it sent them, and never a script address', () => {
    const { unmount } = render(<IkCreditMark attribution={{ text: 'Source: Indian Kanoon', url: 'https://indiankanoon.org/' }} />);
    expect(screen.getByRole('link', { name: 'Source: Indian Kanoon' })).toHaveAttribute('href', 'https://indiankanoon.org/');
    unmount();
    render(<IkCreditMark attribution={{ text: 'Credit', url: 'javascript:alert(1)' }} />);
    expect(screen.getByRole('link', { name: 'Credit' })).toHaveAttribute('href', 'https://indiankanoon.org/');
  });

  it('prints the words once only where the panel already prints them', () => {
    render(<IkCreditMark attribution={{ text: 'Source attribution', url: 'https://example.com/source' }} showWords={false} />);
    expect(screen.queryByRole('link', { name: 'Source attribution' })).toBeNull();
    expect(screen.getAllByRole('img', { name: 'Powered by IKanoon' })).toHaveLength(2);
  });
});

describe('IkCreditMark in Hindi', () => {
  it('reads wholly in Hindi, the alternative text included', () => {
    const { container } = renderHindi(<IkCreditMark />);
    expect(englishLeft(container)).toEqual([]);
    expect(screen.getAllByRole('img', { name: s2CiteWords['s2cite.ik.logo_alt']?.hi ?? '' })).toHaveLength(2);
  });
});
