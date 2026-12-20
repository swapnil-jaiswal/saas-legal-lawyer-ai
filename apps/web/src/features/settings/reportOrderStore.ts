// Order of law reports: the setting kept with the other device settings in this browser, and a hook so every screen
// showing an authority's citations follows a change at once.
import { useCallback, useEffect, useState } from 'react';
import { normalizeReportOrder, REPORT_ORDER_DEFAULT } from '@arzi/core/reportOrder';
import type { CitationReport } from '@arzi/core/citations';

export const REPORT_ORDER_STORAGE_KEY = 'arzi.reportOrder' as const;
const REPORT_ORDER_EVENT = 'arzi:reportOrder';

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

// The order chosen on this page when the browser refuses a write or has no storage at all. It wins over the stored
// value until a later write to storage succeeds, so every mounted screen sees the choice the advocate just made.
let pageOrder: CitationReport[] | null = null;

export const readReportOrder = (): CitationReport[] => {
  if (pageOrder !== null) return [...pageOrder];
  try {
    const raw = storage()?.getItem(REPORT_ORDER_STORAGE_KEY);
    if (raw === null || raw === undefined || raw === '') return [...REPORT_ORDER_DEFAULT];
    return normalizeReportOrder(JSON.parse(raw) as unknown);
  } catch {
    return [...REPORT_ORDER_DEFAULT];
  }
};

export const writeReportOrder = (value: unknown): CitationReport[] => {
  const normalized = normalizeReportOrder(value);
  const store = storage();
  if (store === null) {
    pageOrder = [...normalized];
  } else {
    try {
      store.setItem(REPORT_ORDER_STORAGE_KEY, JSON.stringify(normalized));
      pageOrder = null;
    } catch {
      // Quota or private mode: the choice lasts for this page only.
      pageOrder = [...normalized];
    }
  }
  try {
    window.dispatchEvent(new CustomEvent(REPORT_ORDER_EVENT, { detail: normalized }));
  } catch {
    // A window that cannot dispatch keeps the state set by the caller.
  }
  return normalized;
};

/** The saved report order and a setter that saves it and tells every mounted screen. */
export const useReportOrder = (): readonly [CitationReport[], (next: unknown) => CitationReport[]] => {
  const [order, setOrder] = useState<CitationReport[]>(readReportOrder);
  useEffect(() => {
    const sync = (): void => { setOrder(readReportOrder()); };
    window.addEventListener(REPORT_ORDER_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(REPORT_ORDER_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const change = useCallback((next: unknown): CitationReport[] => {
    const normalized = writeReportOrder(next);
    setOrder(normalized);
    return normalized;
  }, []);
  return [order, change] as const;
};
