// What the citation panel says once the download is open because the advocate checked a citation himself: it may
// not claim the citation is on the list or confirmed.
import { useCallback, useState } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { citeOccurrences, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { CitationCheckPanel } from '../features/authorities/CitationCheckPanel';
import { emptyMatter } from '@arzi/core/matterOps';
import type * as M from '@arzi/core/matter';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { BuildOutgoing, ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2031-03-14T10:00:00.000Z';
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput: () => null,
  maskDeep: <T,>(v: T) => v,
  findUnmasked: () => [],
  buildMaskMapFromParties: () => ({ entries: [] }),
};
const section = (text: string): M.MatterBodyV1['sections'] => ({
  grounds: { sectionId: 'grounds', status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g-1', text, factIds: [], basis: null }] }] },
});
const matterFor = (text: string, authorities: M.MatterBodyV1['authorities'] = []): M.MatterBodyV1 => ({
  ...emptyMatter(), sections: section(text), authorities,
});

const setup = (start: M.MatterBodyV1) => {
  let saved = start;
  const ik = {
    search: vi.fn(), meta: vi.fn(), doc: vi.fn(), fragment: vi.fn(),
  } as unknown as IkClient;
  const buildSpy = vi.fn(() => ({ ok: true, body: { op: 'search', json: '{}' } as never }));
  const build = buildSpy as unknown as BuildOutgoing;
  const model = { call: vi.fn() };
  const cache: JudgmentCache = { get: () => undefined, set: () => undefined, clear: () => undefined };
  const editSpy = vi.fn<(change: (current: M.MatterBodyV1) => M.MatterBodyV1) => void>();
  const hook = renderHook(() => {
    const [matter, setMatter] = useState(start);
    const editWith = useCallback((change: (current: M.MatterBodyV1) => M.MatterBodyV1) => {
      editSpy(change);
      setMatter((current) => { const next = change(current); saved = next; return next; });
    }, []);
    const options: AuthoritiesOptions = {
      matterId: 'd1', matter, ik, model: model as never, build, core,
      runChecksFn: async () => [], cache, now: () => AT, newId: () => 'a-manual', editWith, active: false,
    };
    const authorities = useAuthorities(options);
    return { authorities, matter };
  });
  return { hook, saved: () => saved, editWith: editSpy, ik: ik as unknown as Record<string, ReturnType<typeof vi.fn>>,
    build: buildSpy, model };
};

beforeEach(() => { vi.restoreAllMocks(); });

const panel = (a: ReturnType<typeof setup>['hook']['result']['current']['authorities']) => render(
  <CitationCheckPanel checks={a.checks} status={() => 'not_checked'} states={a.states} passageText={a.passageText}
    gate={a.gate} manualCoveredKeys={a.manualCoveredKeys} hasLocatableText={a.hasLocatableText} onConfirm={a.onConfirm} onRecheck={a.onRecheck} busy={false}
    selfCheck={{ outcomeOf: a.outcomeOf, recordOf: a.recordOf, onOpenForm: () => undefined }} />);

const selfChecked = async () => {
  const s = setup(matterFor(`Relied on ${CITE} here.`));
  const a = () => s.hook.result.current.authorities;
  await waitFor(() => expect(a().outcomeOf('g-1:plain:0').mayRecord).toBe(true));
  act(() => a().recordSelfCheck('g-1:plain:0', { where: 'book', reference: 'p 4', checkedOn: '2031-03-01', affirmed: true }));
  await waitFor(() => expect(a().gate.allowed).toBe(true));
  return a();
};

describe('citation panel after the advocate’s own check', () => {
  it('does not claim an unlisted, self-checked citation is on the list and confirmed', async () => {
    // Decision gs7: a self-checked citation whose support check did not pass is a gap, so no "Every citation ..." note
    // and no clearance sentence appear; the panel warns not checked instead.
    panel(await selfChecked());
    expect(screen.queryByText(/on the authorities list and confirmed/)).toBeNull();
    expect(screen.queryByText(/The app did not check the ones you checked yourself/)).toBeNull();
    expect(screen.queryByText('Citation checks passed')).toBeNull();
    expect(screen.getByText(/could not check whether the passage supports it/)).toBeInTheDocument();
  });

  it('does not tell him to replace a plain citation he checked, for want of a passage it never had', async () => {
    panel(await selfChecked());
    expect(screen.queryByText(/cannot locate this passage/)).toBeNull();
  });

  it('does not say so about a plain citation of a judgment confirmed by hand either', async () => {
    const s = setup(matterFor(`Relied on ${CITE} here.`));
    const a = () => s.hook.result.current.authorities;
    await act(async () => { await a().confirmManually(CITE, { passage: 'An invented passage.', paragraphNumber: '12',
      sourceUrl: 'https://example.com/judgment/1', affirmed: true }); });
    await waitFor(() => expect(a().gate.allowed).toBe(true));
    panel(a());
    expect(screen.queryByText(/cannot locate this passage/)).toBeNull();
  });

  it('still says it for a marked passage that is not there', async () => {
    const s = setup(matterFor('Relied on {{cite:a-1#p1}} here.', [{ source: 'search', addedAt: AT, identity: 'found',
      passages: [], authority: { id: 'a-1', ikDocId: '4242', title: 'Zq v. State', citation: CITE, court: 'Zq Court',
        date: null, fetchedAt: AT } }]));
    panel(s.hook.result.current.authorities);
    expect(screen.getByText(/cannot locate this passage/)).toBeInTheDocument();
  });

  it('names a plain-text citation confirmed by hand in the download gate as not checked, never as passed', async () => {
    const s = setup(matterFor(`Relied on ${CITE} here.`));
    const a = () => s.hook.result.current.authorities;
    await act(async () => { await a().confirmManually(CITE, { passage: 'An invented passage.', paragraphNumber: '12',
      sourceUrl: 'https://example.com/judgment/1', affirmed: true }); });
    await waitFor(() => expect(a().gate.allowed).toBe(true));
    expect(a().gate.supportGaps).toEqual([{ kind: 'not_checked', count: 1, keys: ['g-1:plain:0'] }]);
    panel(a());
    expect(screen.queryByText('Citation checks passed')).toBeNull();
    expect(screen.queryByText('No citation needs attention')).toBeNull();
    expect(screen.getByText(/could not check whether the passage supports it/)).toBeInTheDocument();
  });

  it('puts a self-checked plain-text citation in the download gate gaps, not only in the panel', async () => {
    const a = await selfChecked();
    expect(a.gate.supportGaps).toEqual([{ kind: 'not_checked', count: 1, keys: ['g-1:plain:0'] }]);
  });
});
