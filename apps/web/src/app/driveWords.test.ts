// Every fixed line of the Drive session has its Hindi words: a Hindi screen never shows the English one.
import { expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { showInLang } from '../i18n/language';
import source from './syncSession.ts?raw';

it('shows the fixed lines of syncSession.ts in Hindi', () => {
  const lines = [...source.matchAll(/^(?:export )?const [A-Z_]+ = '([^']+)';$/gmu)].map((match) => match[1] as string);
  expect(lines.length).toBeGreaterThanOrEqual(4);
  for (const line of lines) expect(showInLang((key, params) => translate('hi', key, params), line)).toMatch(/[ऀ-ॿ]/u);
});
