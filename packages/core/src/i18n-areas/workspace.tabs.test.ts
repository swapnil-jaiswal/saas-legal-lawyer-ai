// Stage 6 has four stages, not the six tabs of stages 3 to 5. Every message of the workspace area and the two gate
// messages that used to send the advocate to a tab now name a stage 6 name, in English and in Hindi.
import { describe, expect, it } from 'vitest';
import { UI_CATALOGUE } from '../i18n';
import { messageIn } from '../messages';

const OLD_TAB = /\b(Entry|Questions|Sections|Preview|Export|Authorities) tab\b/;
const OLD_TAB_HI = /(प्रविष्टि|प्रश्न|खंड|निर्यात|पूर्वावलोकन|प्राधिकार) टैब/;

const ALL_KEYS = Object.keys(UI_CATALOGUE);
const WORKSPACE_KEYS = ALL_KEYS.filter((key) => key.startsWith('workspace.'));
const AREAS = new Set(ALL_KEYS.map((key) => key.split('.')[0]));

describe('every area speaks of the stages after stage 6', () => {
  it('names no old tab in any area, in English or Hindi', () => {
    for (const key of ALL_KEYS) {
      const entry = UI_CATALOGUE[key];
      expect(entry?.en, key).not.toMatch(OLD_TAB);
      expect(entry?.hi, key).not.toMatch(OLD_TAB_HI);
    }
    for (const area of ['workspace', 'citations', 'sections', 'notes_before_download', 'export_panel', 'authorities',
      'stagesix_brief', 'stagesix_header']) {
      expect(AREAS.has(area), area).toBe(true);
    }
  });

  it('sends the citations gate note to Check and download, in both languages', () => {
    const note = UI_CATALOGUE['citations.gate_export_note'];
    expect(note?.en).toContain('The Check and download stage also checks citations');
    expect(note?.hi).toContain('जाँच और डाउनलोड चरण');
    expect(note?.hi).not.toContain('निर्यात');
  });

  it('sends the contradiction findings to the questions in the Draft stage', () => {
    expect(UI_CATALOGUE['sections.contradictions_open']?.en).toBe('See them in the questions in the Draft stage');
    expect(UI_CATALOGUE['sections.contradictions_open']?.hi).toBe('मसौदा चरण के प्रश्नों में देखें');
  });

  it('says the app fills an empty built section from the Brief, in both languages', () => {
    const filled = UI_CATALOGUE['sections.app_fills_in'];
    expect(filled?.en).toBe('The app fills this in from the Brief when the file is made.');
    expect(filled?.hi).toContain('सार');
  });

  it('sends an unread passage to the Authorities stage, in both languages', () => {
    const reason = UI_CATALOGUE['sections.preview.omitted_reason.unread'];
    expect(reason?.en).toBe('it has not been read in this session. Open the Authorities stage to read it');
    expect(reason?.hi).toContain('नज़ीरें');
  });

  it('names the two places a note opens in the words of their stages', () => {
    expect(UI_CATALOGUE['notes_before_download.place_entry']).toEqual({ en: 'the Brief', hi: 'सार' });
    expect(UI_CATALOGUE['notes_before_download.place_sections']).toEqual({ en: 'the Draft', hi: 'मसौदा' });
  });
});

describe('the workspace words after stage 6', () => {
  it('names the old tabs nowhere in English or Hindi', () => {
    for (const key of WORKSPACE_KEYS) {
      const entry = UI_CATALOGUE[key];
      expect(entry?.en, key).not.toMatch(OLD_TAB);
      expect(entry?.hi, key).not.toMatch(OLD_TAB_HI);
    }
  });

  it('names the stages as the stage strip names them', () => {
    expect(UI_CATALOGUE['workspace.tab.entry']).toEqual({ en: 'Brief', hi: 'सार' });
    expect(UI_CATALOGUE['workspace.tab.sections']).toEqual({ en: 'Draft', hi: 'मसौदा' });
    expect(UI_CATALOGUE['workspace.tab.authorities']).toEqual({ en: 'Authorities', hi: 'नज़ीरें' });
    expect(UI_CATALOGUE['workspace.tab.export']).toEqual({ en: 'Check and download', hi: 'जाँच और डाउनलोड' });
    expect(UI_CATALOGUE['workspace.tab.preview']).toEqual({ en: 'Review masked text', hi: 'छिपाया गया पाठ देखें' });
  });

  it('points every left-out reason and citation message at the Draft stage in both languages', () => {
    const keys = WORKSPACE_KEYS.filter((key) =>
      key.startsWith('workspace.msg.left_out.') || key.startsWith('workspace.msg.section_drafted_citation')
      || key.startsWith('workspace.msg.section_drafted_stale_citation') || key.startsWith('workspace.export.citation_question')
      || key.startsWith('workspace.msg.question_added'));
    expect(keys.length).toBe(15);
    for (const key of keys) {
      const entry = UI_CATALOGUE[key];
      expect(entry?.en, key).toMatch(/Draft stage|Draft/);
      expect(entry?.en, key).not.toMatch(OLD_TAB);
      expect(entry?.hi, key).toContain('मसौदा');
      expect(entry?.hi, key).not.toMatch(OLD_TAB_HI);
    }
  });

  it('asks for a fact in the Brief step, naming the step as the screen shows it, in both languages', () => {
    const step = UI_CATALOGUE['polish_entry.step.facts'];
    expect(UI_CATALOGUE['workspace.msg.confirm_fact_first']?.en).toBe(
      `Confirm at least one fact in the Brief step "${step?.en ?? ''}" first.`);
    expect(UI_CATALOGUE['workspace.msg.confirm_fact_first']?.hi).toContain('सार');
    expect(UI_CATALOGUE['workspace.msg.confirm_fact_first']?.hi).toContain(step?.hi ?? '');
  });

  it('sends the two gate messages to the Draft stage and Brief, with no old tab name', () => {
    for (const lang of ['en', 'hi'] as const) {
      expect(messageIn(lang, 'sworn_basis')).not.toMatch(lang === 'en' ? OLD_TAB : OLD_TAB_HI);
      expect(messageIn(lang, 'details_missing')).not.toMatch(lang === 'en' ? OLD_TAB : OLD_TAB_HI);
    }
    expect(messageIn('en', 'sworn_basis')).toContain('Open the Draft stage');
    expect(messageIn('en', 'details_missing')).toContain('under Brief');
    expect(messageIn('hi', 'sworn_basis')).toContain('मसौदा चरण');
    expect(messageIn('hi', 'details_missing')).toContain('सार');
  });
});
