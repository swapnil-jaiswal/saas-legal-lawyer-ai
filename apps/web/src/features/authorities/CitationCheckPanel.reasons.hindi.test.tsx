// Why a support check did not run, read on a Hindi screen. The row carries the English line runChecks writes; the panel
// must say every one of them in Hindi.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { CitationCheckPanel } from './CitationCheckPanel';
import type { CitationCheck } from '@arzi/core/citations';

// Every sentence runChecks can put in a row, read from its own source so that a new one cannot be missed.
const source = readFileSync('apps/web/src/authorities/runChecks.ts', 'utf8');
const reasons = [...source.matchAll(/'((?:[^'\\\n]|\\.)*(?:support was not checked|nothing was sent)\.(?:[^'\\\n]|\\.)*)'/g)]
  .map((found) => (found[1] ?? '').replaceAll("\\'", "'"));

const key = 'p1:au1#ps1:0';
const check = (supportReason: string): CitationCheck => ({
  occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition: 'Invented proposition.', identity: 'found', quotation: 'exact', support: 'not_checked',
  laterTreatment: 'not_checked', differingFields: [], firstDifferenceAt: null, supportReason,
  supportOutcome: 'not_run', passageStatus: 'available',
});

describe('the reason a support check did not run, in Hindi', () => {
  it('finds the reasons runChecks writes', () => { expect(reasons.length).toBeGreaterThanOrEqual(10); });

  it.each(reasons)('says in Hindi: %s', (reason) => {
    renderHindi(<CitationCheckPanel checks={[check(reason)]} status={() => 'found'} states={new Map([[key, 'missing']])}
      passageText={() => 'Invented passage'} gate={{ allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 }}
      hasLocatableText={() => true} onConfirm={vi.fn()} onRecheck={vi.fn()} busy={false} />);
    expect(screen.queryByText(reason)).toBeNull();
    expect(englishLeft(document.body, ['Invented proposition.', 'Invented passage'])).toEqual([]);
    cleanup();
  });
});
