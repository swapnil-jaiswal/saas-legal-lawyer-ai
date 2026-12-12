// Court-format configuration as data. Every court-format value (paper choices, margins, index layout, annexure
// naming and numbering styles) lives in a CourtTemplate value, never in a type, function or component.
// DEFAULT_TEMPLATE is provisional data until the registry confirms it; stage 4 adds its layout data here.

import type { SectionId } from './matter';
import type { NumberStyle } from './numbering';

export const PAPER_OPTIONS = [
  { value: 'A4', label: 'A4' },
  { value: 'legal', label: 'Legal' },
] as const;
export interface CourtTemplate {
  id: string;
  defaultPaperSize: typeof PAPER_OPTIONS[number]['value'];
  annexure: { pattern: string; style: NumberStyle };   // '{n}' in pattern is replaced by formatNumber(order, style)
  numbering: Partial<Record<SectionId, { group: string; style: NumberStyle }>>;
  // Stage 4 defines this shape (margins, index, cover, list of dates, vakalatnama) as data in the template; stages 2
  // and 3 never read it and keep it unchanged. No margin or index value is ever written in code.
  layout?: Readonly<Record<string, unknown>>;
}
// Omitted sections are unnumbered. Reuse a group for continuous numbering within one document.
export const DEFAULT_TEMPLATE: CourtTemplate = {
  id: 'default', defaultPaperSize: 'A4',
  annexure: { pattern: 'Annexure No. {n}', style: 'arabic' },
  numbering: {
    facts: { group: 'facts', style: 'arabic' },
    grounds: { group: 'grounds', style: 'upper_alpha' },
    prayer: { group: 'prayer', style: 'lower_alpha' },
    affidavit: { group: 'affidavit', style: 'arabic' },
    stay_application: { group: 'stay', style: 'arabic' },
    stay_affidavit: { group: 'stay_affidavit', style: 'arabic' },
  },
};
