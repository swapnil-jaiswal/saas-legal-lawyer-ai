// The line shown when a listed section now carries text that this run wrote: both languages say what to do next.
import { expect, test } from 'vitest';
import { translate } from '../i18n';

test('the line about text written in this run exists in both languages and names the next step', () => {
  const en = translate('en', 'sections.draft_all.context_new');
  const hi = translate('hi', 'sections.draft_all.context_new');
  expect(en).not.toBe('sections.draft_all.context_new');
  expect(en).toMatch(/press/i);
  expect(hi).toMatch(/[\u0900-\u097F]/);
  expect(hi).not.toBe(en);
});
