// A new version of the page is known by its main script changing. The site answers a missing file with 200 and an
// HTML page, so only the content type of the script says yes. A new name counts only after two looks at least a
// minute apart, with the same name both times. All outside things are passed in.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewVersionWatch, ownScript, scriptIn } from './newVersion';

const OLD = '/assets/main-old123.js';
const NEW = '/assets/main-new456.js';
const OTHER = '/assets/main-other789.js';

const page = (src: string | null): string =>
  src === null
    ? '<!doctype html><html><body><div id="root"></div></body></html>'
    : `<!doctype html><html><head><script type="module" crossorigin src="${src}"></script></head><body></body></html>`;

const html = (body: string, status = 200): Response =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
const js = (): Response => new Response(null, { status: 200, headers: { 'content-type': 'text/javascript; charset=utf-8' } });

const addScript = (src: string): HTMLScriptElement => {
  const el = document.createElement('script');
  el.type = 'module';
  el.src = src;
  document.head.appendChild(el);
  return el;
};

afterEach(() => {
  document.head.querySelectorAll('script').forEach((el) => el.remove());
  vi.useRealTimers();
});

const docWith = (src: string | null): Document => {
  document.head.querySelectorAll('script').forEach((el) => el.remove());
  if (src !== null) addScript(src);
  return document;
};

// A fake site: GET "/" answers the index page, HEAD of a script answers as 'script' says.
const site = (o: {
  index?: () => Response | Promise<Response>;
  script?: (url: string) => Response | Promise<Response>;
} = {}) =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'HEAD') return o.script ? o.script(String(input)) : js();
    if (o.index) return o.index();
    return html(page(NEW));
  }) as unknown as typeof fetch;

const clock = (start = 1_000_000): { now: () => number; advance: (ms: number) => void } => {
  let t = start;
  return { now: () => t, advance: (ms) => { t += ms; } };
};

describe('ownScript and scriptIn', () => {
  it('reads the page\'s own main script and ignores any other script', () => {
    docWith(null);
    addScript('https://accounts.example.com/gsi/client');
    addScript('/assets/other-abc.js');
    const main = addScript(OLD);
    main.setAttribute('data-x', '1');
    expect(ownScript(document)).toBe(OLD);
  });

  it('is null when the page has no main script', () => {
    docWith(null);
    addScript('/assets/other-abc.js');
    expect(ownScript(document)).toBeNull();
  });

  it('reads the same pattern from the fetched index text only', () => {
    expect(scriptIn(page(NEW))).toBe(NEW);
    expect(scriptIn(page('/assets/chunk-xyz.js'))).toBeNull();
    expect(scriptIn('<html><script src="/assets/main-abc.js"></script></html>')).toBeNull();
    expect(scriptIn('<html><script type="text/javascript" src="/assets/main-abc.js"></script></html>')).toBeNull();
    expect(scriptIn(page(null))).toBeNull();
    expect(scriptIn('')).toBeNull();
  });
});

describe('the new version watch', () => {
  const watch = (fetchImpl: typeof fetch, src = OLD, c = clock(), online = true, visible = true) =>
    createNewVersionWatch({ doc: docWith(src), fetchImpl, now: c.now, isVisible: () => visible, isOnline: () => online });

  it('the same script is "same" and asks the site once', async () => {
    const fetchImpl = vi.fn(async () => html(page(OLD))) as unknown as typeof fetch;
    const w = watch(fetchImpl);
    expect(await w.look()).toBe('same');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith('/', expect.objectContaining({ cache: 'no-store', credentials: 'omit' }));
  });

  it('sees a new script once, asks it with HEAD, and counts it only at the second look a minute later', async () => {
    const c = clock();
    const fetchImpl = site();
    const w = watch(fetchImpl, OLD, c);
    expect(await w.look()).toBe('seen');
    const head = vi.mocked(fetchImpl).mock.calls.find(([, init]) => init?.method === 'HEAD');
    expect(head?.[0]).toBe(NEW);
    expect(head?.[1]).toEqual(expect.objectContaining({ method: 'HEAD', cache: 'no-store' }));
    c.advance(59_999);
    expect(await w.look()).toBe('seen');
    c.advance(1);
    expect(await w.look()).toBe('new');
  });

  it('an index without a main script stays silent', async () => {
    const w = watch(site({ index: () => html(page(null)) }));
    expect(await w.look()).toBe('same');
  });

  it('a script answered as an HTML page with 200 never counts', async () => {
    const c = clock();
    const fetchImpl = site({ script: () => html('<!doctype html><html>missing</html>') });
    const w = watch(fetchImpl, OLD, c);
    expect(await w.look()).toBe('same');
    c.advance(120_000);
    expect(await w.look()).toBe('same');
  });

  it('an index answered 404 stays silent', async () => {
    const w = watch(site({ index: () => html('not found', 404) }));
    expect(await w.look()).toBe('same');
  });

  it('a look that takes longer than ten seconds gives "same" silently', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as unknown as typeof fetch;
    const w = watch(fetchImpl);
    const p = w.look();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await p).toBe('same');
  });

  it('the ten seconds cover reading the index body too, and a stalled body lets a later look go on', async () => {
    vi.useFakeTimers();
    let stall = true;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') return js();
      if (stall) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'text/html' }),
          text: () => new Promise<string>(() => undefined),
        } as unknown as Response;
      }
      return html(page(NEW));
    }) as unknown as typeof fetch;
    const w = watch(fetchImpl);
    const p = w.look();
    await vi.advanceTimersByTimeAsync(9_999);
    let settled = false;
    void p.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toBe('same');
    stall = false;
    expect(await w.look()).toBe('seen');
  });

  it('does not ask the site while offline', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const w = watch(fetchImpl, OLD, clock(), false);
    expect(await w.look()).toBe('same');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('one look at a new name is never enough, however late the second look is', async () => {
    const c = clock();
    const w = watch(site(), OLD, c);
    expect(await w.look()).toBe('seen');
    c.advance(10 * 60_000);
    expect(await w.look()).toBe('new');
  });

  it('two different new names in a row: the second name starts its own minute', async () => {
    const c = clock();
    let served = NEW;
    const fetchImpl = site({ index: () => html(page(served)) });
    const w = watch(fetchImpl, OLD, c);
    expect(await w.look()).toBe('seen');
    c.advance(70_000);
    served = OTHER;
    expect(await w.look()).toBe('seen');
    c.advance(30_000);
    expect(await w.look()).toBe('seen');
    c.advance(40_000);
    expect(await w.look()).toBe('new');
  });
});
