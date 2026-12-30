// The export row for citations speaks from the one core list: every mix of two kinds is named with its own count in
// English and in Hindi.
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useExport } from './useExport';
import { UiLangProvider } from '../i18n/language';
import { emptyMatter } from '@arzi/core/matterOps';
import type { SupportGapGroup, SupportGapKind } from '@arzi/core/citations';
import type { UiLang } from '@arzi/core/signaturesNext';

const ENGLISH: Record<SupportGapKind, string> = {
  does_not_support: "1 citation confirmed by you; the app's check says the passage does not support it",
  unclear: "1 citation confirmed by you; the app's check says the passage only partly supports it",
  not_checked: '1 citation confirmed by you; the app could not check whether the passage supports it',
};
const HINDI: Record<SupportGapKind, string> = {
  does_not_support: '1 हवाले की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश इसका समर्थन नहीं करता',
  unclear: '1 हवाले की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश इसका केवल आंशिक समर्थन करता है',
  not_checked: '1 हवाले की पुष्टि आपने की है; ऐप यह जाँच नहीं सका कि अंश उसका समर्थन करता है या नहीं',
};
const PAIRS: [SupportGapKind, SupportGapKind][] = [
  ['does_not_support', 'unclear'], ['does_not_support', 'not_checked'], ['unclear', 'not_checked'],
];

const rowText = (kinds: [SupportGapKind, SupportGapKind], lang: UiLang): string => {
  const supportGaps: SupportGapGroup[] = kinds.map((kind) => ({ kind, count: 1, keys: [`k-${kind}`] }));
  const wrapper = ({ children }: { children: ReactNode }) => <UiLangProvider value={lang}>{children}</UiLangProvider>;
  return renderHook(() => useExport({
    matter: { ...emptyMatter(), docTypeId: 'petition' },
    title: 'Invented filing', labels: new Map(), documentId: 'petition', onDocument: () => {},
    paperSize: 'A4', onPaperSize: () => {},
    citationGate: { allowed: true, blocking: [], unlisted: 0, supportGaps }, importPending: false,
    now: () => '2031-04-05T09:00:00.000Z', newId: () => 'id-1', onBackup: () => {},
  }), { wrapper }).result.current.gateText('citations');
};

describe('the export row for citations', () => {
  it.each(PAIRS)('names %s and %s each with its count in English', (first, second) => {
    expect(rowText([first, second], 'en')).toBe(`${ENGLISH[first]} ${ENGLISH[second]}`);
  });

  it.each(PAIRS)('names %s and %s each with its count in Hindi', (first, second) => {
    expect(rowText([first, second], 'hi')).toBe(`${HINDI[first]} ${HINDI[second]}`);
  });
});
