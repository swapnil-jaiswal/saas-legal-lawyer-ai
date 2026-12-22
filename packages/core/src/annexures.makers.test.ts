// The label makers are kept by the style's plain fields only, and their number is bounded.
import { describe, expect, it } from 'vitest';
import { annexureLabelMaker } from './annexures';

const format = (n: number, style: { prefix: string; upper?: boolean }): string =>
  `${style.prefix}${style.upper === true ? String(n).toUpperCase() : String(n)}`;

describe('annexure label makers', () => {
  it('gives the same maker for two styles with the same plain fields', () => {
    const a = annexureLabelMaker('Annexure {n}', format, { prefix: 'P-', upper: true });
    const b = annexureLabelMaker('Annexure {n}', format, { upper: true, prefix: 'P-' });
    expect(b).toBe(a);
    expect(a(3)).toBe('Annexure P-3');
  });

  it('gives another maker when a plain field differs', () => {
    const a = annexureLabelMaker('Annexure {n}', format, { prefix: 'P-' });
    const b = annexureLabelMaker('Annexure {n}', format, { prefix: 'R-' });
    expect(b).not.toBe(a);
    expect(b(2)).toBe('Annexure R-2');
  });

  it('keeps no maker for a style with a nested value, and each one still labels by its own style', () => {
    const nested = (n: number, style: { inner: { prefix: string } }): string => `${style.inner.prefix}${n}`;
    const a = annexureLabelMaker('Annexure {n}', nested, { inner: { prefix: 'A-' } });
    const b = annexureLabelMaker('Annexure {n}', nested, { inner: { prefix: 'B-' } });
    expect(a(1)).toBe('Annexure A-1');
    expect(b(1)).toBe('Annexure B-1');
    expect(annexureLabelMaker('Annexure {n}', nested, { inner: { prefix: 'A-' } })).not.toBe(a);
  });

  it('stays correct past the bound of kept makers', () => {
    const fresh = (n: number, style: { prefix: string }): string => `${style.prefix}${n}`;
    const first = annexureLabelMaker('Annexure {n}', fresh, { prefix: 'X0-' });
    for (let i = 1; i <= 40; i += 1) {
      expect(annexureLabelMaker('Annexure {n}', fresh, { prefix: `X${i}-` })(i)).toBe(`Annexure X${i}-${i}`);
    }
    const again = annexureLabelMaker('Annexure {n}', fresh, { prefix: 'X0-' });
    expect(again).not.toBe(first);
    expect(again(5)).toBe('Annexure X0-5');
  });
});
