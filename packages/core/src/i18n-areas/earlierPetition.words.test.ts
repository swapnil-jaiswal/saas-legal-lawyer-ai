import { describe, expect, it } from 'vitest';
import { partiesWords } from './parties';
import { exportPanelWords } from './export_panel';

const KEYS = [
  'parties.case.earlier_print_question',
  'parties.case.earlier_print_yes',
  'parties.case.earlier_print_no',
  'export_panel.earlier.conflict_none_answer',
  'export_panel.earlier.conflict_none_recorded',
  'export_panel.earlier.conflict_filed_no',
  'export_panel.message.cheque_demand_stop',
  'export_panel.message.cheque_demand_stop_part',
  'export_panel.message.cheque_demand_stop_extra',
  'export_panel.message.cheque_demand_stop_repeat',
  'export_panel.message.cheque_demand_extra',
  'export_panel.message.cheque_demand_repeat',
  'export_panel.message.cheque_demand_part',
  'export_panel.earlier.question_note',
  'export_panel.action.open_question_on_brief',
] as const;

describe('earlier petition screens: words in both languages', () => {
  it.each(KEYS)('%s has English and Hindi text', (key) => {
    const words: Record<string, { en: string; hi: string }> = { ...partiesWords, ...exportPanelWords };
    const entry = words[key];
    expect(entry?.en.trim()).not.toBe('');
    expect(entry?.hi.trim()).not.toBe('');
  });

  it('names the print question line word for word', () => {
    expect(partiesWords['parties.case.earlier_print_question']!.en).toBe('Print that no earlier petition was filed?');
    expect(partiesWords['parties.case.earlier_print_yes']!.en).toBe('Yes, print it');
    expect(exportPanelWords['export_panel.earlier.conflict_none_answer']!.en)
      .toBe('Earlier petition: you chose none, but the Brief also has a written answer. Make the two agree.');
    expect(exportPanelWords['export_panel.earlier.conflict_none_recorded']!.en)
      .toBe('Earlier petition: you chose none, but an earlier case is recorded.');
  });
});
