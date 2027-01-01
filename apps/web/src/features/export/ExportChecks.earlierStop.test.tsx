// The stop message of an earlier-petition block names both places in the panel, in English and in Hindi, instead
// of the open-choice warning sentence. Made-up data only.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export';
import { messageIn } from '@arzi/core/messages';
import { translate } from '@arzi/core/i18n';
import { renderHindi } from '../../i18n/testing';
import { ExportChecks, shownLabel } from './ExportChecks';

afterEach(cleanup);

const gateText = (id: ExportGateItemId): string =>
  id === 'earlier_petition'
    ? 'Choose whether an earlier petition on this cause was filed, and match it to the earlier cases recorded.'
    : `Made-up step for ${id.replace(/_/g, ' ')}.`;
const item = (detail: readonly string[]): ExportGateItem =>
  ({ id: 'earlier_petition', status: 'block', detail });
const gateOf = (one: ExportGateItem): ExportGate =>
  ({ canExport: false, items: [one], blockedBy: ['earlier_petition'] });
const BOTH = ['Case details, earlier petition', 'Earlier proceedings, written answer'];

describe('an earlier-petition stop in the checks panel', () => {
  it('shows the no-statement stop message, not the open-choice warning sentence', () => {
    render(<ExportChecks gate={gateOf(item(BOTH))} gateText={gateText} />);
    const stop = messageIn('en', 'earlier_petition_no_statement');
    expect(screen.queryByText(gateText('earlier_petition'))).toBeNull();
    expect(screen.getAllByText(stop).length).toBeGreaterThan(0);
  });

  // L1's contradiction keeps its own detail code and sentence (base 238ed8a4).
  it('shows the none-filed stop sentence when an earlier case is recorded', () => {
    render(<ExportChecks gate={gateOf(item(['conflict_none_record']))} gateText={gateText} />);
    const stop = translate('en', 'export_panel.earlier.conflict_none_recorded');
    // As on the base: the check's own sentence stays, with L1's stop sentence under it.
    expect(screen.getAllByText(gateText('earlier_petition')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(stop).length).toBeGreaterThan(0);
  });

  it('shows the Hindi stop message on a Hindi screen', () => {
    renderHindi(<ExportChecks gate={gateOf(item(BOTH))} gateText={gateText} />);
    const stop = messageIn('hi', 'earlier_petition_no_statement');
    expect(screen.getAllByText(stop).length).toBeGreaterThan(0);
  });

  it('reads the Hindi detail label for an earlier petition in Hindi words', () => {
    const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);
    const word = translate('hi', 'export_panel.check.earlier_petition');
    const shown = shownLabel('hi', hi, 'Case details, earlier petition');
    expect(shown).toContain(word);
    expect(shown).not.toContain('earlier petition');
  });
});
