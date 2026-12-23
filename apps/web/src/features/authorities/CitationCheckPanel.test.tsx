// Expects export CitationCheckPanel: React component taking CitationCheckPanelProps (apps/web/src/contract.ts) from './CitationCheckPanel'.
// Labels: a list "Citation checks", one item per check, showing the proposition beside the passage (passageText(key);
// null → "Passage not available"); a table with four rows headed "Identity", "Exact quotation", "Support for the
// point", "Later judicial treatment" with the wording of BUILD_PLAN §4 rule 4 ("Found", "Found but details differ",
// "Not found", "Lookup failed"; "Matches", "Does not match", "Not applicable", "Not checked"; "Supports", "Does not
// support", "Not checked"; always "Not checked by the app"); an overall status "Overall: <label>" with labels "Found",
// "Found but details differ", "Found, passage does not support", "Not found", "Lookup failed"; a "Confirm" button,
// the text "Confirmed" for a current confirmation, a "Lapsed" badge saying "The text changed since you confirmed";
// a "Recheck" button on a failed lookup. A region "Citation checks" reads "Citation checks passed" or "Download blocked"
// with "<n> citations need attention" and "<u> unlisted citations".
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import type { CitationCheck, ConfirmationState } from '@arzi/core/citations';
import { withRowContext } from '@arzi/core/checks';

const modPath = './CitationCheckPanel';
const { CitationCheckPanel } = (await import(/* @vite-ignore */ modPath)) as {
  CitationCheckPanel: ComponentType<CitationCheckPanelProps & SupportControls> };

const key = 'p1:au1#ps1:0';
const check: CitationCheck = { occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition: 'A transfer without reasons is arbitrary.', identity: 'found', quotation: 'exact', support: 'supported',
  laterTreatment: 'not_checked', differingFields: [], firstDifferenceAt: null, supportReason: null, supportOutcome: 'supports', passageStatus: 'available' };

function setup(over: Partial<CitationCheckPanelProps & SupportControls> = {}, states: [string, ConfirmationState][] = [[key, 'missing']]) {
  const props: CitationCheckPanelProps & SupportControls = { checks: [check], status: () => 'found', states: new Map(states),
    passageText: () => 'an order of transfer must record reasons', gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
    hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, ...over };
  render(<CitationCheckPanel {...props} />);
  return props;
}
const item = () => within(within(screen.getByRole('list', { name: 'Citation checks' })).getAllByRole('listitem')[0]!);
const row = (name: string) => item().getByRole('row', { name: new RegExp(`^${name}`) });

describe('CitationCheckPanel', () => {
  it('shows no pass when nothing is cited', () => {
    setup({ checks: [], gate: { allowed: true, blocking: [], unlisted: 0 } }, []);
    const panel = within(screen.getByRole('region', { name: 'Citation checks' }));
    expect(panel.getByText('No citations to check in the drafted sections')).toBeInTheDocument();
    expect(panel.queryByText(/Citation checks passed|Download allowed|Every citation/)).not.toBeInTheDocument();
    expect(panel.getByText(/The Check and download stage also checks citations elsewhere in the file/)).toBeInTheDocument();
  });

  it('shows the proposition beside the passage', () => {
    setup();
    expect(item().getByText('A transfer without reasons is arbitrary.')).toBeInTheDocument();
    expect(item().getByText('an order of transfer must record reasons')).toBeInTheDocument();
  });

  it('reports four separate check rows', () => {
    setup();
    expect(row('Identity')).toHaveTextContent('Found');
    expect(row('Exact quotation')).toHaveTextContent('Matches');
    expect(row('Support for the point')).toHaveTextContent('Supports');
    expect(row('Later judicial treatment')).toHaveTextContent('Not checked by the app');
  });

  it('shows differing details, a differing quote and missing support in their own rows', () => {
    setup({ checks: [{ ...check, identity: 'details_differ', quotation: 'differs', support: 'not_checked' }], status: () => 'found_details_differ' });
    expect(row('Identity')).toHaveTextContent('Found but details differ');
    expect(row('Exact quotation')).toHaveTextContent('Does not match');
    expect(row('Support for the point')).toHaveTextContent('Not checked');
    expect(item().getByText('Overall: Found but details differ')).toBeInTheDocument();
  });

  it('confirms a citation', async () => {
    const p = setup();
    await userEvent.click(item().getByRole('button', { name: 'Confirm' }));
    expect(p.onConfirm).toHaveBeenCalledWith(key);
  });

  it('confirm is disabled while busy', () => {
    setup({ busy: true });
    expect(item().getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it('confirm is disabled when the occurrence cannot be located', () => {
    setup({ hasLocatableText: () => false, passageText: () => null });
    expect(item().getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(item().getByText('Passage not available')).toBeInTheDocument();
  });

  it('a lapsed confirmation says the text changed', () => {
    setup({}, [[key, 'lapsed']]);
    expect(item().getByText('Lapsed')).toBeInTheDocument();
    expect(item().getByText(/the text changed/i)).toBeInTheDocument();
  });

  it('a failed lookup shows Recheck and never Not found', async () => {
    const p = setup({ checks: [{ ...check, identity: 'lookup_failed', passageStatus: 'lookup_failed', supportOutcome: 'lookup_failed',
      quotation: 'not_checked', support: 'not_checked' }], status: () => 'lookup_failed' });
    expect(row('Identity')).toHaveTextContent('Lookup failed');
    expect(item().queryByText(/not found/i)).not.toBeInTheDocument();
    await userEvent.click(item().getByRole('button', { name: 'Recheck' }));
    expect(p.onRecheck).toHaveBeenCalledWith(key);
  });

  it('summarises the download gate', () => {
    setup({ gate: { allowed: false, blocking: [{ key, reason: 'missing' }, { key: 'p2:au1#ps1:0', reason: 'lapsed' }], unlisted: 1 } });
    const gate = within(screen.getByRole('region', { name: 'Citation checks' }));
    expect(gate.getByText(/Download blocked/)).toBeInTheDocument();
    expect(gate.getByText(/2 citations need attention/)).toBeInTheDocument();
    expect(gate.getByText(/1 unlisted citation/)).toBeInTheDocument();
  });

  it('says when the citation checks passed and never "Download allowed", with a current confirmation', () => {
    setup({ gate: { allowed: true, blocking: [], unlisted: 0 } }, [[key, 'current']]);
    const gate = within(screen.getByRole('region', { name: 'Citation checks' }));
    expect(gate.getByRole('heading', { name: 'Citation checks' })).toBeInTheDocument();
    expect(gate.getByText('Citation checks passed')).toBeInTheDocument();
    expect(gate.queryByText(/Download allowed/)).not.toBeInTheDocument();
    expect(item().getByText('Confirmed')).toBeInTheDocument();
  });

  // ---- The paid check, the exact text and the passage states -------------

  it('offers Check support for one citation, Check all citations, and shows the masked text that would be sent', async () => {
    const support = vi.fn(() => ({ ok: true as const, text: '{"task":"support_check","proposition":"[[PARTY_1]] was not heard"}' }));
    const p = setup({ onCheckSupport: vi.fn(), onCheckAll: vi.fn(), supportPreview: support });
    await userEvent.click(item().getByRole('button', { name: 'Check support' }));
    expect(p.onCheckSupport).toHaveBeenCalledWith(key);
    await userEvent.click(screen.getByRole('button', { name: 'Check all citations' }));
    expect(p.onCheckAll).toHaveBeenCalledTimes(1);
    expect(item().getByText(/\[\[PARTY_1\]\] was not heard/)).toBeInTheDocument();
  });

  it('updates an open support preview when the paragraph changes and never shows the old text', async () => {
    const oldBody = '{"task":"support_check","proposition":"[[PARTY_1]] was not heard"}';
    const newBody = '{"task":"support_check","proposition":"[[PARTY_1]] paid the fee"}';
    let body = oldBody;
    const support = vi.fn(() => ({ ok: true as const, text: body }));
    const base: CitationCheckPanelProps & SupportControls = { checks: [check], status: () => 'found',
      states: new Map([[key, 'missing']]), passageText: () => 'an order of transfer must record reasons',
      gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
      hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, supportPreview: support };
    const { rerender } = render(<CitationCheckPanel {...base} />);
    await userEvent.click(item().getByText('See what is sent'));
    expect(item().getByText(oldBody)).toBeInTheDocument();
    body = newBody;
    rerender(<CitationCheckPanel {...base} checks={[{ ...check, proposition: 'A transfer with reasons is fair.' }]}
      passageText={() => 'the order records its reasons'} />);
    expect(item().queryByText(oldBody)).not.toBeInTheDocument();
    expect(item().getByText(newBody)).toBeInTheDocument();
  });

  it('updates an open support preview when the occurrence start moves, though sentence and passage stay the same', async () => {
    const oldBody = '{"task":"support_check","requestId":"preview-20"}';
    const newBody = '{"task":"support_check","requestId":"preview-28"}';
    let body = oldBody;
    const support = vi.fn(() => ({ ok: true as const, text: body }));
    const base: CitationCheckPanelProps & SupportControls = { checks: [check], status: () => 'found',
      states: new Map([[key, 'missing']]), passageText: () => 'an order of transfer must record reasons',
      gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
      hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, supportPreview: support };
    const { rerender } = render(<CitationCheckPanel {...base} />);
    await userEvent.click(item().getByText('See what is sent'));
    expect(item().getByText(oldBody)).toBeInTheDocument();
    body = newBody;
    rerender(<CitationCheckPanel {...base}
      checks={[{ ...check, occurrence: { ...check.occurrence, start: 20 } }]} />);
    expect(item().queryByText(oldBody)).not.toBeInTheDocument();
    expect(item().getByText(newBody)).toBeInTheDocument();
  });

  it('updates an open support preview when the matter and register it is built from change', async () => {
    const oldBody = '{"task":"support_check","proposition":"Asrin Dev was not heard"}';
    const newBody = '{"task":"support_check","proposition":"[[PARTY_1]] was not heard"}';
    const first = vi.fn(() => ({ ok: true as const, text: oldBody }));
    const base: CitationCheckPanelProps & SupportControls = { checks: [check], status: () => 'found',
      states: new Map([[key, 'missing']]), passageText: () => 'an order of transfer must record reasons',
      gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
      hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, supportPreview: first };
    const { rerender } = render(<CitationCheckPanel {...base} />);
    await userEvent.click(item().getByText('See what is sent'));
    expect(item().getByText(oldBody)).toBeInTheDocument();
    const second = vi.fn(() => ({ ok: true as const, text: newBody }));
    rerender(<CitationCheckPanel {...base} supportPreview={second} />);
    expect(item().queryByText(oldBody)).not.toBeInTheDocument();
    expect(item().getByText(newBody)).toBeInTheDocument();
  });

  it('works out the support preview only when it is opened or a check is pressed', async () => {
    const support = vi.fn(() => ({ ok: true as const, text: '{"task":"support_check","proposition":"[[PARTY_1]] was not heard"}' }));
    setup({ onCheckSupport: vi.fn(), onCheckAll: vi.fn(), supportPreview: support });
    expect(support).not.toHaveBeenCalled();
    await userEvent.click(item().getByText('See what is sent'));
    expect(support).toHaveBeenCalled();
    expect(item().getByText(/\[\[PARTY_1\]\] was not heard/)).toBeInTheDocument();
  });

  it('says why support was not checked when the judgment may not be sent to the model', () => {
    setup({ checks: [{ ...check, support: 'not_checked', supportOutcome: 'not_run',
      supportReason: 'The terms do not allow sending this passage to the model, so support was not checked.' }] });
    expect(item().getByText(/do not allow sending this passage to the model/i)).toBeInTheDocument();
  });

  it('tells a changed passage from one that could not be read in this session', () => {
    setup({ checks: [{ ...check, passageStatus: 'changed', quotation: 'not_checked' }] }, [[key, 'lapsed']]);
    expect(item().getByText(/changed after it was marked/i)).toBeInTheDocument();
  });

  it('disables Recheck on every row while a support check runs, so no press pays twice', () => {
    setup({ checks: [{ ...check, identity: 'lookup_failed', passageStatus: 'lookup_failed',
      support: 'not_checked', supportOutcome: 'lookup_failed', quotation: 'not_checked' }],
    status: () => 'lookup_failed', supportBusy: true, onCheckAll: vi.fn() });
    expect(item().getByRole('button', { name: 'Recheck' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Check all citations' })).toBeDisabled();
  });

  it('says a passage could not be read in this session, never that it was found', () => {
    setup({ checks: [{ ...check, passageStatus: 'lookup_failed', quotation: 'not_checked', support: 'not_checked' }],
      passageText: () => null, hasLocatableText: () => false });
    expect(item().getAllByText(/could not be read in this session/i).length).toBeGreaterThan(0);
    expect(item().queryByText(/passage not available/i)).not.toBeInTheDocument();
  });

  // ---- FX3: a definite finding blocks; a doubt stays confirmable -------------

  it('turns Confirm off with a plain reason when the quotation differs, and hides an old confirmation', () => {
    setup({ checks: [{ ...check, quotation: 'differs' }], status: () => 'found_details_differ' }, [[key, 'current']]);
    expect(item().getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(item().queryByText('Confirmed')).not.toBeInTheDocument();
    expect(item().getByText(/before you can confirm/i)).toBeInTheDocument();
  });

  it('says a wrong quotation does not match the judgment, names the citation and says what to do', () => {
    const citation = '(2031) 4 INV 7';
    const decorated = withRowContext({ ...check, quotation: 'differs' }, { citation, details: [] });
    setup({ checks: [decorated], status: () => 'found_details_differ' });
    expect(item().getByText(`The quotation does not match the judgment ${citation}. Correct the quotation or remove it.`))
      .toBeInTheDocument();
    expect(item().getByText('Overall: The quotation does not match the judgment')).toBeInTheDocument();
  });

  it('names each differing detail with what was typed and what the judgment has', () => {
    const decorated = withRowContext({ ...check, identity: 'details_differ', differingFields: ['citation'] }, {
      citation: '', details: [{ field: 'citation', typed: '(2031) 9 INV 999', found: '(2031) 4 INV 7' }],
    });
    setup({ checks: [decorated], status: () => 'found_details_differ' });
    expect(item().getByText('Citation differs. You typed (2031) 9 INV 999. The judgment has (2031) 4 INV 7.'))
      .toBeInTheDocument();
  });

  it('keeps a doubt that could not be checked confirmable', async () => {
    const p = setup({ checks: [{ ...check, quotation: 'not_checked' }] });
    await userEvent.click(item().getByRole('button', { name: 'Confirm' }));
    expect(p.onConfirm).toHaveBeenCalledWith(key);
  });
});
