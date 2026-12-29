// A notice names its two sides Sender and Addressee. The export check screen reads a missing item by the same
// names in Hindi, and the notes before download keep the sender and addressee words (never petitioner/respondent).
import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderHindi } from '../../i18n/testing';
import { translate } from '@arzi/core/i18n';
import type { ExportGate, ExportGateItem } from '@arzi/core/export';
import type { DownloadNote } from '@arzi/core/notesBeforeDownload';
import { ExportChecks, shownLabel } from './ExportChecks';
import { noteSentence } from './NotesBeforeDownloadPanel';

const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);
const gateText = (id: string): string => `Made-up step for ${id}.`;
const item = (id: string, detail: readonly string[]): ExportGateItem =>
  ({ id, status: 'warn', detail }) as ExportGateItem;
const gateOf = (items: readonly ExportGateItem[]): ExportGate => ({ canExport: true, items, blockedBy: [] });

describe('a notice names its sides Sender and Addressee on the screens', () => {
  it('reads a missing sender and addressee in Hindi, with no English side word left', () => {
    expect(shownLabel('hi', hi, 'sender')).toBe(translate('hi', 'parties.shown.sender'));
    expect(shownLabel('hi', hi, 'addressee')).toBe(translate('hi', 'parties.shown.addressee'));
    expect(shownLabel('hi', hi, 'sender')).not.toMatch(/[A-Za-z]/);
    expect(shownLabel('hi', hi, 'addressee')).not.toMatch(/[A-Za-z]/);
    renderHindi(<ExportChecks gate={gateOf([item('details_missing', ['sender', 'addressee'])])} gateText={gateText} />);
    const list = screen.getByRole('list', { name: translate('hi', 'export_panel.places.details_missing') });
    expect(screenRows(list)).toEqual([translate('hi', 'parties.shown.sender'), translate('hi', 'parties.shown.addressee')]);
    expect(screenRows(list).join(' ')).not.toMatch(/sender|addressee|petitioner|respondent/i);
  });

  it('keeps the notes on the sender and the addressee in English and in Hindi', () => {
    const note = (detail: string): DownloadNote => ({
      key: `party_unnamed-${detail}`, kind: 'party_unnamed', detail, place: 'Party register, row 1',
      sectionId: 'party_register', itemId: null, fingerprint: 'made-up', document: 'notice_ni_138',
    });
    const en = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params);
    expect(noteSentence(en, note('sender'))).toBe('The text of the notice does not name this sender.');
    expect(noteSentence(en, note('addressee'))).toBe('The text of the notice does not name this addressee.');
    expect(noteSentence(hi, note('sender'))).toContain('प्रेषक');
    expect(noteSentence(hi, note('addressee'))).toContain('प्राप्तकर्ता');
    expect(noteSentence(hi, note('sender'))).not.toMatch(/petitioner|respondent|sender|addressee/i);
  });
});

function screenRows(list: HTMLElement): string[] {
  return within(list).getAllByRole('listitem').map((row) => row.textContent ?? '');
}
