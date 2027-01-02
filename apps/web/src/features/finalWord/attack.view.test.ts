// Attack tests for the full final Word check, web path: the real check in the page and the words the screen shows.
// Every name, place, date, amount and sentence is invented. Each test builds a package and asks the real check.
import { describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { doc, para, writeDoc } from '@arzi/core/wordFull/testKit';
import type { DocSpec } from '@arzi/core/wordFull/testKit';
import type { PackageParts, WordCompare, WordItem } from '@arzi/core/wordFull/types';
import type { T } from '../../contractNext';
import { checkInPage } from './fullCheck';
import { neighbourContext, sideTokens } from './fullCheckView';

describe('web path: checkInPage and the screen words', () => {
  const t: T = (key, params) => translate('en', key, params);

  const screen = (result: WordCompare, item: WordItem, side: 'draft' | 'file'): string => {
    const tokens = sideTokens(t, item, side).map((token) => token.text).join('');
    const context = neighbourContext(result, item, side);
    return `${context.before}${tokens}${context.after}`;
  };

  it('the real check in the page shows a change with its words and its context, none lost or doubled', async () => {
    const sentence = 'alpha beta gamma delta epsilon zeta';
    const draft = writeDoc(doc(para(sentence)));
    const file = writeDoc(doc(para('alpha beta gomma delta epsilon zeta')));
    const outcome = await checkInPage(draft, file);
    expect(outcome.kind).toBe('result');
    if (outcome.kind !== 'result') return;
    const result = outcome.result;
    expect(result.state).toBe('differences');
    expect(result.items).toHaveLength(1);
    const item = result.items[0]!;
    expect(screen(result, item, 'draft')).toBe(sentence);
    expect(screen(result, item, 'file')).toBe('alpha beta gomma delta epsilon zeta');
  });

  it('a small whitespace-only change shows its marker and the surrounding words once each', async () => {
    const draft = writeDoc(doc(para('The sum of Rs. 5,000 is paid now.')));
    const file = writeDoc(doc(para('The sum of Rs.\u00a05,000 is paid now.')));
    const outcome = await checkInPage(draft, file);
    expect(outcome.kind).toBe('result');
    if (outcome.kind !== 'result') return;
    const result = outcome.result;
    expect(result.state).toBe('differences');
    const item = result.items[0]!;
    expect(sideTokens(t, item, 'draft').map((token) => token.text)).toEqual(['[space]']);
    expect(sideTokens(t, item, 'file').map((token) => token.text)).toEqual(['[no-break space]']);
    expect(screen(result, item, 'draft')).toBe('The sum of Rs.[space]5,000 is paid now.');
    expect(screen(result, item, 'file')).toBe('The sum of Rs.[no-break space]5,000 is paid now.');
  });

  it('a change at a paragraph boundary keeps every word of the context once', async () => {
    const draft = writeDoc(doc(para('alpha beta gamma'), para('delta epsilon zeta')));
    const file = writeDoc(doc(para('alpha beta gomma'), para('delta epsilon zeta')));
    const outcome = await checkInPage(draft, file);
    expect(outcome.kind).toBe('result');
    if (outcome.kind !== 'result') return;
    const result = outcome.result;
    expect(result.state).toBe('differences');
    const item = result.items[0]!;
    expect(screen(result, item, 'draft')).toBe('alpha beta gamma delta epsilon zeta');
    expect(screen(result, item, 'file')).toBe('alpha beta gomma delta epsilon zeta');
  });

  it('checkInPage hands the real comparison a can-not-check package as could_not, never none or empty', async () => {
    const draft = writeDoc(doc(para('Only invented words here.')));
    const extra: DocSpec = { ...doc(para('Only invented words here.')), extra: { 'word/invented.xml': '<?xml version="1.0"?><x:root xmlns:x="urn:invented"><x:v>Secret words</x:v></x:root>' } };
    const withUnknown: PackageParts = writeDoc(extra);
    const outcome = await checkInPage(draft, withUnknown);
    expect(outcome.kind).toBe('result');
    if (outcome.kind !== 'result') return;
    expect(outcome.result.state).toBe('could_not');
    expect(outcome.result.couldNot.map((entry) => entry.reason)).toContain('unknown_part');
  });
});
