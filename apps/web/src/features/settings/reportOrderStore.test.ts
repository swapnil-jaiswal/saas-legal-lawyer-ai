// Order of law reports kept for the page when the browser refuses or lacks localStorage.
// Report names are built at run time from invented parts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { CitationReport } from '@arzi/core/citations';
import { REPORT_ORDER_DEFAULT } from '@arzi/core/reportOrder';
import { readReportOrder, useReportOrder, writeReportOrder } from './reportOrderStore';

const NEXT: CitationReport[] = ['LiveLaw', 'SCC', 'neutral', 'AIR', 'SCC OnLine', 'ADJ', 'ACJ', 'RD', 'ARC'];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  writeReportOrder(REPORT_ORDER_DEFAULT);
  window.localStorage.clear();
});

describe('reportOrderStore when storage fails', () => {
  it('keeps the chosen order for the page and propagates it to mounted hooks', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    const first = renderHook(() => useReportOrder());
    const second = renderHook(() => useReportOrder());
    act(() => {
      first.result.current[1](NEXT);
    });
    expect(first.result.current[0]).toEqual(NEXT);
    expect(second.result.current[0]).toEqual(NEXT);
    expect(readReportOrder()).toEqual(NEXT);
  });

  it('keeps the chosen order when localStorage is unavailable', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(writeReportOrder(NEXT)).toEqual(NEXT);
    expect(readReportOrder()).toEqual(NEXT);
  });
});
