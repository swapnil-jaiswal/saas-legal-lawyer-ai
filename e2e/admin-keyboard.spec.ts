// The admin page with the keyboard alone (Tab, Shift+Tab, Enter, Space, Escape), never a click: open an advocate,
// renew, renew with changes, edit a safety limit, reset a counter, answer a request for more, and close the drawer.
// After every press the focus is read: it is never the page body, the element is drawn inside the viewport and it
// shows a focus ring. Escape in a confirm question closes that question first and keeps the drawer; Escape in the
// drawer closes the drawer and returns the focus to the row. Only the relay and Google's redirect are faked, as in
// admin-allowance.spec.ts; the page, its controls and its words are the real ones. All names and numbers are invented.
//
// The tests marked `test.fail` below record real faults in the page's focus handling; each carries its source line.
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const ADVOCATE = ['advocate', 'example.com'].join('@');
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const NOW = Date.UTC(2030, 0, 15, 10, 15);
const UUID = /^[0-9a-f-]{36}$/;

interface PeriodPlan {
  microUsd: number; drafts: number; days: number;
  perDocumentMicroUsd: number; perHourMicroUsd: number; perDayMicroUsd: number; draftsPerDay: number;
  autoRenew: boolean;
}
interface PeriodView {
  n: number; startMs: number; endsMs: number; enforced: boolean; plan: PeriodPlan;
  spentMicroUsd: number; settledMicroUsd: number; calls: number; drafts: number; usedDays: number;
  endedMs: number | null; endedBy: string | null;
}

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 9_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 1, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
};

const PAST: PeriodView = {
  ...PERIOD, n: 1, endedMs: Date.UTC(2029, 11, 31), endedBy: 'renewed',
};

const LIMIT_INFO = {
  default: 20_000_000, stored: null, min: 3_000_000, max: 100_000_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: null,
};
const DICTATION_INFO = {
  default: 12_000, stored: null, min: 300, max: 48_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: 1800,
};
const IK_INFO = {
  default: 20_000_000, stored: null, min: 1_500_000, max: 80_000_000,
  ownerAmount: 5_000_000, microUsdPerRupee: 12_000, perAccount: 5_000_000,
};

const ADVOCATE_ROW = {
  email: ADVOCATE,
  bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

const b64url = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url');

const idToken = (): string => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return [
    b64url({ alg: 'RS256', typ: 'JWT' }),
    b64url({ email: EMAIL, email_verified: true, sub: ['sub', 'admin', '0001'].join('-'), exp }),
    'sig',
  ].join('.');
};

interface FakeState {
  plan: PeriodPlan;
  period: PeriodView;
  ownPlan: Partial<PeriodPlan>;
  requests: Array<{ email: string; askedMs: number; limit: null; note: string }>;
}

interface Fake {
  state: FakeState;
  callsOf(path: string): Array<Record<string, unknown>>;
}

/** One stop of the keyboard: what has the focus, and whether it is seen, in the viewport, and shows the focus. */
interface FocusNow {
  tag: string;
  name: string;
  ring: boolean;
  visible: boolean;
  onScreen: boolean;
  body: boolean;
  box: string;
}

/** Reads document.activeElement in the browser. Browser code is a string: the e2e tsconfig has no DOM types. */
const readFocus = (page: Page): Promise<FocusNow> => page.evaluate<FocusNow>(`(() => {
  const el = document.activeElement;
  if (el === null) {
    return { tag: '(nothing)', name: '', ring: false, visible: false, onScreen: false, body: true, box: '' };
  }
  const css = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const labelIds = (el.getAttribute('aria-labelledby') || '').trim();
  const labelledBy = labelIds === '' ? '' : labelIds.split(' ').filter((id) => id !== '').map((id) => {
    const node = document.getElementById(id);
    return node === null ? '' : (node.textContent || '');
  }).join(' ');
  const labelFor = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
  const wrapLabel = el.closest('label');
  const name = (el.getAttribute('aria-label') || labelledBy
    || (labelFor === null ? '' : (labelFor.textContent || ''))
    || (wrapLabel === null ? '' : (wrapLabel.textContent || '')) || el.textContent || '').trim();
  const outline = css.outlineStyle !== 'none' && css.outlineWidth !== '0px' && css.outlineWidth !== '';
  const ring = outline || (css.boxShadow !== '' && css.boxShadow !== 'none');
  const visible = r.width > 0 && r.height > 0 && css.visibility !== 'hidden' && css.display !== 'none';
  const onScreen = r.top >= -1 && r.left >= -1 && r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1;
  const body = el === document.body || el === document.documentElement;
  return {
    tag: el.tagName.toLowerCase(), name: name.slice(0, 60), ring: ring, visible: visible, onScreen: onScreen,
    body: body, box: Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.right) + ',' + Math.round(r.bottom),
  };
})()`);

/** True when the focused element sits inside the element matching `selector`. */
const focusInside = (page: Page, selector: string): Promise<boolean> => page.evaluate<boolean>(
  `(() => {
    const root = document.querySelector(${JSON.stringify(selector)});
    return root !== null && root.contains(document.activeElement);
  })()`,
);

/** Fails with the focused element in the message: it is not the body, it is drawn on screen and shows a ring. */
const expectFocusOk = async (page: Page, view: string, within?: string): Promise<FocusNow> => {
  const f = await readFocus(page);
  const what = `${f.tag} "${f.name}" at ${f.box}`;
  expect(f.body, `${view}: focus is on the page body, not a control`).toBe(false);
  expect(f.visible, `${view}: focus is on a drawn control (${what})`).toBe(true);
  expect(f.onScreen, `${view}: focus is inside the viewport (${what})`).toBe(true);
  expect(f.ring, `${view}: focus shows a visible ring (${what})`).toBe(true);
  if (within !== undefined) {
    expect(await focusInside(page, within), `${view}: focus stays inside ${within} (${what})`).toBe(true);
  }
  return f;
};

/** True when `target` is the element that has the focus now. */
const isFocused = async (target: Locator): Promise<boolean> => {
  if ((await target.count()) === 0) return false;
  return target.evaluate((el) => el === el.ownerDocument.activeElement);
};

/** Presses Tab (or Shift+Tab) until `target` has the focus, checking the focus after every single press. */
const tabUntil = async (
  page: Page, target: Locator, view: string,
  opts: { key?: 'Tab' | 'Shift+Tab'; within?: string; max?: number } = {},
): Promise<void> => {
  const key = opts.key ?? 'Tab';
  const max = opts.max ?? 200;
  const trail: string[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press(key);
    const f = await expectFocusOk(page, `${view} (${key} stop ${i + 1})`, opts.within);
    trail.push(`${f.tag} "${f.name}"`);
    if (await isFocused(target)) return;
  }
  throw new Error(`${key} never reached ${view} in ${max} stops; last stops: ${trail.slice(-12).join(' -> ')}`);
};

/** Presses a key that makes the focus move on its own, waits for the named control and checks the focus. */
const pressToFocus = async (
  page: Page, key: string, target: Locator, view: string, within?: string,
): Promise<void> => {
  await page.keyboard.press(key);
  await expect(target, `${view}: focus lands on the named control`).toBeFocused();
  await expectFocusOk(page, view, within);
};

/** Fakes the relay's admin answers and Google's redirect, then signs in with the keyboard alone. */
const openAdmin = async (page: Page): Promise<Fake> => {
  const state: FakeState = {
    plan: { ...PLAN },
    period: { ...PERIOD },
    ownPlan: {},
    requests: [{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts this month' }],
  };
  const calls: Array<{ path: string; body: Record<string, unknown> }> = [];

  await page.route(/\/v1\/admin\//, async (route: Route) => {
    const req = route.request();
    const headers = cors(new URL(page.url()).origin);
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname.replace('/v1/admin/', '');
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ path, body });
    const answer = (status: number, value: unknown): Promise<void> => route.fulfill({
      status, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
    });

    if (path === 'nonce') return answer(200, { nonce: 'n-test-0001', expiresAtMs: Date.now() + 600_000 });
    if (path === 'overview') {
      return answer(200, {
        refreshedAtMs: NOW,
        meters: {
          drafting: { used: 3_000_000, ceiling: 20_000_000, limit: { ...LIMIT_INFO } },
          ik: { used: 1_500_000, ceiling: 20_000_000, limit: { ...IK_INFO } },
          dictation: { used: 300, ceiling: 12_000, limit: { ...DICTATION_INFO } },
        },
        paused: { drafting: false, ik: false, dictation: false },
        pausedAll: false,
        audit: [],
        advocates: [{ ...ADVOCATE_ROW }],
      });
    }
    if (path === 'audit') return answer(200, { rows: [], next: null });
    if (path === 'errors') return answer(200, { days: [], announcement: null });
    if (path === 'refusals') {
      return answer(200, {
        email: String(body['email'] ?? ADVOCATE), days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25,
      });
    }
    if (path === 'spend') {
      return answer(200, {
        month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [],
        unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], defaults: PLAN,
        periods: [{
          email: ADVOCATE, period: state.period, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
          draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [], ownPlan: { ...state.ownPlan },
        }],
      });
    }
    if (path === 'period-history') {
      return answer(200, { email: String(body['email'] ?? ADVOCATE), periods: [PAST] });
    }
    if (path === 'more-requests') return answer(200, { rows: state.requests.map((row) => ({ ...row })) });
    if (path === 'renew-period') {
      const email = String(body['email'] ?? '');
      const before = state.period;
      state.period = { ...state.period, n: state.period.n + 1, startMs: Date.UTC(2030, 1, 1), spentMicroUsd: 0, drafts: 0 };
      state.requests = state.requests.filter((row) => row.email !== email);
      return answer(200, { result: 'applied', before, after: state.period });
    }
    if (path === 'set-advocate-plan') {
      const change = (body['change'] ?? {}) as Record<string, unknown>;
      const before = { ...state.plan };
      for (const [key, value] of Object.entries(change)) {
        if (!(key in state.plan)) continue;
        if (value === null) delete (state.ownPlan as Record<string, unknown>)[key];
        else (state.ownPlan as Record<string, unknown>)[key] = value;
        (state.plan as unknown as Record<string, unknown>)[key] = value;
      }
      state.period = { ...state.period, plan: { ...state.plan } };
      return answer(200, { result: 'applied', before, after: { ...state.ownPlan } });
    }
    if (path === 'reset-counter') {
      return answer(200, { result: 'applied', before: 3, after: 0 });
    }
    if (path === 'close-request') {
      const email = String(body['email'] ?? '');
      state.requests = state.requests.filter((row) => row.email !== email);
      return answer(200, { result: 'applied', before: 'open', after: 'done' });
    }
    if (path === 'sign-out') return answer(200, {});
    return answer(404, { error: { code: 'not_found', message: 'generic' } });
  });

  await page.route(/accounts\.google\.com\//, async (route: Route) => {
    const url = new URL(route.request().url());
    const st = url.searchParams.get('state') ?? '';
    const redirect = url.searchParams.get('redirect_uri') ?? '/admin.html';
    const target = new URL(redirect, 'http://127.0.0.1');
    target.hash = new URLSearchParams({
      id_token: idToken(), state: st, token_type: 'Bearer', expires_in: '3600', scope: 'openid email',
    }).toString();
    return route.fulfill({ status: 302, headers: { Location: target.toString() } });
  });

  await page.goto('/admin.html');
  const signIn = page.getByRole('button', { name: /sign in/i });
  await expect(signIn).toBeVisible();
  await tabUntil(page, signIn, 'Sign in button');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
  await expect(page.locator('.admin-meter').first()).toBeVisible();
  return {
    state,
    callsOf: (path: string) => calls.filter((call) => call.path === path).map((call) => call.body),
  };
};

/** Opens the one invented advocate's drawer with the keyboard: Tab to the row, Enter, Tab into the drawer. */
const openDrawerByKeyboard = async (page: Page): Promise<{ drawer: Locator; row: Locator }> => {
  const row = page.getByRole('button', { name: ADVOCATE, exact: true });
  await tabUntil(page, row, 'Advocate row button');
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
  await expect(drawer).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Drafting allowance' })).toBeVisible();
  // The first Tab after the drawer opens is inside the drawer and stays there.
  await tabUntil(page, drawer.getByRole('button', { name: 'Close' }), 'Drawer close button', { within: '.admin-drawer' });
  return { drawer, row };
};

/** Replaces what a text field holds with `text`, using only keys, checking the focus after each one. */
const retype = async (page: Page, clear: number, text: string, view: string, within: string): Promise<void> => {
  await page.keyboard.press('End');
  await expectFocusOk(page, `${view}: after End`, within);
  for (let i = 0; i < clear; i += 1) {
    await page.keyboard.press('Backspace');
    await expectFocusOk(page, `${view}: after Backspace ${i + 1}`, within);
  }
  await page.keyboard.type(text);
  await expectFocusOk(page, `${view}: after typing ${text}`, within);
};

test.describe('admin page with the keyboard alone', () => {
  test('opens an advocate and renews; Escape closes the renewal question first', async ({ page }) => {
    test.fail(true, 'Fault: a plain renewal leaves the focus on the page body (PeriodCard.tsx:153 focuses Renew while sending is still true, so both buttons are disabled)');
    const fake = await openAdmin(page);
    const { drawer } = await openDrawerByKeyboard(page);
    const card = drawer.locator('.period-card');

    const renew = card.getByRole('button', { name: 'Renew', exact: true });
    await tabUntil(page, renew, 'Renew on the period card', { within: '.admin-drawer' });
    await page.keyboard.press('Enter');
    const question = page.getByRole('dialog', { name: 'Confirm renewal' });
    await expect(question).toBeVisible();
    await expect(question).toContainText(`Start a new allowance for ${ADVOCATE} with their saved limits?`);
    const confirmRenew = question.getByRole('button', { name: 'Renew', exact: true });
    await expect(confirmRenew).toBeFocused();
    await expectFocusOk(page, 'Confirm renewal: the focused Renew button', '.admin-drawer');

    // Escape takes the question only: the drawer stays open and the focus goes back to Renew.
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await expect(renew).toBeFocused();
    await expectFocusOk(page, 'After Escape in Confirm renewal: back on Renew', '.admin-drawer');

    // Ask again and say yes with Enter; the request goes once with the number the page showed.
    await pressToFocus(page, 'Enter', confirmRenew, 'Confirm renewal asked again', '.admin-drawer');
    await page.keyboard.press('Enter');
    await expect.poll(() => fake.callsOf('renew-period').length).toBe(1);
    expect(fake.callsOf('renew-period')[0]).toEqual({
      email: ADVOCATE, idempotencyId: expect.stringMatching(UUID), seenN: 1,
    });
    await expect(card).toContainText('Began 1 Feb 2030');
    await expectFocusOk(page, 'After a plain renewal', '.admin-drawer');
  });

  test('renews with changes and sends the new plan', async ({ page }) => {
    test.fail(true, 'Fault: a renewal with changes leaves the focus on the page body (PeriodCard.tsx:153 focuses Renew while sending is still true, so both buttons are disabled)');
    const fake = await openAdmin(page);
    const { drawer } = await openDrawerByKeyboard(page);
    const card = drawer.locator('.period-card');

    const withChanges = card.getByRole('button', { name: 'Renew with changes' });
    await tabUntil(page, withChanges, 'Renew with changes', { within: '.admin-drawer' });
    await page.keyboard.press('Enter');
    const fields = card.getByRole('group', { name: 'Renew with changes' });
    await expect(fields).toBeVisible();
    const dollars = fields.getByLabel('Dollars');
    await expect(dollars).toBeFocused();
    await expectFocusOk(page, 'Renew with changes: the Dollars field', '.admin-drawer');

    // Tab to Drafts, type 60 in place of 100, Tab to the end of the form, Enter sends the renewal with a plan.
    const drafts = fields.getByLabel('Drafts');
    await tabUntil(page, drafts, 'Renew with changes: the Drafts field', { within: '.admin-drawer' });
    await retype(page, 3, '60', 'Renew with changes: Drafts', '.admin-drawer');
    const submit = fields.getByRole('button', { name: 'Renew with these values' });
    await tabUntil(page, submit, 'Renew with these values (through Days and the tick box)', { within: '.admin-drawer' });
    await page.keyboard.press('Enter');

    await expect.poll(() => fake.callsOf('renew-period').length).toBe(1);
    expect(fake.callsOf('renew-period')[0]).toEqual({
      email: ADVOCATE,
      idempotencyId: expect.stringMatching(UUID),
      seenN: 1,
      plan: { microUsd: 25_000_000, drafts: 60, days: 30 },
    });
    await expect(fields).toHaveCount(0);
    await expectFocusOk(page, 'After a renewal with changes', '.admin-drawer');
  });

  test('edits a safety limit: Escape closes Confirm safety limits first and keeps the drawer', async ({ page }) => {
    const fake = await openAdmin(page);
    const { drawer } = await openDrawerByKeyboard(page);
    const caps = drawer.locator('.caps-form');
    const drafts = caps.getByLabel('Drafts in one day (India time)');
    await tabUntil(page, drafts, 'Safety limits: Drafts in one day', { within: '.admin-drawer' });
    await retype(page, 2, '7', 'Safety limits: Drafts in one day', '.admin-drawer');

    const save = caps.getByRole('button', { name: 'Save' });
    await tabUntil(page, save, 'Safety limits: Save (through the tick box)', { within: '.admin-drawer' });
    await page.keyboard.press('Enter');
    const question = page.getByRole('dialog', { name: 'Confirm safety limits' });
    await expect(question).toBeVisible();
    await expect(question).toContainText(`Save these changes for ${ADVOCATE}?`);
    await expect(question).toContainText('Drafts in one day (India time): from 10 to 7');
    const yes = question.getByRole('button', { name: 'Yes, save these changes' });
    await expect(yes).toBeFocused();
    await expectFocusOk(page, 'Confirm safety limits: the focused Yes button', '.admin-drawer');
    await expect(page.getByRole('button', { name: 'Back to the default' })).toHaveCount(0);

    // Escape takes the question only: the drawer stays open with the typed 7 still in the field.
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await expect(save).toBeFocused();
    await expectFocusOk(page, 'After Escape in Confirm safety limits: back on Save', '.admin-drawer');
    await expect(drafts).toHaveValue('7');
    expect(fake.callsOf('set-advocate-plan')).toHaveLength(0);
  });

  test('saves a safety limit with the keyboard', async ({ page }) => {
    test.fail(true, 'Fault: saving a safety limit leaves the focus on the page body (CapsForm.tsx:176 focuses Save only while it is enabled, and after a save it is disabled)');
    const fake = await openAdmin(page);
    const { drawer } = await openDrawerByKeyboard(page);
    const caps = drawer.locator('.caps-form');
    const drafts = caps.getByLabel('Drafts in one day (India time)');
    await tabUntil(page, drafts, 'Safety limits: Drafts in one day', { within: '.admin-drawer' });
    await retype(page, 2, '7', 'Safety limits: Drafts in one day', '.admin-drawer');

    const save = caps.getByRole('button', { name: 'Save' });
    await tabUntil(page, save, 'Safety limits: Save (through the tick box)', { within: '.admin-drawer' });
    await page.keyboard.press('Enter');
    const question = page.getByRole('dialog', { name: 'Confirm safety limits' });
    await expect(question).toBeVisible();
    const yes = question.getByRole('button', { name: 'Yes, save these changes' });
    await expect(yes).toBeFocused();
    await expectFocusOk(page, 'Confirm safety limits: the focused Yes button', '.admin-drawer');
    await page.keyboard.press('Enter');

    await expect.poll(() => fake.callsOf('set-advocate-plan').length).toBe(1);
    expect(fake.callsOf('set-advocate-plan')[0]).toEqual({
      email: ADVOCATE, change: { draftsPerDay: 7 }, idempotencyId: expect.stringMatching(UUID),
    });
    await expect(question).toHaveCount(0);
    const draftsField = caps.locator('.caps-field').filter({ hasText: 'Drafts in one day (India time)' });
    await expect(draftsField.getByRole('button', { name: 'Back to the default' })).toBeVisible();
    await expectFocusOk(page, 'After saving the safety limit', '.admin-drawer');
  });

  test('resets a counter with the arrow keys and confirms with Enter', async ({ page }) => {
    const fake = await openAdmin(page);
    const { drawer } = await openDrawerByKeyboard(page);
    const reset = drawer.locator('.reset-counter');

    // A radio group is one Tab stop: Tab lands on its first radio, the arrow keys choose Drafts in one day.
    const first = reset.getByRole('radio').first();
    await tabUntil(page, first, 'Reset a counter: the first radio', { within: '.admin-drawer' });
    for (let i = 1; i <= 2; i += 1) {
      await page.keyboard.press('ArrowDown');
      await expectFocusOk(page, `Reset a counter: ArrowDown ${i}`, '.admin-drawer');
    }
    const dayDrafts = reset.getByRole('radio', { name: /^Drafts in one day/ });
    await expect(dayDrafts).toBeChecked();
    await expect(dayDrafts).toBeFocused();

    const ask = reset.getByRole('button', { name: 'Reset counter' });
    await tabUntil(page, ask, 'Reset a counter: Reset counter', { within: '.admin-drawer' });
    await page.keyboard.press('Enter');
    const question = page.getByRole('dialog', { name: 'Confirm reset counter' });
    await expect(question).toBeVisible();
    await expect(question).toContainText(`Set Drafts in one day of ${ADVOCATE} back to zero?`);
    const yes = question.getByRole('button', { name: 'Yes, reset' });
    await expect(yes).toBeFocused();
    await expectFocusOk(page, 'Confirm reset counter: the focused Yes button', '.admin-drawer');

    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await expect(ask).toBeFocused();
    await expectFocusOk(page, 'After Escape in Confirm reset counter: back on Reset counter', '.admin-drawer');

    await pressToFocus(page, 'Enter', yes, 'Confirm reset counter asked again', '.admin-drawer');
    await page.keyboard.press('Enter');
    await expect.poll(() => fake.callsOf('reset-counter').length).toBe(1);
    expect(fake.callsOf('reset-counter')[0]).toEqual({
      email: ADVOCATE, counter: 'day_drafts', idempotencyId: expect.stringMatching(UUID),
    });
    await expect(reset.getByText('Drafts in one day is back to zero.')).toBeVisible();
    await expect(first).toBeFocused();
    await expectFocusOk(page, 'After the reset: back on the first counter', '.admin-drawer');
  });

  test('answers a request for more; Escape closes the question first', async ({ page }) => {
    test.fail(true, 'Fault: answering a request for more leaves the focus on the page body (MoreRequests.tsx:81 returns focus only to a row that is still connected, and the answered row is gone)');
    const fake = await openAdmin(page);
    await expect(page.getByRole('heading', { name: 'Requests for more (1)' })).toBeVisible();
    const renewFor = page.getByRole('button', { name: `Renew for ${ASKER}` });
    await tabUntil(page, renewFor, `Renew for ${ASKER}`);
    await page.keyboard.press('Enter');
    const question = page.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await expect(question).toBeVisible();
    await expect(question).toContainText(`Start a new allowance for ${ASKER} with their saved limits?`);
    const yes = question.getByRole('button', { name: 'Yes, renew' });
    await expect(yes).toBeFocused();
    await expectFocusOk(page, 'Confirm renew for the asker: the focused Yes button');

    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(renewFor).toBeFocused();
    await expectFocusOk(page, 'After Escape in Confirm renew: back on Renew for the asker');

    await pressToFocus(page, 'Enter', yes, 'Confirm renew for the asker asked again');
    await page.keyboard.press('Enter');
    await expect.poll(() => fake.callsOf('renew-period').length).toBe(1);
    expect(fake.callsOf('renew-period')[0]).toEqual({
      email: ASKER, idempotencyId: expect.stringMatching(UUID), seenN: 0,
    });
    await expect(page.getByRole('heading', { name: /Requests for more/ })).toHaveCount(0);
    await expectFocusOk(page, 'After the request is answered');
  });

  test('Escape closes the drawer and returns the focus to the row', async ({ page }) => {
    test.fail(true, 'Fault: Escape closing the drawer leaves the focus on the page body instead of the advocate row (main.tsx:257 closes by clearing the selection with no focus return)');
    await openAdmin(page);
    const { drawer, row } = await openDrawerByKeyboard(page);
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(row).toBeFocused();
    await expectFocusOk(page, 'After Escape closed the drawer: back on the advocate row');
  });
});
