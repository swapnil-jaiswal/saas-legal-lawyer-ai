// The picture maker is asked for the picture in the chosen colour, with no kept-grey flag; both colours are drawn
// and kept, so going back to grey shows the same original picture again.
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NO_EDITS } from '@arzi/core/scans/contract';
import type { ScanPage } from '@arzi/core/scans/contract';
import { usePagePictures } from './usePagePictures';
import type { PaperPicture } from './usePagePictures';

const page: ScanPage = {
  id: 'p1', fileName: 'invented-scan.jpg', pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: 0.6,
  nativeLongSide: 900, hasText: false, render: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }),
};

afterEach(cleanup);

describe('the pictures of a page', () => {
  it('asks the picture maker for four things only and keeps both colours ready', async () => {
    const calls: number[] = [];
    const picture = (async (...args: unknown[]) => {
      calls.push(args.length);
      return `data:image/png;base64,${String(args[2])}`;
    }) as unknown as PaperPicture;
    const { result } = renderHook(() => usePagePictures([{ page, edits: NO_EDITS }], ['grey', 'black_white'], picture, 'legal'));
    await waitFor(() => { expect(result.current.views.p1?.black_white.status).toBe('ready'); });
    expect(calls.every((n) => n === 4)).toBe(true);
    expect(result.current.views.p1?.grey).toEqual({ status: 'ready', address: 'data:image/png;base64,grey' });
    expect(result.current.views.p1?.black_white).toEqual({ status: 'ready', address: 'data:image/png;base64,black_white' });
  });
});
