import { describe, expect, it } from 'vitest';
import { shushaEdit, shushaToUnicode } from './hindiShusha';

describe('Shusha: a typed matra beside an existing Devanagari matra', () => {
  it('keeps both the existing matra and the typed key', () => {
    expect(shushaToUnicode('राa')).toBe('राा');
    expect(shushaEdit('राa', 3).text).toBe('राा');
    expect(shushaToUnicode('aा')).toBe('ाा');
  });
});
