// Signs a browser in as one of the bench's made-up people, the way e2e/ does it: the page loads the app, the
// Google Identity Services script is answered from this file instead of the internet, and its button hands the app
// a token for the chosen person. The app's own sign-in path does the rest.
//
// Also here: a screenshot into a folder, and a saved draft read back out of the browser's own store.
//
// Usage from another script (see smoke.mjs):
//   import { openApp, signIn, signInExpectingRefusal, screenshot, saveDraft } from './signin.mjs'
//   const { page } = await openApp(browser, 'http://127.0.0.1:5202')
//   await screenshot(page, '/tmp/shot', 'entry')
//   await saveDraft(page, '/tmp/shot', 'Invented draft')
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The three people, by the token the bench's relay accepts or refuses. */
export const PEOPLE = Object.freeze({
  a: 'testbench-a',
  b: 'testbench-b',
  stranger: 'testbench-stranger',
})

/** The only address the bench uses; the token's payload names it because the app reads the email from there. */
const EMAIL = ['advocate', 'example.com'].join('@')

/** The meter line every screen shows once the relay has answered /v1/me. */
export const METER = /of 10 drafts/

/** The script Google's own address answers with: one button, one token for the chosen person. */
const googleScript = (sub) => `(() => {
  const enc = (o) => btoa(JSON.stringify(o)).split('+').join('-').split('/').join('_').replace(/=+$/, '');
  let cb = null;
  window.google = { accounts: { id: {
    initialize: (cfg) => { cb = cfg.callback; },
    renderButton: (el) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Sign in with Google (test)';
      b.onclick = () => {
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const jwt = [enc({ alg: 'RS256', typ: 'JWT' }),
          enc({ email: ${JSON.stringify(EMAIL)}, email_verified: true, sub: ${JSON.stringify(sub)}, exp }), 'sig'].join('.');
        if (cb) cb({ credential: jwt });
      };
      el.appendChild(b);
    },
    prompt: () => {},
    disableAutoSelect: () => {},
  } } };
})();
`

/** Every request that leaves the page's own origin, refused and recorded, so a caller can prove none happened. */
const refuseTheWorld = async (page) => {
  const escaped = []
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.fallback()
    escaped.push(`${url.origin}${url.pathname}`)
    return route.abort('blockedbyclient')
  })
  return escaped
}

/**
 * Opens the site at `siteUrl`, answers Google's script for the chosen person and stops there. Returns the page and
 * the list of requests that tried to leave this machine (which stays empty).
 */
export const prepare = async (browser, siteUrl, who = 'a', { viewport = { width: 1280, height: 900 } } = {}) => {
  const sub = PEOPLE[who]
  if (sub === undefined) throw new Error(`signin: unknown person "${who}"`)
  const page = await browser.newPage({ viewport })
  const escaped = await refuseTheWorld(page)
  await page.route('https://accounts.google.com/gsi/client**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: googleScript(sub) }),
  )
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => undefined))
  await page.goto(siteUrl, { waitUntil: 'domcontentloaded' })
  return { page, escaped }
}

/** Prepares the page, signs in, and gives the page back. */
export const openApp = async (browser, siteUrl, who = 'a', options = {}) => {
  const opened = await prepare(browser, siteUrl, who, options)
  await signIn(opened.page)
  return opened
}

/** Clicks the bench's Google button and waits for the workspace to open with its meter. */
export const signIn = async (page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: 30_000 })
  await page.getByText(METER).first().waitFor({ timeout: 30_000 })
}

/** Clicks the button for a person the relay refuses, and waits for the screen that says so. */
export const signInExpectingRefusal = async (page) => {
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click({ timeout: 30_000 })
  await page.getByText(/not on the approved list/).first().waitFor({ timeout: 30_000 })
}

/** A full-page screenshot at `folder/<name>.png`; returns its path. */
export const screenshot = async (page, folder, name) => {
  mkdirSync(folder, { recursive: true })
  const path = join(folder, `${name}.png`)
  await page.screenshot({ path, fullPage: true })
  return path
}

/** Reads one stored draft out of the browser's own IndexedDB and writes it to `folder/<name>.json`. */
export const saveDraft = async (page, folder, title, { who = 'a', name = 'draft' } = {}) => {
  const account = PEOPLE[who]
  const found = await page.evaluate(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    if (!db.objectStoreNames.contains('drafts')) { db.close(); return null; }
    const store = db.transaction('drafts', 'readonly').objectStore('drafts');
    const all = await new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return all.find((record) => record?.meta?.title === title) ?? null;
  })(${JSON.stringify({ dbName: `arzi-${account}`, title })})`)
  mkdirSync(folder, { recursive: true })
  const path = join(folder, `${name}.json`)
  writeFileSync(path, JSON.stringify(found, null, 2))
  return path
}
