// Court-format configuration as data. Every court-format value (paper choices, margins, index layout, annexure
// naming and numbering styles) lives in a CourtTemplate value, never in a type, function or component.
// DEFAULT_TEMPLATE is read from the default CourtTemplateV1 in the template data; no value is written here.

import type { SectionId } from './matter';
import type { NumberStyle } from './numbering';
import type { CourtTemplateV1 } from './courtFormat';
import { loadCatalogue } from './courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData';
import { PAPER_OPTIONS } from './paper';

export { PAPER_OPTIONS };

export interface CourtTemplate {
  id: string;
  defaultPaperSize: typeof PAPER_OPTIONS[number]['value'];
  annexure: { pattern: string; style: NumberStyle };   // '{n}' in pattern is replaced by formatNumber(order, style)
  // lastUnnumbered: copied from the court-format data; the section's last paragraph takes no number.
  numbering: Partial<Record<SectionId, { group: string; style: NumberStyle; lastUnnumbered?: boolean }>>;
  // Stage 4 defines this shape (margins, index, cover, list of dates, vakalatnama) as data in the template; stages 2
  // and 3 never read it and keep it unchanged. No margin or index value is ever written in code.
  layout?: Readonly<Record<string, unknown>>;
}

const numberingOf = (t: CourtTemplateV1): CourtTemplate['numbering'] => {
  const out: CourtTemplate['numbering'] = {};
  for (const [id, rule] of Object.entries(t.numbering)) {
    if (rule === undefined) continue;
    // The flag travels only when the data sets it: a template that leaves it out numbers every paragraph.
    out[id as SectionId] = rule.lastUnnumbered === true
      ? { group: rule.group, style: rule.style, lastUnnumbered: true }
      : { group: rule.group, style: rule.style };
  }
  return out;
};

const layoutOf = (t: CourtTemplateV1): Readonly<Record<string, unknown>> => ({
  revision: t.revision, name: t.name, paper: t.paper, margins: t.margins, body: t.body, headings: t.headings,
  emphasis: t.emphasis, header: t.header, footer: t.footer, pageNumbers: t.pageNumbers, index: t.index,
  listOfDates: t.listOfDates, annexures: t.annexures, sectionTitles: t.sectionTitles, causeTitle: t.causeTitle,
  parts: t.parts, components: t.components, provenance: t.provenance,
});

/**
 * The stage-2 view of the default template, read from the loaded default CourtTemplateV1. A data fault stops the
 * load with the validator's own error paths; the app shows template_invalid and never invents a value.
 */
const stage2Of = (loaded: CourtTemplateV1): CourtTemplate => ({
  id: loaded.id,
  defaultPaperSize: loaded.paper.defaultSize,
  annexure: { pattern: loaded.annexures.labelPattern, style: loaded.annexures.style },
  numbering: numberingOf(loaded),
  layout: layoutOf(loaded),
});

const deriveDefaultTemplate = (): CourtTemplate => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const loaded = catalogue.templates.find((t) => t.id === DEFAULT_COURT_TEMPLATE_ID);
  if (loaded === undefined) {
    const reason = catalogue.rejected[0]?.errors[0] ?? 'the default template is not in the catalogue';
    throw new Error(`default template did not load: ${reason}`);
  }
  return stage2Of(loaded);
};

/**
 * A plain template for the screens when the shipped data has a fault: unnumbered (no section has a numbering
 * group), no layout, and the paper choice the plan already names. No court value is guessed here. The export does
 * not use it: useExport asks the catalogue for its own template, finds none, and the gate blocks with
 * template_invalid. This only keeps the rest of the workspace usable, so typed facts are never lost to a data fault.
 */
const PLAIN_TEMPLATE: CourtTemplate = {
  id: DEFAULT_COURT_TEMPLATE_ID,
  // The same default the shipped template data carries for new documents. A fault in the data must not move new
  // documents to another paper size.
  defaultPaperSize: 'legal',
  annexure: { pattern: '{n}', style: 'arabic' },
  numbering: {},
};

/** The stage-2 view, or the plain template when the data cannot be loaded. Never throws at module load. */
const defaultTemplate = (): CourtTemplate => {
  try {
    return deriveDefaultTemplate();
  } catch {
    return PLAIN_TEMPLATE;
  }
};

// Omitted sections are unnumbered. Reuse a group for continuous numbering within one document.
export const DEFAULT_TEMPLATE: CourtTemplate = defaultTemplate();

/** Every shipped template in the stage-2 view, in data order; the plain template alone when the data cannot load. */
const deriveTemplates = (): readonly CourtTemplate[] => {
  try {
    const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
    const templates = catalogue.templates.map(stage2Of);
    return templates.length > 0 ? templates : [PLAIN_TEMPLATE];
  } catch {
    return [PLAIN_TEMPLATE];
  }
};
export const COURT_TEMPLATES: readonly CourtTemplate[] = deriveTemplates();
