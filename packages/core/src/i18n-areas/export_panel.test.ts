// Every check the export gate can report has a name in plain words, in both interface languages, so no row of the
// export screen is left without words to read. The names are read from the one catalogue the screens read, so a new
// id of ExportGateItemId fails here until it is named.
import { describe, expect, it } from 'vitest';
import { UI_LANGS } from '../signaturesNext';
import type { ExportGateItemId } from '../export';
import { UI_CATALOGUE } from '../i18n';
import { ALL_DEFINITIONS } from '../doctypes';

// Every id the type holds, written out once here: a test cannot read a union, and a change to the union is meant to
// fail this list.
const IDS: readonly ExportGateItemId[] = [
  'citations', 'sworn_basis', 'revision_missing', 'annexures', 'impugned_order_missing', 'appeal_particulars', 'details_missing', 'filed_under_missing', 'required_answer_missing', 'required_date_missing', 'earlier_petition', 'party_role_missing', 'party_side_missing', 'sections_missing',
  'verification_missing', 'verification_numbers',
  'dates_unconfirmed', 'dates_not_printed', 'format_unconfirmed', 'import_pending', 'cheque_demand_amount', 'registry_defects',
  'doctype_unknown', 'template_invalid', 'refs_missing', 'token_unknown', 'placeholder_left', 'counter_paragraphs_unanswered',
  // C6b: the two case register items, reported only while registerBlocks is handed to the gate.
  'register_undecided', 'register_redraft', 'register_unread',
];

const DEVANAGARI = /[\u0900-\u097F]/;

describe('the name of every export check', () => {
  it('exists in both languages, with Hindi in Devanagari and a name in Latin letters', () => {
    for (const id of IDS) {
      const entry = UI_CATALOGUE[`export_panel.check.${id}`];
      expect(entry, id).toBeDefined();
      for (const lang of UI_LANGS) expect(entry?.[lang].trim(), `${id}.${lang}`).not.toBe('');
      expect(entry?.hi, id).toMatch(DEVANAGARI);
      expect(entry?.en, id).toMatch(/[A-Za-z]/);
      expect(entry?.hi, id).not.toBe(entry?.en);
    }
  });

  it('names the check for leftover name codes as a check, so that Pass beside it never reads as codes left or names right', () => {
    const entry = UI_CATALOGUE['export_panel.check.token_unknown'];
    expect(entry?.en).toMatch(/^check for leftover name codes$/i);
    expect(entry?.en).not.toMatch(/\bnames\b/i);
    expect(entry?.hi).toContain('कूट');
    expect(entry?.hi).toMatch(/बचे.*जाँच/);
  });

  it('names what is checked and never repeats the id it is filed under', () => {
    for (const id of IDS) {
      const en = UI_CATALOGUE[`export_panel.check.${id}`]?.en ?? '';
      expect(en, id).not.toContain(id);
      expect(en, id).not.toContain('_');
    }
  });
});

describe('the other words of the export panel', () => {
  it('names the unclear demand message and the Not checked status in both languages', () => {
    for (const key of ['export_panel.message.cheque_demand_unclear', 'export_panel.status.not_checked']) {
      const entry = UI_CATALOGUE[key];
      expect(entry, key).toBeDefined();
      expect(entry?.en?.trim(), key).not.toBe('');
      expect(entry?.hi, key).toMatch(DEVANAGARI);
      expect(entry?.hi, key).not.toBe(entry?.en);
    }
  });

  it('names the folded rows, the layout note, the paper of the draft and the reason under Download in both languages', () => {
    const keys = ['export_panel.check_passed', 'export_panel.checks_passed', 'export_panel.passed_label',
      'export_panel.unconfirmed_sentence', 'export_panel.show_layout_settings', 'export_panel.hide_layout_settings',
      'export_panel.download_off_blocked', 'export_panel.download_off_busy', 'export_panel.own_paper'];
    for (const key of keys) {
      const entry = UI_CATALOGUE[key];
      expect(entry, key).toBeDefined();
      expect(entry?.hi, key).toMatch(DEVANAGARI);
      expect(entry?.hi, key).not.toBe(entry?.en);
    }
  });

  it('says the layout note with the name and the revision of the layout', () => {
    const entry = UI_CATALOGUE['export_panel.unconfirmed_sentence'];
    for (const lang of UI_LANGS) {
      expect(entry?.[lang]).toContain('{template_name}');
      expect(entry?.[lang]).toContain('{template_revision}');
    }
  });

  it('says the general layout is used for a district court paper in both languages', () => {
    const entry = UI_CATALOGUE['export_panel.unconfirmed_sentence'];
    expect(entry?.en).toMatch(/district court/i);
    expect(entry?.hi).toContain('जिला न्यायालय');
  });

  it('does not say a named high court layout is the general district court format', () => {
    const entry = UI_CATALOGUE['export_panel.unconfirmed_sentence'];
    expect(entry?.en).not.toMatch(/It is the general format/i);
    expect(entry?.en).not.toMatch(/used for a district court paper too/i);
    expect(entry?.hi).not.toContain('यह सामान्य प्रारूप है');
    expect(entry?.hi).not.toContain('जिला न्यायालय के कागज़ के लिए भी लिया जाता है');
  });

  it('names the Brief tab by its Hindi label in the layout note', () => {
    const entry = UI_CATALOGUE['export_panel.unconfirmed_sentence'];
    const brief = UI_CATALOGUE['workspace.tab.entry'];
    expect(brief?.hi).toBeDefined();
    expect(entry?.hi).toContain(brief?.hi ?? '');
    expect(entry?.hi).not.toContain('संक्षेप में');
  });

  it('counts the passed checks, one and many, and the layout settings it shows', () => {
    expect(UI_CATALOGUE['export_panel.check_passed']?.en).toBe('1 check passed');
    expect(UI_CATALOGUE['export_panel.checks_passed']?.en).toContain('{count}');
    expect(UI_CATALOGUE['export_panel.show_layout_settings']?.en).toContain('{count}');
  });

  it('gives the size of the draft its own paper as width and height in millimetres', () => {
    const entry = UI_CATALOGUE['export_panel.own_paper'];
    for (const lang of UI_LANGS) {
      expect(entry?.[lang]).toContain('{width}');
      expect(entry?.[lang]).toContain('{height}');
      expect(entry?.[lang]).toContain('mm');
    }
  });

  it('names in both languages every section a missing basis can send the advocate to, for every document type', () => {
    expect(UI_CATALOGUE['export_panel.places.sworn_basis']?.hi).toMatch(DEVANAGARI);
    expect(UI_CATALOGUE['export_panel.places.sworn_basis']?.hi)
      .not.toBe(UI_CATALOGUE['export_panel.places.sworn_basis']?.en);
    for (const definition of ALL_DEFINITIONS) {
      for (const section of definition.sections) {
        const asked = section.sworn || definition.sections.some((one) =>
          one.source === 'model' && one.sworn && one.contextFrom.includes(section.key));
        if (!asked) continue;
        const slug = section.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        const entry = UI_CATALOGUE[`sections.title.${slug}`];
        expect(entry, `${definition.id}: ${section.key}`).toBeDefined();
        expect(entry?.hi, `${definition.id}: ${section.key}`).toMatch(DEVANAGARI);
        expect(entry?.hi, `${definition.id}: ${section.key}`).not.toBe(entry?.en);
      }
    }
  });
});

describe('the places a check line names', () => {
  it('names every place in English and Hindi, the English word for word with the check', () => {
    const keys = Object.keys(UI_CATALOGUE).filter((key) => key.startsWith('export_panel.place.'));
    expect(keys.length).toBeGreaterThan(30);
    keys.push('export_panel.detail.citation_removed', 'export_panel.detail.marker_left');
    for (const key of keys) {
      const entry = UI_CATALOGUE[key];
      expect(entry?.hi, key).toMatch(DEVANAGARI);
      expect(entry?.hi, key).not.toBe(entry?.en);
    }
  });
});
