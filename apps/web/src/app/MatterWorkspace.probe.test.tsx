// S2-PROBE: opening a draft, and every tab of it, sends no Indian Kanoon request at all.
// The workspace used to send one small search on the first visit to the Authorities tab, only to learn whether the
// service is set up. That question is answered by /v1/me now, so a fake relay sees nothing: the proof is that the whole
// visit costs no request, also for a draft that holds parties (where the old probe would have gone out) and for a
// draft that holds none (where the old probe was refused before it left the browser).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const parties: Party[] = [{ id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' }];
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });

type Call = { url: string; body: string };
/** The fake relay: every request is recorded and answered with a service error, so nothing could be mistaken for work. */
const fakeFetch = () => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: typeof init?.body === 'string' ? init.body : '' });
    return new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }),
      { status: 500, headers: { 'content-type': 'application/json' } });
  });
  return { impl: impl as unknown as typeof fetch, calls };
};

let idn = 0;
const mount = (o: { body: MatterBodyV1; ikConnected?: boolean; fetchImpl: typeof fetch }) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({}, o.body as unknown as Record<string, unknown>)]).store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={o.fetchImpl}
      now={() => NOW}
      newId={() => `id-${++idn}`}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      {...(o.ikConnected === undefined ? {} : { ikConnected: o.ikConnected })}
    />,
  );

const openTab = (name: string): void => {
  fireEvent.click(screen.getByRole('tab', { name }));
};

afterEach(() => {
  cleanup();
});

describe('MatterWorkspace: no Indian Kanoon request to learn whether the service is connected', () => {
  it('opening the draft and every tab sends nothing to the relay', async () => {
    const relay = fakeFetch();
    mount({ body: matter(), fetchImpl: relay.impl });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Authorities' })).toBeInTheDocument());
    for (const tab of ['Entry', 'Preview', 'Sections', 'Questions', 'Authorities', 'Export']) {
      openTab(tab);
      await waitFor(() => expect(screen.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true'));
    }
    // The authorities list, the mark list and the checks are all on screen by now; none of it asked the service.
    expect(relay.calls.filter((call) => call.url.includes('/v1/ik'))).toEqual([]);
    expect(relay.calls).toEqual([]);
  });

  it('the field false shows the notice even for a draft with no party at all', async () => {
    const relay = fakeFetch();
    mount({ body: matter({ parties: [] }), ikConnected: false, fetchImpl: relay.impl });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Authorities' })).toBeInTheDocument());
    openTab('Authorities');
    await waitFor(() => expect(screen.getByText('Search of Indian Kanoon is not connected yet.')).toBeInTheDocument());
    expect(screen.queryByRole('searchbox', { name: 'Search Indian Kanoon' })).toBeNull();
    expect(relay.calls).toEqual([]);
  });

  it('the field true with no party asks for the party first and offers no search', async () => {
    const relay = fakeFetch();
    mount({ body: matter({ parties: [] }), ikConnected: true, fetchImpl: relay.impl });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Authorities' })).toBeInTheDocument());
    openTab('Authorities');
    await waitFor(() => expect(screen.getByText(/enter a party in the register first/i)).toBeInTheDocument());
    expect(screen.queryByRole('searchbox', { name: 'Search Indian Kanoon' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    expect(relay.calls).toEqual([]);
  });

  it('the field true with a party in the register offers the search box', async () => {
    const relay = fakeFetch();
    mount({ body: matter(), ikConnected: true, fetchImpl: relay.impl });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Authorities' })).toBeInTheDocument());
    openTab('Authorities');
    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' })).toBeInTheDocument());
    expect(relay.calls).toEqual([]);
  });

  it('an older relay with no field keeps the tab as it was: the box, and no lookup made by the workspace', async () => {
    const relay = fakeFetch();
    mount({ body: matter(), fetchImpl: relay.impl });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Authorities' })).toBeInTheDocument());
    openTab('Authorities');
    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' })).toBeInTheDocument());
    expect(relay.calls).toEqual([]);
  });
});
