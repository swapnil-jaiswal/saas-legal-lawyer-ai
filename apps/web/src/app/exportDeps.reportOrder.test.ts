// The printed file takes each authority's citations in the saved order of law reports.
// Citations are built at run time from invented parts.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { CitationReport } from '@arzi/core/citations';
import { emptyMatter } from '@arzi/core/matterOps';
import { orderMatterCitations } from './exportDeps';

const join = (...parts: (string | number)[]): string => parts.map(String).join(' ');
const scc = join('(2031)', 5, 'SCC', 123);
const air = join('AIR', 2032, 'SC', 597);
const liveLaw = join(2033, 'LiveLaw', '(SC)', 123);
const ndps = join('2034', '1', 'NDPS') + ' 45';

const matterWith = (citation: string): MatterBodyV1 => ({
  ...emptyMatter(),
  authorities: [{
    source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found', passages: [],
    authority: { id: 'a1', ikDocId: '99', title: 'Quillfeather v. State', citation, court: 'Test Court',
      date: null, fetchedAt: '2026-01-01T00:00:00.000Z' },
  }],
});

describe('orderMatterCitations', () => {
  it('puts several citations of one judgment in the default order', () => {
    const out = orderMatterCitations(matterWith(`${air}; ${liveLaw}; ${scc}`));
    expect(out.authorities[0]?.authority.citation).toBe(`${scc}; ${liveLaw}; ${air}`);
  });

  it('follows the given order and leaves a single citation as it is', () => {
    const order: CitationReport[] = ['LiveLaw', 'SCC', 'neutral', 'AIR', 'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC'];
    expect(orderMatterCitations(matterWith(`${air}; ${scc}; ${liveLaw}`), order).authorities[0]?.authority.citation)
      .toBe(`${liveLaw}; ${scc}; ${air}`);
    expect(orderMatterCitations(matterWith(ndps)).authorities[0]?.authority.citation).toBe(ndps);
  });

  // Decision (review Sol #11): prose between citations means different cases, so the printed field stays as typed.
  it('leaves a citation field with prose, Hindi or emoji exactly as typed', () => {
    for (const text of [
      `Follow ${air}; distinguish ${scc}`,
      `${air} (followed) and ${scc} 😀`,
      `सुनवाई ${air}, ${scc} पर भरोसा`,
    ]) {
      expect(orderMatterCitations(matterWith(text)).authorities[0]?.authority.citation).toBe(text);
    }
  });
});
