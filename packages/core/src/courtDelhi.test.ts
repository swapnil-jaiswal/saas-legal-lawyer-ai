// The Delhi High Court template is data like every other court template: it validates, covers every value with its
// reported provenance, and leaves the Lucknow default byte-for-byte alone. Values are the Delhi High Court practice
// direction effective 1 November 2022, recorded as reported and not yet checked by a practising advocate.
import { describe, expect, it } from 'vitest';
import { loadCatalogue, parseCourtTemplate, resolveTemplate, unconfirmedPaths } from './courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID, DELHI_HC_COURT_TEMPLATE_ID } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';

const NOTE = 'Delhi High Court practice direction effective 1 Nov 2022; not yet checked by a practising advocate';

const rawDelhi = (): Record<string, unknown> =>
  structuredClone(COURT_TEMPLATE_DATA.find((entry) => (entry as { id?: string }).id === DELHI_HC_COURT_TEMPLATE_ID)) as Record<string, unknown>;

const delhi = (): CourtTemplateV1 => {
  const result = parseCourtTemplate(rawDelhi());
  if (!result.ok) throw new Error(result.errors.join('; '));
  return result.template;
};

type LeafWalker = (value: unknown, path: string, out: string[]) => void;
const walk: LeafWalker = (value, path, out) => {
  if (Array.isArray(value)) {
    if (value.length === 0) { out.push(path); return; }
    value.forEach((item, index) => walk(item, `${path}.${index}`, out));
    return;
  }
  if (typeof value === 'object' && value !== null) {
    const keys = Object.keys(value);
    if (keys.length === 0) { out.push(path); return; }
    for (const key of keys) walk((value as Record<string, unknown>)[key], `${path}.${key}`, out);
    return;
  }
  out.push(path);
};

const formatLeaves = (template: CourtTemplateV1): string[] => {
  const out: string[] = [];
  for (const [key, value] of Object.entries(template)) {
    if (['kind', 'version', 'id', 'name', 'revision', 'provenance'].includes(key)) continue;
    walk(value, key, out);
  }
  return out;
};

const covering = (template: CourtTemplateV1, path: string) => {
  let key = path;
  for (;;) {
    const entry = template.provenance[key];
    if (entry !== undefined) return entry;
    const cut = key.lastIndexOf('.');
    if (cut < 0) return null;
    key = key.slice(0, cut);
  }
};

describe('Delhi High Court template', () => {
  it('is in the shipped catalogue and validates with no rejection', () => {
    expect(DELHI_HC_COURT_TEMPLATE_ID).toBe('delhi-hc');
    const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
    expect(catalogue.rejected).toEqual([]);
    expect(catalogue.templates.map((template) => template.id)).toEqual([DEFAULT_COURT_TEMPLATE_ID, DELHI_HC_COURT_TEMPLATE_ID]);
    expect(resolveTemplate('delhi-hc', catalogue, DEFAULT_COURT_TEMPLATE_ID)).toEqual({
      template: catalogue.templates.find((template) => template.id === 'delhi-hc'), usedFallback: false,
    });
    expect(resolveTemplate(undefined, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template.id).toBe(DEFAULT_COURT_TEMPLATE_ID);
  });

  it('holds the Delhi practice-direction values', () => {
    const template = delhi();
    expect(template.name).toBe('Delhi High Court');
    expect(template.paper.defaultSize).toBe('A4');
    expect(template.paper.options).toEqual([
      { size: 'A4', widthMm: 210, heightMm: 297 },
      { size: 'legal', widthMm: 215.9, heightMm: 355.6 },
    ]);
    expect(template.margins).toEqual({
      topMm: 20, bottomMm: 20, leftMm: 40, rightMm: 40, headerMm: 12.7, footerMm: 12.7,
    });
    expect(template.body.fontFamily).toBe('Times New Roman');
    expect(template.body.fontSizePt).toBe(14);
    expect(template.body.lineSpacingMultiple).toBe(1.5);
    expect(template.causeTitle.courtLines).toEqual(['IN THE HIGH COURT OF DELHI AT NEW DELHI']);
    // The stay application carries the Delhi court heading and Delhi application wording, not the Lucknow placeholders.
    expect(template.parts.stayTitle).toEqual({
      heading: null,
      lines: ['IN THE HIGH COURT OF DELHI AT NEW DELHI', 'C.M. Application No. {{application_number}}', 'In re:',
        '{{case_number}}', '{{parties}}'],
      align: 'center',
    });
  });

  it('keeps every other part the same as the Lucknow default', () => {
    const defaultTemplate = parseCourtTemplate(COURT_TEMPLATE_DATA[0]);
    if (!defaultTemplate.ok) throw new Error(defaultTemplate.errors.join('; '));
    const base = structuredClone(defaultTemplate.template);
    const court = delhi();
    const changed = (value: CourtTemplateV1) => {
      const copy = structuredClone(value) as unknown as Record<string, unknown>;
      delete copy.id; delete copy.name; delete copy.revision; delete copy.provenance;
      return copy;
    };
    const expected = changed(base);
    const actual = changed(court);
    (expected.margins as Record<string, number>).topMm = 20;
    (expected.margins as Record<string, number>).bottomMm = 20;
    (expected.margins as Record<string, number>).leftMm = 40;
    (expected.margins as Record<string, number>).rightMm = 40;
    (expected.body as Record<string, unknown>).lineSpacingMultiple = 1.5;
    // Delhi High Court practice prints on A4; the Lucknow default is legal paper.
    (expected.paper as Record<string, unknown>).defaultSize = 'A4';
    (expected.causeTitle as Record<string, unknown>).courtLines = ['IN THE HIGH COURT OF DELHI AT NEW DELHI'];
    // Decision: the Delhi stay title prints the Delhi court heading and C.M. application wording instead of the
    // Lucknow {{court}}/{{bench}} placeholders and "Civil Misc. Stay Application" line.
    (expected.parts as Record<string, unknown>).stayTitle = {
      heading: null,
      lines: ['IN THE HIGH COURT OF DELHI AT NEW DELHI', 'C.M. Application No. {{application_number}}', 'In re:',
        '{{case_number}}', '{{parties}}'],
      align: 'center',
    };
    expect(actual).toEqual(expected);
  });

  it('marks every value as reported, unconfirmed, with the practice-direction note', () => {
    const template = delhi();
    const leaves = formatLeaves(template);
    expect(leaves.length).toBeGreaterThan(50);
    for (const path of leaves) {
      const entry = covering(template, path);
      expect(entry, path).not.toBeNull();
      expect(entry?.origin, path).toBe('reported');
      expect(entry?.confirmed, path).toBe(false);
      expect(entry?.note, path).toBe(NOTE);
    }
    for (const [key, entry] of Object.entries(template.provenance)) {
      expect(entry.origin, key).toBe('reported');
      expect(entry.confirmed, key).toBe(false);
      expect(entry.note, key).toBe(NOTE);
    }
    expect(unconfirmedPaths(template).length).toBe(leaves.length);
  });
});
