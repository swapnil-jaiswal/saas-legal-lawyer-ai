// Wiring, step 1: the hook. Options are stable, so no render can start a loop.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AT, caseRecordOf, matterOf, paperOf } from '@arzi/core/caseFixtures';
import type { CaseRegisterDeps } from '../contractCaseRegister';
import { openCaseStore } from '../storage/caseStore';
import { useCaseRegister } from './useCaseRegister';

const now = () => AT;
const drafts = [paperOf('d1'), paperOf('d2', matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } }))];
const deps: CaseRegisterDeps = { openStore: openCaseStore };

describe('useCaseRegister', () => {
  it('opens nothing while the switch is off', () => {
    const options = { deps: undefined, accountKey: 'invented-off', email: null, caseId: 'd1', drafts, now };
    const { result } = renderHook(() => useCaseRegister(options));
    expect(result.current.record).toBeNull();
  });
  it('says when the record is missing, then stores a change', async () => {
    const options = { deps, accountKey: 'invented-on', email: null, caseId: 'd1', drafts, now };
    const { result } = renderHook(() => useCaseRegister(options));
    await waitFor(() => expect(result.current.record).toBe('missing'));
    expect(result.current.papers.map((one) => one.meta.id)).toEqual(['d1', 'd2']);
    await (await openCaseStore('invented-on')).update('d1', () => caseRecordOf());
    await act(async () => { expect(await result.current.change((record) => ({ ...record, entries: [{ id: 'e1', versions: [] }] }))).toBe(true); });
    await waitFor(() => expect(result.current.record).toMatchObject({ entries: [{ id: 'e1' }] }));
  });
  it('shows no case of the account before', async () => {
    const openStore = vi.fn(openCaseStore);
    const shared = { openStore };
    await (await openCaseStore('invented-first')).update('d1', () => caseRecordOf());
    const { result, rerender } = renderHook(({ accountKey }) => useCaseRegister({ deps: shared, accountKey, email: null, caseId: 'd1', drafts, now }), { initialProps: { accountKey: 'invented-first' } });
    await waitFor(() => expect(result.current.record).toMatchObject({ id: 'd1' }));
    rerender({ accountKey: 'invented-second' });
    await waitFor(() => expect(result.current.record).toBe('missing'));
  });
});
