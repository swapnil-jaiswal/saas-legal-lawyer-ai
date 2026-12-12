import { describe, expect, it } from 'vitest';
import { tabIndexOf, tabStop } from './tabKeys';

describe('tabIndexOf', () => {
  it('moves by one with the arrow keys and wraps at both ends', () => {
    expect(tabIndexOf('ArrowRight', 0, 5)).toBe(1);
    expect(tabIndexOf('ArrowRight', 4, 5)).toBe(0);
    expect(tabIndexOf('ArrowLeft', 0, 5)).toBe(4);
    expect(tabIndexOf('ArrowLeft', 3, 5)).toBe(2);
    expect(tabIndexOf('ArrowDown', 1, 5)).toBe(2);
    expect(tabIndexOf('ArrowUp', 0, 5)).toBe(4);
  });

  it('Home goes to the first tab and End to the last', () => {
    expect(tabIndexOf('Home', 3, 5)).toBe(0);
    expect(tabIndexOf('End', 1, 5)).toBe(4);
  });

  it('leaves every other key alone', () => {
    expect(tabIndexOf('Enter', 1, 5)).toBeNull();
    expect(tabIndexOf('Tab', 1, 5)).toBeNull();
    expect(tabIndexOf('a', 1, 5)).toBeNull();
  });

  it('a list with no tabs moves nowhere', () => {
    expect(tabIndexOf('ArrowRight', 0, 0)).toBeNull();
  });
});

describe('tabStop', () => {
  it('only the selected tab is in the tab order', () => {
    expect(tabStop(true)).toBe(0);
    expect(tabStop(false)).toBe(-1);
  });
});
