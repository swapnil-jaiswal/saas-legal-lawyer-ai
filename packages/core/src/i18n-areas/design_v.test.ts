// The Hindi words this round settles: तारीख for dates wherever the Due screen and the paper meet, the Drive backup line
// read the natural way, the refused-save line in both languages, and no key left that no screen reads.
import { describe, expect, it } from 'vitest';
import { UI_CATALOGUE } from '../i18n';

describe('Hindi words of the last design polish', () => {
  it('says अंतिम तारीख for the due day and तारीखों की सूची for the List of dates', () => {
    expect(UI_CATALOGUE['polish_due_drafts.due.event_due']).toEqual({ en: 'Due', hi: 'अंतिम तारीख' });
    expect(UI_CATALOGUE['sections.title.list_of_dates']).toEqual({ en: 'List of dates', hi: 'तारीखों की सूची' });
    expect(UI_CATALOGUE['polish_due_drafts.due.event_due']?.hi).not.toMatch(/तिथि/);
    expect(UI_CATALOGUE['sections.title.list_of_dates']?.hi).not.toMatch(/तिथि/);
  });

  it('reads the Drive backup line as "जब Arzi सिंक करता है"', () => {
    expect(UI_CATALOGUE['design_u.backup_line_drive_granted']).toEqual({
      en: 'Saved in this browser. Drive copies are kept when Arzi syncs.',
      hi: 'इसी ब्राउज़र में सहेजा है। जब Arzi सिंक करता है, Drive में भी प्रतियाँ रहती हैं।',
    });
  });

  it('has the refused-save line in both languages', () => {
    expect(UI_CATALOGUE['design_v.save_refused_busy']).toEqual({
      en: 'Arzi is drafting this section. Save when it finishes.',
      hi: 'Arzi यह खंड लिख रहा है। उसके पूरा होने पर सहेजें।',
    });
  });

  it('no longer holds the unused "Saved to Google Drive" backup line', () => {
    expect(UI_CATALOGUE['polish_q2.backup_line_drive']).toBeUndefined();
  });
});
