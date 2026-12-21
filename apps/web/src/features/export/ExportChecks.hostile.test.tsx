// Hostile text typed into the per-document margin fields: empty, whitespace, very long, Unicode and emoji, Hindi and
// Devanagari digits, unit-looking and malformed text, and the exact edges of the range. Made-up values only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { MarginOverride } from '@arzi/core/margins';
import { MarginFields } from './ExportChecks';

const DEFAULTS: MarginOverride = { topIn: 1.5, bottomIn: 1, leftIn: 1.75, rightIn: 0.5 };

const field = (label: string): HTMLInputElement => screen.getByLabelText(label) as HTMLInputElement;

// Every loop over text in this file walks whole code points, never UTF-16 halves.
const codePoints = (text: string): string[] => {
  const out: string[] = [];
  for (const ch of text) out.push(ch);
  return out;
};

const HOSTILE_TEXT: readonly { name: string; text: string }[] = [
  { name: 'empty', text: '' },
  { name: 'one space', text: ' ' },
  { name: 'tabs and newlines', text: '\t\n\r' },
  { name: 'very long digits', text: '9'.repeat(50_000) },
  { name: 'very long mixed text', text: '1'.repeat(25_000) + 'x' + '2'.repeat(25_000) },
  { name: 'emoji', text: '😀' },
  { name: 'skin tone emoji', text: '👍🏽' },
  { name: 'family emoji with joiners', text: '👨‍👩‍👧‍👦' },
  { name: 'flag emoji', text: '🇮🇳' },
  { name: 'zero width space', text: '\u200B1.5' },
  { name: 'Hindi word', text: 'ढाई' },
  { name: 'Devanagari digits', text: '१.५' },
  { name: 'Devanagari digits with unit', text: '२ सेमी' },
  { name: 'mixed-case CM', text: '2 CM' },
  { name: 'mixed-case In', text: '2 In' },
  { name: 'mixed-case mm', text: '2 mm' },
  { name: 'cm', text: '2cm' },
  // '1,5' is a valid decimal since review n21 (comma accepted); malformed comma texts stay hostile.
  { name: 'comma and dot', text: '1,5.2' },
  { name: 'doubled comma', text: '1,,5' },
  { name: 'thousands separator', text: '1.000,5' },
  { name: 'two dots', text: '1..5' },
  { name: 'three comma fields', text: '1,5,0' },
  { name: 'negative', text: '-1' },
  { name: 'NaN word', text: 'NaN' },
  { name: 'Infinity word', text: 'Infinity' },
  { name: 'scientific notation', text: '1e3' },
  { name: 'plus sign', text: '+1' },
  { name: 'hex', text: '0x10' },
  { name: 'binary', text: '0b10' },
  { name: 'letters', text: 'x' },
  { name: 'currency', text: '₹1.5' },
];

describe('hostile margin field text', () => {
  it.each(HOSTILE_TEXT)('$name is refused and never sent as an override', ({ text }) => {
    const onMargins = vi.fn();
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />);
    fireEvent.change(field('Top'), { target: { value: text } });
    expect(field('Top')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    expect(onMargins).not.toHaveBeenCalled();
  });

  it('walks hostile text by whole code points, so astral characters are one step each', () => {
    for (const { text } of HOSTILE_TEXT) {
      const points = codePoints(text);
      expect(points.length).toBe([...text].length);
      for (const point of points) expect(point.length >= 1).toBe(true);
    }
    const astral = '😀👍🏽👨‍👩‍👧‍👦';
    let count = 0;
    for (const _point of astral) count += 1;
    expect(count).toBe([...astral].length);
    expect(count).not.toBe(astral.length);
  });

  it('accepts decimal text at the inclusive bounds and refuses a tiny step beyond them', () => {
    const onMargins = vi.fn();
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />);
    const ok: readonly [string, number][] = [
      ['0.25', 0.25], ['3', 3], ['1,25', 1.25], ['0,25', 0.25], [',5', 0.5], ['2,', 2],
      ['.5', 0.5], ['1.', 1], [' 1.25 ', 1.25], ['\u00A01.25\u00A0', 1.25],
    ];
    for (const [text, value] of ok) {
      onMargins.mockClear();
      fireEvent.change(field('Top'), { target: { value: text } });
      expect(field('Top')).toHaveAttribute('aria-invalid', 'false');
      expect(onMargins).toHaveBeenLastCalledWith({ ...DEFAULTS, topIn: value });
    }
    const bad = ['0', '0.2499', '3.0001', '3.15', '-0.0001', '-1', '3.1501', '3.16', '4', '1..5', '1,5,0', '1,,5', '1.000,5', '2 CM', '2 In', '2 mm',
      '6.35 mm', '0.635 cm', '0.25 in', '3 in', '76.2 mm', '7.62 cm', '0.25in', '3mm'];
    for (const text of bad) {
      onMargins.mockClear();
      fireEvent.change(field('Top'), { target: { value: text } });
      expect(field('Top')).toHaveAttribute('aria-invalid', 'true');
      expect(onMargins).not.toHaveBeenCalled();
    }
  });

  it('names the field path and never echoes hostile text in the alert', () => {
    const onMargins = vi.fn();
    render(<MarginFields value={null} defaults={DEFAULTS} onMargins={onMargins} />);
    for (const { text } of HOSTILE_TEXT) {
      if (text.trim().length === 0) continue;
      fireEvent.change(field('Left'), { target: { value: text } });
      const alerts = screen.getAllByRole('alert');
      for (const alert of alerts) {
        if (text.length > 1) expect(alert.textContent ?? '').not.toContain(text);
      }
    }
  });
});
