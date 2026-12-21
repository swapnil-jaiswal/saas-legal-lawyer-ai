// E1: the admin page's PR 2a controls in a real browser: the shared-limit form (a change, the two range refusals, a
// 409 that shows the numbers read again, back to the default), "Pause all AI" with "Resume as before", the advocate
// note (120 characters), the alert banner at 50, 75, 90 and 100 percent, two screen sizes with the form open, and the
// keyboard path through the confirm. Only the outside world is faked: the admin's Google redirect and the relay's
// /v1/admin/* answers, with invented numbers and placeholder emails. The page, its layout, its controls and its words
// are the real ones.
//
// The admin page signs in with a Google ID token through the redirect flow: /v1/admin/nonce gives the nonce,
// sessionStorage keeps nonce and state, the browser leaves for accounts.google.com and returns to admin.html with
// #id_token=...&state=... . The fake Google here echoes the state the page itself sent, so the page's own state
// check runs for real.
import { expect, test, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const ADVOCATE = ['advocate', 'example.com'].join('@');
const NOW = Date.UTC(2026, 11, 19, 10, 15);
// The shape of an idempotency id the page mints for one change (crypto.randomUUID).
const UUID = /^[0-9a-f-]{36}$/;

type Service = 'drafting' | 'ik' | 'dictation';
type PauseFlags = Readonly<Record<Service, boolean>>;

/** The shared-limit facts the relay sends on each overview meter (packages/core/src/apiAdminLimits.ts). */
interface LimitInfo {
  default: number; stored: number | null; min: number; max: number
  ownerAmount: number | null; microUsdPerRupee: number | null; perAccount: number | null
}
interface Meter { used: number; ceiling: number; limit: LimitInfo }
interface Counts { used: number; limit: number; bonus: number }
interface FakeAdvocate {
  email: string; bound: boolean
  counts: { drafts: Counts; summaryReview: Counts; ikMicroUsd: Counts; dictationSeconds: Counts }
  refusedBy: Readonly<Record<Service, null>>
  note?: string
}

const DRAFTING_INFO: LimitInfo = {
  default: 20_000_000, stored: null, min: 3_000_000, max: 100_000_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: null,
};
const IK_INFO: LimitInfo = {
  default: 20_000_000, stored: null, min: 1_500_000, max: 80_000_000,
  ownerAmount: 5_000_000, microUsdPerRupee: 12_000, perAccount: 5_000_000,
};
const DICTATION_INFO: LimitInfo = {
  default: 12_000, stored: null, min: 300, max: 48_000,
  ownerAmount: null, microUsdPerRupee: null, perAccount: 1_800,
};

const ADVOCATE_ROW: FakeAdvocate = {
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

const audit = [
  { id: '2026-12:2', atMs: NOW, by: EMAIL, action: 'give-bonus', outcome: 'applied', email: ADVOCATE,
    service: null, kind: 'drafts', amount: 5, paused: null },
  { id: '2026-12:1', atMs: NOW - 3_600_000, by: EMAIL, action: 'pause', outcome: 'applied', email: null,
    service: 'ik', kind: null, amount: null, paused: true },
];
const auditPage = { rows: audit, next: null };
// The later reads (admin later items): invented counts, no user content.
const errorsPage = { days: [{ day: '2026-12-19', counts: { quota_exceeded: 2, not_allowed: 1 } }] };
const refusalsPage = (email: string) => ({ email, days: [], override: {}, base: { draftsPerMonth: 5 } });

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

const metersAtRest = (): Record<Service, Meter> => ({
  drafting: { used: 3_000_000, ceiling: 20_000_000, limit: { ...DRAFTING_INFO } },
  ik: { used: 1_500_000, ceiling: 20_000_000, limit: { ...IK_INFO } },
  dictation: { used: 300, ceiling: 12_000, limit: { ...DICTATION_INFO } },
});

interface FakeState {
  meters: Record<Service, Meter>;
  paused: PauseFlags;
  pausedAll: boolean;
  pausedBefore: PauseFlags | null;
  advocates: FakeAdvocate[];
}

interface FakeAnswer { status: number; body: unknown }

interface FakeOptions {
  /** Replaces the meter of a service (the default is metersAtRest: drafting $3 of $20, and so on). */
  meters?: Partial<Record<Service, Meter>>;
  /** Sets the overview's pauses (all false by default). */
  paused?: PauseFlags;
  /** Puts the one invented advocate in the overview's advocate list. */
  advocate?: boolean;
  /** Answers set-limit itself (and changes the fake state itself) instead of the default applied answer. */
  setLimit?: (body: Record<string, unknown>, state: FakeState) => FakeAnswer | undefined;
  /** Answers pause-all itself instead of the default applied answer. */
  pauseAll?: (body: Record<string, unknown>, state: FakeState) => FakeAnswer | undefined;
  /** Answers set-note itself instead of the default applied answer. */
  setNote?: (body: Record<string, unknown>, state: FakeState) => FakeAnswer | undefined;
}

interface Fake {
  state: FakeState;
  /** The JSON body of every POST the page sent to /v1/admin/<path>, in order. */
  callsOf(path: string): Array<Record<string, unknown>>;
  overviewCalls(): number;
}

/** Fakes the relay's admin answers and Google's redirect, then signs in. The fake's own state follows each applied
 *  change, so the next overview read (the page reads it again after every change) shows the new numbers. */
const openAdmin = async (page: Page, options: FakeOptions = {}): Promise<Fake> => {
  const state: FakeState = {
    meters: { ...metersAtRest(), ...options.meters },
    paused: options.paused ?? { drafting: false, ik: false, dictation: false },
    pausedAll: false,
    pausedBefore: null,
    advocates: options.advocate === true ? [{ ...ADVOCATE_ROW }] : [],
  };
  const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
  let overviewCalls = 0;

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
    const custom = path === 'set-limit' ? options.setLimit?.(body, state)
      : path === 'pause-all' ? options.pauseAll?.(body, state)
        : path === 'set-note' ? options.setNote?.(body, state)
          : undefined;
    if (custom !== undefined) return answer(custom.status, custom.body);

    if (path === 'nonce') return answer(200, { nonce: 'n-test-0001', expiresAtMs: Date.now() + 600_000 });
    if (path === 'overview') {
      overviewCalls += 1;
      return answer(200, {
        refreshedAtMs: NOW, meters: state.meters, paused: state.paused, pausedAll: state.pausedAll,
        audit, advocates: state.advocates,
      });
    }
    if (path === 'audit') return answer(200, auditPage);
    if (path === 'errors') return answer(200, errorsPage);
    if (path === 'refusals') return answer(200, refusalsPage(String(body['email'] ?? ADVOCATE)));
    if (path === 'sign-out') return answer(200, {});
    if (path === 'pause') return answer(200, { result: 'applied', before: false, after: true });
    if (path === 'set-limit') {
      // The applied answer the relay gives: the new ceiling rules and the next overview read carries it.
      const name = body['limit'] as Service;
      const requested = body['value'] as number | null;
      const meter = state.meters[name];
      const info = meter.limit;
      const before = { value: meter.ceiling, stored: info.stored !== null };
      const target = requested === null ? info.default : requested;
      info.stored = requested === null ? null : target;
      info.min = name === 'dictation' ? Math.max(1, meter.used) : meter.used;
      meter.ceiling = target;
      return answer(200, { result: 'applied', before, after: { value: target, stored: requested !== null } });
    }
    if (path === 'pause-all') {
      const want = body['paused'] === true;
      const before = state.paused;
      if (want) {
        state.pausedBefore = state.paused;
        state.paused = { drafting: true, ik: true, dictation: true };
        state.pausedAll = true;
      } else {
        state.paused = state.pausedBefore ?? state.paused;
        state.pausedBefore = null;
        state.pausedAll = false;
      }
      return answer(200, { result: 'applied', before, after: state.paused });
    }
    if (path === 'set-note') {
      const row = state.advocates.find((a) => a.email === String(body['email']));
      const text = String(body['text'] ?? '');
      const before = row?.note ?? '';
      if (row !== undefined) {
        if (text === '') delete row.note;
        else row.note = text;
      }
      return answer(200, { result: 'applied', before: { text: before }, after: { text } });
    }
    return answer(404, { error: { code: 'not_found', message: 'generic' } });
  });
  await page.route(/accounts\.google\.com\//, async (route: Route) => {
    const url = new URL(route.request().url());
    const st = url.searchParams.get('state') ?? '';
    const redirect = url.searchParams.get('redirect_uri') ?? '/admin.html';
    const target = new URL(redirect, 'http://127.0.0.1');
    target.hash = new URLSearchParams({ id_token: idToken(), state: st, token_type: 'Bearer',
      expires_in: '3600', scope: 'openid email' }).toString();
    return route.fulfill({ status: 302, headers: { Location: target.toString() } });
  });
  await page.goto('/admin.html');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
  await expect(page.locator('.admin-meter').first()).toBeVisible();
  return {
    state,
    callsOf: (path: string) => calls.filter((call) => call.path === path).map((call) => call.body),
    overviewCalls: () => overviewCalls,
  };
};

/** The screen rules this file asks of the page with a form open: nothing scrolls sideways, and every button is at
 *  least 44 px high and inside the viewport. Returns the failures, empty when clean. */
const screenProblems = (page: Page): Promise<string[]> => page.evaluate<string[]>(`(() => {
  const out = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    out.push('sideways scroll: ' + document.documentElement.scrollWidth + ' > ' + window.innerWidth);
  }
  for (const el of document.querySelectorAll('button, [role="button"]')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30);
    if (r.height < 44) {
      out.push('short button: "' + label + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    if (r.right > window.innerWidth + 1 || r.left < -1) out.push('button past the edge: "' + label + '"');
  }
  return out;
})()`);

/** Opens the Drafting "Change limit" form and returns the form and its field. */
const openDraftingForm = async (page: Page): Promise<{ form: ReturnType<Page['locator']>; input: ReturnType<Page['getByLabel']> }> => {
  await page.getByTestId('meter-drafting').getByRole('button', { name: 'Change limit' }).click();
  const form = page.locator('.lim-form');
  await expect(form.getByRole('heading', { name: 'Drafting limit for everyone together, per month' })).toBeVisible();
  return { form, input: page.getByLabel('New limit in dollars') };
};

test.describe('admin page: shared limits, pause all and the advocate note', () => {
  test('changes the Drafting limit: the request body holds the right values and the card shows the new limit', async ({ page }) => {
    const fake = await openAdmin(page);
    const { form, input } = await openDraftingForm(page);
    await expect(form).toContainText(
      'Now $20.00. Default: $20.00. Used so far: $3.00. Lowest allowed: $3.00. Highest allowed: $100.00.',
    );

    await input.fill('25');
    await form.locator('.lim-actions').getByRole('button', { name: 'Change limit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm Drafting limit' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Change the Drafting limit from $20.00 to $25.00?');
    await dialog.getByRole('button', { name: 'Change limit' }).click();

    await expect(page.getByText('Limit changed.')).toBeVisible();
    const bodies = fake.callsOf('set-limit');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({ limit: 'drafting', value: 25_000_000, idempotencyId: expect.stringMatching(UUID) });
    await expect(page.getByTestId('meter-drafting')).toContainText('$3.00 of $25.00 this month');
    await expect(page.getByTestId('meter-drafting')).toContainText('Set here on the admin page.');
  });

  test('an amount below the shown lowest or above the shown highest is refused in the form and sends nothing', async ({ page }) => {
    const fake = await openAdmin(page);
    const { form, input } = await openDraftingForm(page);
    const change = form.locator('.lim-actions').getByRole('button', { name: 'Change limit' });
    await expect(form).toContainText('Lowest allowed: $3.00. Highest allowed: $100.00.');

    await input.fill('2.99');
    await expect(form.getByRole('alert')).toContainText(
      'That is less than what is already used ($3.00). Choose at least that.',
    );
    await expect(change).toBeDisabled();
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await input.fill('100.01');
    await expect(form.getByRole('alert')).toContainText(
      'That is above the highest allowed ($100.00). The highest is a server setting.',
    );
    await expect(change).toBeDisabled();
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    expect(fake.callsOf('set-limit')).toHaveLength(0);
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('a 409 answer shows the new numbers', async ({ page }) => {
    const fake = await openAdmin(page, {
      setLimit: (_body, state) => {
        // The numbers have moved since the page was read: the 409 sends the page back to the overview.
        state.meters.drafting = { used: 30_004_000, ceiling: 40_000_000, limit: { ...DRAFTING_INFO, min: 30_004_000 } };
        return { status: 409, body: { error: { code: 'bonus_cap_reached', message: 'generic' } } };
      },
    });
    const { form, input } = await openDraftingForm(page);
    await input.fill('30');
    await form.locator('.lim-actions').getByRole('button', { name: 'Change limit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm Drafting limit' });
    await expect(dialog).toContainText('Change the Drafting limit from $20.00 to $30.00?');
    await dialog.getByRole('button', { name: 'Change limit' }).click();

    const bodies = fake.callsOf('set-limit');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({ limit: 'drafting', value: 30_000_000, idempotencyId: expect.stringMatching(UUID) });
    // The failure box names the newest used amount, read again from the relay, and the card shows the new meter.
    const failed = form.locator('div.lim-warn[role="alert"]');
    await expect(failed).toContainText('That is less than what is already used ($30.01). Choose at least that.');
    await expect(page.getByTestId('meter-drafting')).toContainText('$30.00 of $40.00 this month');
    await expect(form).toContainText('Now $40.00. Default: $20.00. Used so far: $30.00. Lowest allowed: $30.01.');
    // A definite refusal settles the id: the message stays and no Retry is offered.
    await expect(form.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  });

  test('goes back to the default', async ({ page }) => {
    const fake = await openAdmin(page, {
      meters: {
        drafting: { used: 3_000_000, ceiling: 25_000_000, limit: { ...DRAFTING_INFO, stored: 25_000_000 } },
      },
    });
    await expect(page.getByTestId('meter-drafting')).toContainText('$3.00 of $25.00 this month');
    const { form } = await openDraftingForm(page);
    await expect(form).toContainText('Now $25.00. Default: $20.00.');
    await expect(form).toContainText('Set here on the admin page.');
    const back = form.locator('.lim-actions').getByRole('button', { name: 'Back to the default' });
    await expect(back).toBeEnabled();
    await back.click();

    const dialog = page.getByRole('dialog', { name: 'Confirm Drafting limit' });
    await expect(dialog).toContainText('Set the Drafting limit back to the default, $20.00?');
    await dialog.getByRole('button', { name: 'Change limit' }).click();

    await expect(page.getByText('Limit changed.')).toBeVisible();
    const bodies = fake.callsOf('set-limit');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({ limit: 'drafting', value: null, idempotencyId: expect.stringMatching(UUID) });
    await expect(page.getByTestId('meter-drafting')).toContainText('$3.00 of $20.00 this month');
    await expect(page.getByTestId('meter-drafting')).toContainText('This is the default.');
  });

  test('Pause all AI asks first, Cancel sends nothing, Yes sends one request, then Resume as before appears and works', async ({ page }) => {
    const fake = await openAdmin(page);
    await expect(page.getByRole('button', { name: 'Resume as before' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Pause all AI' }).click();
    const pauseDialog = page.getByRole('dialog', { name: 'Confirm pause all' });
    await expect(pauseDialog).toContainText('Pause drafting, Indian Kanoon and dictation for everyone now?');
    await pauseDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(fake.callsOf('pause-all')).toHaveLength(0);
    expect(fake.state.paused).toEqual({ drafting: false, ik: false, dictation: false });

    await page.getByRole('button', { name: 'Pause all AI' }).click();
    await page.getByRole('dialog', { name: 'Confirm pause all' }).getByRole('button', { name: 'Yes, pause all AI' }).click();
    await expect(page.getByRole('button', { name: 'Resume as before' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume drafting' })).toBeVisible();
    let bodies = fake.callsOf('pause-all');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({ paused: true, idempotencyId: expect.stringMatching(UUID) });

    await page.getByRole('button', { name: 'Resume as before' }).click();
    const resumeDialog = page.getByRole('dialog', { name: 'Confirm resume' });
    await expect(resumeDialog).toContainText('Put the three switches back as they were before the pause?');
    await resumeDialog.getByRole('button', { name: 'Yes, resume as before' }).click();
    await expect(page.getByRole('button', { name: 'Pause all AI' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume as before' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pause drafting' })).toBeVisible();
    bodies = fake.callsOf('pause-all');
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual({ paused: false, idempotencyId: expect.stringMatching(UUID) });
    expect(bodies[1]?.['idempotencyId']).not.toBe(bodies[0]?.['idempotencyId']);
  });

  test('saves and removes the advocate note, and 121 characters are refused with no request', async ({ page }) => {
    const fake = await openAdmin(page, { advocate: true });
    await page.getByRole('button', { name: ADVOCATE }).click();
    const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
    await expect(drawer).toBeVisible();
    const note = drawer.locator('.admin-note');
    await expect(note.getByText('0 of 120')).toBeVisible();
    const input = note.getByLabel('Note');

    await input.fill('a'.repeat(121));
    await expect(note.getByText('121 of 120')).toBeVisible();
    await note.getByRole('button', { name: 'Save note' }).click();
    await expect(note.getByRole('alert')).toContainText('Plain text on one line, no links, at most 120 characters.');
    expect(fake.callsOf('set-note')).toHaveLength(0);

    const text = 'a'.repeat(120);
    await input.fill(text);
    await expect(note.getByText('120 of 120')).toBeVisible();
    await note.getByRole('button', { name: 'Save note' }).click();
    await expect(note.getByRole('status')).toHaveText('Note saved.');
    let bodies = fake.callsOf('set-note');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({ email: ADVOCATE, text, idempotencyId: expect.stringMatching(UUID) });
    expect(fake.state.advocates[0]?.note).toBe(text);

    await note.getByRole('button', { name: 'Remove note' }).click();
    await expect(note.getByRole('status')).toHaveText('Note removed.');
    bodies = fake.callsOf('set-note');
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual({ email: ADVOCATE, text: '', idempotencyId: expect.stringMatching(UUID) });
    expect(fake.state.advocates[0]?.note).toBeUndefined();
  });

  test('the alert banner at 50, 75, 90 and 100 percent', async ({ page }) => {
    const fake = await openAdmin(page, {
      meters: {
        drafting: { used: 10_000_000, ceiling: 20_000_000, limit: { ...DRAFTING_INFO, min: 10_000_000 } },
        ik: { used: 15_000_000, ceiling: 20_000_000, limit: { ...IK_INFO, min: 15_000_000 } },
        dictation: { used: 10_800, ceiling: 12_000, limit: { ...DICTATION_INFO, min: 10_800 } },
      },
    });
    const banner = page.locator('.admin-alert');
    await expect(banner).toHaveAttribute('data-level', '90');
    await expect(banner).toContainText('Drafting has used 50% of this month\'s limit: $10.00 of $20.00.');
    await expect(banner).toContainText('Indian Kanoon has used 75% of this month\'s limit: $15.00 of $20.00.');
    await expect(banner).toContainText('Dictation has used 90% of today\'s limit: 180 of 200 minutes.');

    fake.state.meters.drafting = { used: 20_000_000, ceiling: 20_000_000, limit: { ...DRAFTING_INFO, min: 20_000_000 } };
    await page.getByRole('button', { name: /^refresh$/i }).click();
    await expect(banner).toHaveAttribute('data-level', '100');
    await expect(banner).toContainText('Drafting has reached this month\'s limit: $20.00 of $20.00.');
  });
});

for (const size of [{ width: 360, height: 740 }, { width: 1280, height: 800 }]) {
  test.describe(`admin page with the limit form open at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('nothing scrolls sideways and every button is at least 44 px high', async ({ page }) => {
      await openAdmin(page);
      await openDraftingForm(page);
      expect(await screenProblems(page)).toEqual([]);
    });
  });
}

test('keyboard only: the focus goes to the confirm button and back', async ({ page }) => {
  await openAdmin(page);
  const { form, input } = await openDraftingForm(page);
  await expect(input).toBeFocused();

  await page.keyboard.type('25');
  await page.keyboard.press('Tab');
  const change = form.locator('.lim-actions').getByRole('button', { name: 'Change limit' });
  await expect(change).toBeFocused();
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Confirm Drafting limit' });
  await expect(dialog).toBeVisible();
  const confirm = dialog.getByRole('button', { name: 'Change limit' });
  await expect(confirm).toBeFocused();

  // Shift+Tab to Cancel, Enter closes the confirm, and the focus comes back to the form's own Change limit button.
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(change).toBeFocused();

  // Enter on the form's button asks again; Enter on the focused confirm makes the change, and the focus comes back
  // to the form's button once the answer is in.
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Limit changed.')).toBeVisible();
  await expect(change).toBeFocused();
});
