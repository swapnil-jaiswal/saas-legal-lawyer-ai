// S2-PROBE: the Authorities tab learns whether Indian Kanoon is connected from one field of /v1/me, and never spends a
// lookup on the question. A relay that sends no field is "not known", and then the one answer that decides is a real
// lookup the relay refused as not_configured: exactly the behaviour before the field existed.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { relayFault } from '@arzi/core/relayFaults';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { CallResult, ChecksCore, IkClient, OutgoingBody } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';

const matter = (): MatterBodyV1 => ({ ...emptyMatter(),
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }] });

// The core over an empty body: these tests are about who asks the relay what, not about citations.
const core: ChecksCore = {
  citeOccurrences: () => [],
  propositionFor: () => '',
  identityFromMeta: () => ({ identity: 'found', differingFields: [] }),
  compareQuotation: () => ({ exact: true, firstDifferenceAt: null }),
  extractQuotations: () => [],
  parseSupportOutput: () => null,
  maskDeep: <T,>(v: T) => v,
  findUnmasked: () => [],
  buildMaskMapFromParties: () => ({ entries: [] }),
};

const NOT_CONFIGURED: CallResult<never> = { ok: false, status: 503, code: 'not_configured',
  message: 'This feature is not configured.', retryable: false };

const refusal = (): CallResult<never> => NOT_CONFIGURED;

function setup(over: Partial<AuthoritiesOptions> = {}) {
  const ik = { search: vi.fn(async () => refusal()), meta: vi.fn(async () => refusal()),
    doc: vi.fn(async () => refusal()), fragment: vi.fn(async () => refusal()) } satisfies IkClient;
  const options: AuthoritiesOptions = {
    matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f',
    matter: matter(),
    ik,
    model: { call: vi.fn() } as unknown as AuthoritiesOptions['model'],
    build: (op, req) => ({ ok: true, body: { op, json: JSON.stringify(req) } as OutgoingBody<typeof op> }),
    core,
    runChecksFn: vi.fn(async () => []),
    cache: { get: () => undefined, set: () => undefined, clear: () => undefined },
    now: () => AT,
    newId: () => 'id-1',
    editWith: vi.fn(),
    // The tab is open from the first render: this is the moment the old probe would have searched.
    active: true,
    ...over,
  };
  const view = renderHook(() => useAuthorities(options));
  return { view, ik, options };
}

/** Nothing is asked of Indian Kanoon at all: no search, no judgment, no fragment. */
const expectNoLookup = (ik: IkClient): void => {
  for (const call of [ik.search, ik.meta, ik.doc, ik.fragment]) expect(call).not.toHaveBeenCalled();
};

describe('useAuthorities: the connection is learned, never bought', () => {
  it('opening the tab sends no Indian Kanoon request when the relay sent the field', async () => {
    for (const ikConnected of [true, false]) {
      const { view, ik } = setup({ ikConnected });
      await waitFor(() => expect(view.result.current.passagesLoaded).toBe(true));
      // The local checks ran; the service was not asked anything.
      await act(async () => { await Promise.resolve(); });
      expectNoLookup(ik);
    }
  });

  it('a false field shows the notice at once, with no lookup made to ask', async () => {
    const { view, ik } = setup({ ikConnected: false });
    expect(view.result.current.ikNotConnected).toBe(true);
    await act(async () => { await Promise.resolve(); });
    expectNoLookup(ik);
  });

  it('a true field offers the search and says nothing about a connection', async () => {
    const { view } = setup({ ikConnected: true });
    expect(view.result.current.ikNotConnected).toBe(false);
  });

  it('an older relay with no field decides on a real lookup refused as not configured', async () => {
    const { view, ik } = setup();
    // Unknown is not "not connected": the tab is shown until something really says otherwise.
    expect(view.result.current.ikNotConnected).toBe(false);
    await act(async () => {
      const answer = await view.result.current.search('dismissal without notice', 0);
      expect(answer).toEqual(refusal());
    });
    await waitFor(() => expect(view.result.current.ikNotConnected).toBe(true));
    // That one lookup was the advocate's own search, and it was answered without a lookup to Indian Kanoon.
    expect(ik.search).toHaveBeenCalledTimes(1);
    expect(ik.meta).not.toHaveBeenCalled();
  });

  it('a real refusal is never undone by a field that said connected', async () => {
    const { view } = setup({ ikConnected: true });
    await act(async () => { await view.result.current.search('dismissal without notice', 0); });
    await waitFor(() => expect(view.result.current.ikNotConnected).toBe(true));
  });

  it('a service error never reads as not connected', async () => {
    const { view } = setup({ ik: { search: vi.fn(async () => ({ ok: false, status: 502, code: 'upstream_error',
      message: 'generic', retryable: true })), meta: vi.fn(), doc: vi.fn(), fragment: vi.fn() } as unknown as IkClient });
    await act(async () => { await view.result.current.search('dismissal without notice', 0); });
    await waitFor(() => expect(view.result.current.checksError).toBeNull());
    expect(view.result.current.ikNotConnected).toBe(false);
  });

  it('a search stopped before sending returns a not-counted code, not network', async () => {
    // Decision: nothing left the browser, so the fault must not say the app cannot tell whether a search was used.
    const controller = new AbortController();
    controller.abort();
    const { view, ik } = setup({ signal: controller.signal, ikConnected: true });
    const answer = await view.result.current.search('dismissal without notice', 0);
    expect(answer).toMatchObject({ ok: false, code: 'unauthenticated' });
    if (!answer.ok) expect(relayFault('ik', answer.code).counted).toBe('not_counted');
    expect(ik.search).not.toHaveBeenCalled();
  });
});
