// The new-version line on the real App: shown only when nothing is waiting to be saved, the press saves first and
// reloads once, a failed save stays and says so, Later hides it, and it is off without the page's own main script.
// The workspace is a stub using the real unsaved-edits guard and handed the App's dictation guard ref.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const OLD = '/assets/main-old123.js';
const NEW = '/assets/main-new456.js';
const READY = 'A new version of Arzi is ready.';
const UNSAVED = 'The draft could not be saved, so the page was not reloaded.';
const DOC_READING = 'The document is still being read. If you leave this draft, the answer is lost.';
const TYPED_TITLE = 'A new draft has words typed in it. Reloading loses them.';
const TITLE = 'Invented bail plea';

const spy = vi.hoisted(() => ({
  served: '/assets/main-old123.js',
  indexCalls: 0,
  flush: null as (() => Promise<boolean>) | null,
  order: [] as string[],
}));

vi.mock('./MatterWorkspace', async () => {
  const React = await import('react');
  const unsaved = await import('./unsavedEdits');
  const entry = { save: () => true, discard: () => undefined };
  const Editor = ({ typed }: { typed: boolean }) => {
    unsaved.useReportUnsaved('paragraph:facts:p7', typed ? entry : null, 'Facts, paragraph 7');
    return null;
  };
  const ReadingTyped = ({ typed }: { typed: boolean }) => {
    unsaved.useReportUnsaved('question:reading:doc-1', typed ? {
      save: () => false, discard: () => undefined,
      label: 'Ask a follow-up question', blocked: 'A question typed in the reading box is not saved until it is sent.',
      reloadOnly: true,
    } : null);
    return null;
  };
  type P = {
    draftId: string;
    unsavedGuardRef?: React.RefObject<never>;
    dictationGuardRef?: React.RefObject<unknown>;
    registerFlush?: (flush: (() => Promise<boolean>) | null) => void;
  };
  return {
    MatterWorkspace: (p: P) => {
      const [typed, setTyped] = React.useState(false);
      const [due, setDue] = React.useState(false);
      const [reading, setReading] = React.useState(false);
      const [readingTyped, setReadingTyped] = React.useState(false);
      const [dictating, setDictating] = React.useState(false);
      const dictatingRef = React.useRef(false);
      dictatingRef.current = dictating;
      const { edits, choice } = unsaved.useUnsavedGuard(p.unsavedGuardRef as never, due, false, reading);
      const registerFlush = p.registerFlush;
      React.useLayoutEffect(() => {
        if (registerFlush === undefined) return undefined;
        registerFlush(() => {
          const flush = spy.flush;
          if (flush === null) return Promise.resolve(true);
          spy.order.push('save');
          return flush();
        });
        return () => registerFlush(null);
      }, [registerFlush]);
      const guardRef = p.dictationGuardRef;
      React.useLayoutEffect(() => {
        if (guardRef === undefined) return undefined;
        guardRef.current = {
          hasPending: () => dictatingRef.current,
          stopRecording: () => undefined,
          discardPending: () => undefined,
          onStart: () => () => undefined,
        };
        return () => { guardRef.current = null; };
      }, [guardRef]);
      return React.createElement('div', null,
        React.createElement('div', null, `Workspace ${p.draftId}`),
        React.createElement('button', { type: 'button', onClick: () => setTyped((v) => !v) }, 'Typed words'),
        React.createElement('button', { type: 'button', onClick: () => setDue((v) => !v) }, 'Answer on its way'),
        React.createElement('button', { type: 'button', onClick: () => setReading((v) => !v) }, 'Reading on its way'),
        React.createElement('button', { type: 'button', onClick: () => setReadingTyped((v) => !v) }, 'Typed reading question'),
        React.createElement('button', { type: 'button', onClick: () => setDictating((v) => !v) }, 'Dictation waiting'),
        React.createElement(unsaved.UnsavedEditsContext.Provider, { value: edits },
          React.createElement(Editor, { typed }), React.createElement(ReadingTyped, { typed: readingTyped }), choice));
    },
  };
});

const approvalStore = () =>
  createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const addMainScript = (): HTMLScriptElement => {
  const el = document.createElement('script');
  el.type = 'module';
  el.src = OLD;
  document.head.appendChild(el);
  return el;
};

const renderApp = (empty = false, opts: { allowance?: boolean; fetchImpl?: typeof fetch } = {}) => {
  const fake = fakeStore(empty ? [] : [record({ id: 'd1', title: TITLE }, {})]);
  const me = opts.allowance === true
    ? { ...meOk, allowance: { period: null, leftMicroUsd: null, pct: 100,
      stops: [{ limit: 'day_drafts', untilMs: Date.parse('2026-12-22T18:30:00.000Z') }] } }
    : meOk;
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: me as typeof meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: opts.fetchImpl ?? ((async () => new Response('{}', { status: 500 })) as unknown as typeof fetch),
      }}
    />,
  );
  return fake;
};

const pass = async (ms: number): Promise<void> => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
};
const pageText = (): string => document.body.textContent ?? '';
const line = (): HTMLElement | null => screen.queryByText(READY);

const openDraft = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  fireEvent.click(await screen.findByRole('button', { name: TITLE }));
  await screen.findByText('Workspace d1');
};

// Two looks at the new name a minute apart: the line is confirmed.
// Only for the Reload tests: window.location is replaced by a live view whose reload is a spy.
const fakeLocation = (): ReturnType<typeof vi.fn> => {
  const real = window.location;
  const reload = vi.fn(() => { spy.order.push('reload'); });
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      get href() { return real.href; }, get hash() { return real.hash; }, get origin() { return real.origin; },
      get pathname() { return real.pathname; }, get search() { return real.search; },
      reload, assign: (u: string) => real.assign(u), replace: (u: string) => real.replace(u),
      toString: () => real.href,
    },
  });
  return reload;
};

const setPhone = (phone: boolean): void => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: query.includes('max-width') ? phone : !phone,
      media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    }) as MediaQueryList,
  });
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  spy.served = OLD;
  spy.indexCalls = 0;
  spy.flush = null;
  spy.order = [];
  document.head.querySelectorAll('script').forEach((el) => el.remove());
  addMainScript();
  vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-type': 'text/javascript' } });
    spy.indexCalls += 1;
    return new Response(`<html><head><script type="module" src="${spy.served}"></script></head></html>`, {
      status: 200, headers: { 'content-type': 'text/html' },
    });
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'matchMedia');
  localStorage.clear();
});

describe('the new-version line', () => {
  it('stays away while unsaved words wait, and appears once they are gone', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Typed words' }));
    await pass(60_000);
    expect(line()).toBeNull();
    await pass(10_000);
    expect(line()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Typed words' }));
    await pass(5_000);
    expect(line()).not.toBeNull();
    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Reload' }));
    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Later' }));
  }, 30_000);

  it('stays away while a section answer is on its way, and appears once it lands', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Answer on its way' }));
    await pass(60_000);
    expect(line()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Answer on its way' }));
    await pass(5_000);
    expect(line()).not.toBeNull();
  }, 30_000);

  it('stays away while dictation waits, and appears once it ends', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Dictation waiting' }));
    await pass(60_000);
    expect(line()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dictation waiting' }));
    await pass(5_000);
    expect(line()).not.toBeNull();
  }, 30_000);

  it('stays away while a document reading is on its way, and appears once it ends', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    await pass(60_000);
    expect(line()).toBeNull();
    await pass(10_000);
    expect(line()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    await pass(5_000);
    expect(line()).not.toBeNull();
  }, 30_000);

  it('Reload asks before dropping a document reading whose answer is on its way', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    await pass(60_000);
    await pass(5_000);
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    const reload = fakeLocation();
    spy.flush = vi.fn(async () => true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(screen.getByText(DOC_READING)).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Leave and lose the answer' }));
    await pass(0);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(spy.order).toEqual(['save', 'reload']);
  }, 30_000);

  it('does not reload when a document reading starts while the save before reload is on its way', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    await pass(60_000);
    await pass(5_000);
    const reload = fakeLocation();
    let finish: (saved: boolean) => void = () => undefined;
    spy.flush = vi.fn()
      .mockReturnValueOnce(new Promise<boolean>((resolve) => { finish = resolve; }))
      .mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(spy.flush).toHaveBeenCalledTimes(1);
    // The paid reading starts while the save is still on its way.
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    await act(async () => { finish(true); await Promise.resolve(); });
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText(DOC_READING)).toBeTruthy();
    expect(line()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Leave and lose the answer' }));
    await pass(0);
    expect(reload).toHaveBeenCalledTimes(1);
  }, 30_000);

  it('does not reload when unsaved words appear while the save before reload is on its way', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    await pass(60_000);
    await pass(5_000);
    const reload = fakeLocation();
    let finish: (saved: boolean) => void = () => undefined;
    spy.flush = vi.fn()
      .mockReturnValueOnce(new Promise<boolean>((resolve) => { finish = resolve; }))
      .mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    fireEvent.click(screen.getByRole('button', { name: 'Typed words' }));
    await act(async () => { finish(true); await Promise.resolve(); });
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'You have an unfinished edit.' })).toBeTruthy();
  }, 30_000);

  it('stays away while the new draft form holds typed words, and Reload asks before losing them', async () => {
    spy.served = NEW;
    renderApp(true);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    const title = await screen.findByRole('textbox', { name: 'Case title' });
    fireEvent.change(title, { target: { value: 'Invented typed title' } });
    await pass(60_000);
    await pass(10_000);
    expect(line()).toBeNull();
    fireEvent.change(title, { target: { value: '' } });
    await pass(5_000);
    expect(line()).not.toBeNull();
    // Typed again: the line stays (it never blinks while typing) and the press is what is guarded.
    fireEvent.change(title, { target: { value: 'Invented typed title' } });
    const reload = fakeLocation();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText(TYPED_TITLE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reload anyway' }));
    await pass(0);
    expect(reload).toHaveBeenCalledTimes(1);
  }, 30_000);

  it('a typed question in a document reading holds the line, but leaving for the Drafts list does not ask about it', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Typed reading question' }));
    await pass(60_000);
    await pass(10_000);
    expect(line()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Typed reading question' }));
    await pass(5_000);
    expect(line()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Typed reading question' }));
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await pass(0);
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).toBeNull();
    expect(await screen.findByRole('button', { name: TITLE })).toBeTruthy();
  }, 30_000);

  it('the typed new draft question is announced, focused on Stay, and Stay gives the focus back to Reload', async () => {
    spy.served = NEW;
    renderApp(true);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    const title = await screen.findByRole('textbox', { name: 'Case title' });
    await pass(60_000);
    await pass(5_000);
    expect(line()).not.toBeNull();
    fireEvent.change(title, { target: { value: 'Invented typed title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    const stay = screen.getByRole('button', { name: 'Stay here' });
    expect(stay).toHaveFocus();
    await pass(100);
    expect(document.getElementById('app-announcer')?.textContent).toBe(TYPED_TITLE);
    fireEvent.click(stay);
    await pass(0);
    expect(screen.queryByRole('group', { name: TYPED_TITLE })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload' })).toHaveFocus();
  }, 30_000);

  it('Reload asks about a typed question in a document reading before reloading', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    await pass(60_000);
    await pass(5_000);
    fireEvent.click(screen.getByRole('button', { name: 'Typed reading question' }));
    const reload = fakeLocation();
    spy.flush = vi.fn(async () => true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText('A question typed in the reading box is not saved until it is sent.')).toBeTruthy();
  }, 30_000);

  it('Reload saves the open draft first, then reloads once', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    spy.flush = vi.fn(async () => true);
    await pass(60_000);
    await pass(5_000);
    const reload = fakeLocation();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(spy.flush).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(spy.order).toEqual(['save', 'reload']);
  }, 30_000);

  it('asks before dropping a typed Request more note on Reload', async () => {
    spy.served = NEW;
    renderApp(false, { allowance: true });
    await pass(60_000);
    await pass(5_000);
    expect(line()).not.toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Request more' }));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Please allow more for an invented review.' } });
    const reload = fakeLocation();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText('A request for more has not been sent. Reloading loses it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reload anyway' }));
    await pass(0);
    expect(reload).toHaveBeenCalledTimes(1);
  }, 30_000);

  it('asks about a reading started during the save although the unsent note was already given up', async () => {
    spy.served = NEW;
    renderApp(false, { allowance: true });
    await openDraft();
    await pass(60_000);
    await pass(5_000);
    fireEvent.click(await screen.findByRole('button', { name: 'Request more' }));
    fireEvent.change(screen.getAllByLabelText('Note')[0] as HTMLElement, { target: { value: 'Please allow more for an invented review.' } });
    const reload = fakeLocation();
    let finish: (saved: boolean) => void = () => undefined;
    spy.flush = vi.fn()
      .mockReturnValueOnce(new Promise<boolean>((resolve) => { finish = resolve; }))
      .mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    fireEvent.click(screen.getByRole('button', { name: 'Reload anyway' }));
    await pass(0);
    expect(spy.flush).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    await act(async () => { finish(true); await Promise.resolve(); });
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText(DOC_READING)).toBeTruthy();
  }, 30_000);

  it('asks about a second reading when the one already given up ended during the save', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    await pass(60_000);
    await pass(5_000);
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    await pass(0);
    const reload = fakeLocation();
    let finish: (saved: boolean) => void = () => undefined;
    spy.flush = vi.fn()
      .mockReturnValueOnce(new Promise<boolean>((resolve) => { finish = resolve; }))
      .mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    fireEvent.click(screen.getByRole('button', { name: 'Leave and lose the answer' }));
    await pass(0);
    expect(spy.flush).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    await pass(0);
    fireEvent.click(screen.getByRole('button', { name: 'Reading on its way' }));
    await act(async () => { finish(true); await Promise.resolve(); });
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Leave and lose the answer' })).toBeTruthy();
  }, 30_000);

  it('asks before dropping a Request more send that is on its way on Reload', async () => {
    spy.served = NEW;
    const never = new Promise<Response>(() => undefined);
    renderApp(false, { allowance: true, fetchImpl: (() => never) as unknown as typeof fetch });
    await pass(60_000);
    await pass(5_000);
    expect(line()).not.toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Request more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await pass(0);
    const reload = fakeLocation();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText('A request for more has not been sent. Reloading loses it.')).toBeTruthy();
  }, 30_000);

  it('a failed save stays on the page, says so, and does not reload', async () => {
    spy.served = NEW;
    renderApp();
    await openDraft();
    spy.flush = vi.fn(async () => false);
    await pass(60_000);
    await pass(5_000);
    const reload = fakeLocation();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await pass(0);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText(UNSAVED)).toBeTruthy();
    expect(line()).not.toBeNull();
    // The status holds only its words: the error stands beside it, not inside it.
    const status = screen.getByText(READY);
    expect(status.getAttribute('role')).toBe('status');
    expect(status.contains(screen.getByText(UNSAVED))).toBe(false);
  }, 30_000);

  it('Later hides the line until the next page load', async () => {
    spy.served = NEW;
    renderApp();
    await pass(60_000);
    await pass(5_000);
    expect(line()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(line()).toBeNull();
    await pass(60 * 60_000);
    expect(line()).toBeNull();
    expect(pageText()).not.toContain(READY);
  }, 30_000);

  it('no line without a main script on the page, and the site is not asked', async () => {
    document.head.querySelectorAll('script').forEach((el) => el.remove());
    spy.served = NEW;
    renderApp();
    await pass(60_000);
    await pass(60 * 60_000);
    expect(line()).toBeNull();
    expect(spy.indexCalls).toBe(0);
  }, 30_000);

  it('on a phone width the line is the in-flow wrapping banner, with both buttons inside it', async () => {
    setPhone(true);
    spy.served = NEW;
    renderApp();
    await pass(60_000);
    await pass(5_000);
    const status = screen.getByText(READY);
    // role="status" holds only the words: the buttons stand beside it, in the same banner.
    expect(status.getAttribute('role')).toBe('status');
    expect(within(status).queryByRole('button')).toBeNull();
    const banner = status.closest('.app-banner') as HTMLElement;
    expect(banner.className).toBe('app-banner app-banner--info');
    expect(within(banner).getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(within(banner).getByRole('button', { name: 'Later' })).toBeTruthy();
    expect(banner.closest('[role="dialog"]')).toBeNull();
  }, 30_000);
});
