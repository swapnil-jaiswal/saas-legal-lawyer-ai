// A template whose body spacing or first-line indent is past the page-settings limit is refused by the loader, so
// the template's own standard values are always values the page form accepts.
import { describe, expect, it } from 'vitest';
import { loadCatalogue, parseCourtTemplate } from './courtTemplate';
import { COURT_TEMPLATE_DATA } from './templateData';
import { checkPageValues, standardPageValues } from './pageSettings';
import type { CourtTemplateV1 } from './courtFormat';

const shipped = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

describe('court template body limits match the page settings limits', () => {
  it('refuses spaceAfterPt above 72 pt and firstLineIndentMm above 50 mm', () => {
    const spaced = shipped();
    spaced.body.spaceAfterPt = 72.5;
    expect(parseCourtTemplate(spaced).ok).toBe(false);

    const indented = shipped();
    indented.body.firstLineIndentMm = 50.5;
    expect(parseCourtTemplate(indented).ok).toBe(false);

    const edge = shipped();
    edge.body.spaceAfterPt = 72;
    edge.body.firstLineIndentMm = 50;
    expect(parseCourtTemplate(edge).ok).toBe(true);
  });

  it('never approves a template whose own standard values the page form then refuses', () => {
    const t = shipped();
    t.body.spaceAfterPt = 100;
    t.body.firstLineIndentMm = 60;
    const loaded = loadCatalogue([t]);
    expect(loaded.templates).toHaveLength(0);
    if (loaded.templates.length > 0) {
      const standard = standardPageValues(loaded.templates[0] as CourtTemplateV1, 'legal');
      expect(checkPageValues(standard, loaded.templates[0] as CourtTemplateV1, 'legal')).toEqual([]);
    }
  });
});
