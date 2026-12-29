import { describe, expect, it } from 'vitest';
import { hearingSheet } from './hearingSheet';
import type { HearingSheetInput } from './hearingSheetTypes';
import { emptyMatter } from './matterOps';
import type { MatterBodyV1 } from './matter';
import { acceptedManualConfirmation } from './exportGate';

const input = (matter: Partial<MatterBodyV1> & Record<string, unknown> = {}, over: Partial<HearingSheetInput> = {}): HearingSheetInput => ({
  matter: { ...emptyMatter(), ...matter } as MatterBodyV1, title: 'Invented petition', nextDate: null, orderNote: '',
  courtName: '', labelOf: (n) => `Annexure ${n}`, chosen: null, ...over,
});

describe('hearingSheet: a paragraph number shows only when the export gate accepts the confirmation', () => {
  const authority = (id: string) => ({ id, ikDocId: '', title: `A${id} v. B`, citation: '', court: '', date: null, fetchedAt: '' });
  const valid = { sourceUrl: 'https://example.com/judgment/7', passageHash: 'a'.repeat(64), affirmed: true,
    confirmedAt: '2031-01-01T00:00:00.000Z' };
  const entry = (id: string, over: Record<string, unknown>) => ({
    authority: authority(id), source: 'manual', addedAt: '', identity: 'pending', passages: [], ...over,
  });

  it('shows the paragraph for an accepted confirmation and nothing for one the gate refuses', () => {
    const authorities = [
      entry('1', { manualConfirmation: { authorityId: '1', paragraphNumber: '7', ...valid } }),
      entry('2', { manualConfirmation: { authorityId: '2', paragraphNumber: '8', ...valid, sourceUrl: 'http://example.com/j' } }),
      entry('3', { source: 'search', manualConfirmation: { authorityId: '3', paragraphNumber: '9', ...valid } }),
      entry('4', { manualConfirmation: { authorityId: 'other', paragraphNumber: '10', ...valid } }),
    ] as never[];
    // The gate's own answer, for each, is the rule the sheet must follow.
    expect(authorities.map((one) => acceptedManualConfirmation(one) !== null)).toEqual([true, false, false, false]);
    const sheet = hearingSheet(input({ authorities }));
    expect(sheet.authorities.map((one) => one.paragraph)).toEqual(['7', '', '', '']);
  });

  it('does not print a paragraph from an unaccepted confirmation whose identity looks found', () => {
    const authorities = [
      entry('1', { identity: 'found', manualConfirmation: { authorityId: '1', paragraphNumber: '7', ...valid, confirmedAt: '' } }),
    ] as never[];
    expect(acceptedManualConfirmation(authorities[0] as never)).toBeNull();
    const sheet = hearingSheet(input({ authorities }));
    expect(sheet.authorities[0]?.paragraph).toBe('');
    expect(sheet.authorities[0]?.citationNote).toBe('');
  });
});
