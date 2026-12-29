// A new version of the page: the index still names the page's own main script, or it names another one. The live
// site answers a missing file with 200 and an HTML page, so the script's content type is the test, never the status.
// A new name counts only after two looks at least a minute apart with the same name: during a release some places
// still serve the old index. Everything outside is passed in; nothing here reads the clock, the network or the page.

// The page's own main script: a module script at the root, named main-<hash>.js.
export const MAIN_SCRIPT = /^\/assets\/main-[\w-]+\.js$/;

// One look's answer: still the same version; a new script seen once; a new version confirmed.
export type LookResult = 'same' | 'seen' | 'new';

const TIME_LIMIT_MS = 10_000;
const CONFIRM_GAP_MS = 60_000;
const JS_TYPE = /^(text|application)\/(x-)?(java|ecma)script\b/i;

const srcOf = (tag: string): string | null => {
  if (!/\btype\s*=\s*(?:"module"|'module'|module\b)/i.test(tag)) return null;
  const m = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
  const src = m === null ? null : (m[1] ?? m[2] ?? m[3] ?? null);
  return src !== null && MAIN_SCRIPT.test(src) ? src : null;
};

/** The path of the page's own main script in the loaded document, or null (dev server, tests: the feature is off). */
export function ownScript(doc: Document): string | null {
  for (const el of Array.from(doc.querySelectorAll('script[type="module"][src]'))) {
    const src = el.getAttribute('src');
    if (src !== null && MAIN_SCRIPT.test(src)) return src;
  }
  return null;
}

/** The same pattern read from the fetched index text; anything else gives null. */
export function scriptIn(html: string): string | null {
  for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = srcOf(m[0]);
    if (src !== null) return src;
  }
  return null;
}

export interface NewVersionDeps {
  doc: Document;
  fetchImpl: typeof fetch;
  now(): number;
  isVisible(): boolean;
  isOnline(): boolean;
}

export interface NewVersionWatch {
  /** One look at the site. Never throws: any error answers 'same', silently. */
  look(): Promise<LookResult>;
}

// One whole look within the ten seconds: the index, its body and the script's HEAD. A body that stalls is given up
// with the rest and the look answers 'same' silently, so a stalled look never holds a later one back.
const withinLimit = async <T>(work: (signal: AbortSignal) => Promise<T>, fallback: T): Promise<T> => {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      ctl.abort();
      resolve(fallback);
    }, TIME_LIMIT_MS);
  });
  try {
    return await Promise.race([work(ctl.signal), limit]);
  } catch {
    return fallback;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

export function createNewVersionWatch(deps: NewVersionDeps): NewVersionWatch {
  // The first sighting of a new name and when it was seen; the same name seen again a minute later is a new version.
  let pending: { script: string; at: number } | null = null;
  let found = false;
  const look = async (): Promise<LookResult> => {
    if (found) return 'new';
    if (!deps.isVisible() || !deps.isOnline()) return 'same';
    const own = ownScript(deps.doc);
    if (own === null) return 'same';
    return withinLimit<LookResult>(async (signal): Promise<LookResult> => {
      const index = await deps.fetchImpl('/', { cache: 'no-store', credentials: 'omit', signal });
      if (signal.aborted) return 'same';
      if (!index.ok) return 'same';
      if (!(index.headers.get('content-type') ?? '').toLowerCase().includes('text/html')) return 'same';
      const next = scriptIn(await index.text());
      if (signal.aborted) return 'same';
      if (next === null || next === own) {
        pending = null;
        return 'same';
      }
      const script = await deps.fetchImpl(next, { method: 'HEAD', cache: 'no-store', credentials: 'omit', signal });
      if (signal.aborted) return 'same';
      const type = (script.headers.get('content-type') ?? '').trim();
      if (!script.ok || !JS_TYPE.test(type)) return 'same';
      const at = deps.now();
      if (pending !== null && pending.script === next && at - pending.at >= CONFIRM_GAP_MS) {
        pending = null;
        found = true;
        return 'new';
      }
      if (pending === null || pending.script !== next) pending = { script: next, at };
      return 'seen';
    }, 'same');
  };
  return { look };
}
