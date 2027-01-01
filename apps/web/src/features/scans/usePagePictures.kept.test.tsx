// The pictures of a page carry the fact that the safe rule kept it grey, so the card does not guess it from the two
// preview addresses.
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NO_EDITS } from '@arzi/core/scans/contract';
import type { PageEdits, ScanColour, ScanPage, ScanPaper } from '@arzi/core/scans/contract';
import { usePagePictures } from './usePagePictures';
import type { PaperPicture } from './usePagePictures';

const page: ScanPage = {
  id: 'p1', fileName: 'invented-scan.jpg', pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: 0.6,
  nativeLongSide: 900, hasText: false, render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }),
};

afterEach(cleanup);

describe('the kept-grey fact of a page picture', () => {
  it('sets keptGrey on the black-and-white picture only when the picture maker says the page was kept grey', async () => {
    const picture = (async (_page: ScanPage, _edits: PageEdits, colour: ScanColour, _paper: ScanPaper, kept?: { grey: boolean }) => {
      if (colour === 'black_white' && kept !== undefined) kept.grey = true;
      return 'data:image/png;base64,SAME';
    }) as unknown as PaperPicture;
    const { result } = renderHook(() => usePagePictures([{ page, edits: NO_EDITS }], ['grey', 'black_white'], picture, 'legal'));
    await waitFor(() => { expect(result.current.views.p1?.black_white.status).toBe('ready'); });
    expect(result.current.views.p1?.black_white).toMatchObject({ status: 'ready', keptGrey: true });
    expect(result.current.views.p1?.grey).not.toMatchObject({ keptGrey: true });
  });
});
