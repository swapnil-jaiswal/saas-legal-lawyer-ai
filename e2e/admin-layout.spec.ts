// T-ADMIN: the admin page's layout faults, measured in a real browser at 1440 px and 360 px. Only the relay's
// answers and Google's redirect are faked; the page, its CSS, its controls and its words are the real ones. All
// names, numbers and facts are invented.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';

const EMAIL = ['owner', 'example.com'].join('@');
const ADVOCATE = ['advocate', 'example.com'].join('@');
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const NOW = Date.UTC(2030, 0, 15, 10, 15);
const OUT = join(homedir(), 'arzi-build', 'r22', 'out', 'look');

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

// The built-in defaults ($3 a document, $2 an hour, $6 a day, 10 drafts a day) over $25.00, 100 drafts, 30 days.
const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 2, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
};

const PAST_A: PeriodView = {
  ...PERIOD, n: 1, startMs: Date.UTC(2029, 11, 15, 5, 30), endsMs: Date.UTC(2030, 0, 14, 5, 30),
  endedMs: Date.UTC(2030, 0, 14, 5, 30), endedBy: 'renewed', drafts: 41, spentMicroUsd: 18_400_000, usedDays: 17,
};
const PAST_B: PeriodView = {
  ...PERIOD, n: 1, startMs: Date.UTC(2029, 10, 1, 5, 30), endsMs: Date.UTC(2029, 10, 30, 5, 30),
  endedMs: Date.UTC(2029, 10, 30, 5, 30), endedBy: 'dollars', drafts: 1_234, spentMicroUsd: 123_450_000, usedDays: 29,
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

const openAdmin = async (page: Page): Promise<void> => {
  await page.route(/\/v1\/admin\//, async (route: Route) => {
    const req = route.request();
    const headers = cors(new URL(page.url()).origin);
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname.replace('/v1/admin/', '');
    const answer = (status: number, value: unknown): Promise<void> => route.fulfill({
      status, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
    });
    if (path === 'nonce') return answer(200, { nonce: 'n-test-0001', expiresAtMs: Date.now() + 600_000 });
    if (path === 'overview') {
      return answer(200, {
        refreshedAtMs: NOW,
        meters: {
          drafting: { used: 15_000_000, ceiling: 20_000_000, limit: { ...LIMIT_INFO } },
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
        email: ADVOCATE, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25,
      });
    }
    if (path === 'spend') {
      return answer(200, {
        month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [],
        unreadable: { emails: [], split: false }, notSplitMicroUsd: 0, days: [], defaults: PLAN,
        periods: [{
          email: ADVOCATE, period: PERIOD, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
          draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [], ownPlan: {},
        }],
      });
    }
    if (path === 'period-history') return answer(200, { email: ADVOCATE, periods: [PAST_A, PAST_B] });
    if (path === 'more-requests') {
      return answer(200, {
        rows: [{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts this month' }],
      });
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
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('heading', { name: 'Arzi Admin' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Requests for more (1)' })).toBeVisible();
};

const openDrawer = async (page: Page) => {
  await page.getByRole('button', { name: ADVOCATE, exact: true }).click();
  const drawer = page.getByRole('dialog', { name: `Advocate ${ADVOCATE}` });
  await expect(drawer).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Past allowances' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Safety limits' })).toBeVisible();
  return drawer;
};

interface Box { x: number; y: number; w: number; h: number; right: number; bottom: number; cy: number }
interface Sizes {
  drawerRight: number;
  tickInput: Box | null;
  tickLabel: Box | null;
  tickWords: Box | null;
  radio: Box | null;
  radioOption: Box | null;
  radioWords: Box | null;
}

const scrollDrawerTo = async (page: Page, selector: string): Promise<void> => {
  await page.evaluate(`(() => {
    const drawer = document.querySelector('.admin-drawer');
    if (drawer === null) return;
    const target = drawer.querySelector(${JSON.stringify(selector)});
    if (target === null) return;
    drawer.scrollTop = target.getBoundingClientRect().top - drawer.getBoundingClientRect().top + drawer.scrollTop - 12;
  })()`);
  await page.waitForTimeout(120);
};

for (const width of [1440, 360] as const) {
  const H = width < 640 ? 844 : 900;
  test.describe(`T-ADMIN layout at ${width}px`, () => {
    test.use({ viewport: { width, height: H } });

    test('1: the main button of each pair in the drawer has its accent fill', async ({ page }) => {
      await openAdmin(page);
      const drawer = await openDrawer(page);
      const primaries = await page.evaluate<string>(`(() => JSON.stringify((() => {
        const drawer = document.querySelector('.admin-drawer');
        if (drawer === null) return [];
        return [...drawer.querySelectorAll('button.admin-btn--primary')]
          .filter((button) => button.offsetParent !== null)
          .map((button) => ({
            text: (button.textContent || '').trim(),
            background: getComputedStyle(button).backgroundColor,
            color: getComputedStyle(button).color,
          }));
      })()))()`).then((raw) => JSON.parse(raw) as Array<{ text: string; background: string; color: string }>);
      expect(primaries.length).toBeGreaterThan(0);
      const renew = primaries.find((entry) => entry.text === 'Renew');
      expect(renew).toBeDefined();
      for (const entry of primaries) {
        expect(entry.background, entry.text).toBe('rgb(31, 58, 95)');
        expect(entry.color, entry.text).toBe('rgb(255, 255, 255)');
      }
      // The question's own Renew is a primary too.
      await drawer.locator('.period-card').getByRole('button', { name: 'Renew', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Confirm renewal' });
      const confirmColor = await page.evaluate<string>(`(() => {
        const button = document.querySelector('[role="dialog"][aria-label="Confirm renewal"] button.admin-btn--primary');
        return button === null ? '' : getComputedStyle(button).backgroundColor;
      })()`);
      expect(confirmColor).toBe('rgb(31, 58, 95)');
      await expect(dialog).toBeVisible();
    });

    test('2: tick boxes and radios stay box-sized beside their words on a 44 px clickable line', async ({ page }) => {
      await openAdmin(page);
      const drawer = await openDrawer(page);
      const sizes = await page.evaluate<string>(`(() => JSON.stringify((() => {
        const box = (el) => {
          if (el === null) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, cy: r.y + r.height / 2 };
        };
        const tick = document.querySelector('.caps-tick');
        const radioOption = document.querySelector('.reset-counter__option');
        const drawer = document.querySelector('.admin-drawer');
        return {
          drawerRight: drawer ? drawer.getBoundingClientRect().right : 0,
          tickInput: box(tick ? tick.querySelector('input') : null),
          tickLabel: box(tick),
          tickWords: box(tick ? tick.querySelector('span') : null),
          radio: box(radioOption ? radioOption.querySelector('input') : null),
          radioOption: box(radioOption),
          radioWords: box(radioOption ? radioOption.querySelector('.reset-counter__name') : null),
        };
      })()))()`).then((raw) => JSON.parse(raw) as Sizes);
      expect(sizes.tickInput).not.toBeNull();
      expect(sizes.tickLabel).not.toBeNull();
      expect(sizes.tickWords).not.toBeNull();
      expect(sizes.tickInput!.w).toBeLessThanOrEqual(24);
      expect(sizes.tickInput!.h).toBeLessThanOrEqual(24);
      expect(sizes.tickLabel!.h).toBeGreaterThanOrEqual(44);
      expect(sizes.tickLabel!.right).toBeLessThanOrEqual(sizes.drawerRight + 1);
      // The box is beside its words, on the same line.
      expect(sizes.tickWords!.x).toBeGreaterThanOrEqual(sizes.tickInput!.right - 1);
      expect(Math.abs(sizes.tickInput!.cy - sizes.tickWords!.cy)).toBeLessThanOrEqual(4);
      const tickInput = drawer.locator('.caps-tick input[type="checkbox"]');
      await expect(tickInput).not.toBeChecked();
      await drawer.locator('.caps-tick span').click();
      await expect(tickInput).toBeChecked();

      expect(sizes.radio).not.toBeNull();
      expect(sizes.radioOption).not.toBeNull();
      expect(sizes.radioWords).not.toBeNull();
      expect(sizes.radio!.w).toBeLessThanOrEqual(24);
      expect(sizes.radio!.h).toBeLessThanOrEqual(24);
      expect(sizes.radioOption!.h).toBeGreaterThanOrEqual(44);
      expect(sizes.radioOption!.right).toBeLessThanOrEqual(sizes.drawerRight + 1);
      expect(sizes.radioWords!.x).toBeGreaterThanOrEqual(sizes.radio!.right - 1);
      expect(Math.abs(sizes.radio!.cy - sizes.radioWords!.cy)).toBeLessThanOrEqual(6);
      const firstRadio = drawer.locator('.reset-counter__option input[type="radio"]').first();
      await expect(firstRadio).not.toBeChecked();
      await drawer.locator('.reset-counter__name').first().click();
      await expect(firstRadio).toBeChecked();
    });

    test('3: Past allowances is cards inside the drawer and no word or amount breaks', async ({ page }) => {
      await openAdmin(page);
      const drawer = await openDrawer(page);
      const measured = await page.evaluate<string>(`(() => JSON.stringify((() => {
        const problems = [];
        const hist = document.querySelector('.ph-history');
        if (hist === null) return { problems: ['no Past allowances part'], cells: 0, rows: 0 };
        const head = hist.querySelector('thead');
        const headBox = head ? head.getBoundingClientRect() : null;
        if (headBox === null || headBox.width > 1 || headBox.height > 1) {
          problems.push('table head still shown: ' + Math.round(headBox ? headBox.width : -1) + 'x' + Math.round(headBox ? headBox.height : -1));
        }
        const rows = [...hist.querySelectorAll('tbody tr')];
        let cells = 0;
        const drawer = document.querySelector('.admin-drawer');
        const drawerBox = drawer ? drawer.getBoundingClientRect() : null;
        for (const row of rows) {
          if (getComputedStyle(row).display !== 'block') problems.push('row is not a card');
          for (const cell of [...row.querySelectorAll('th, td')]) {
            cells += 1;
            const style = getComputedStyle(cell);
            const label = cell.getAttribute('data-label') || '';
            if (style.overflowWrap !== 'normal') problems.push(label + ' can break a word: ' + style.overflowWrap);
            if (style.wordBreak !== 'normal') problems.push(label + ' word-break: ' + style.wordBreak);
            const before = getComputedStyle(cell, '::before');
            if (before.minWidth !== '152px') problems.push(label + ' label min-width ' + before.minWidth);
            const text = cell.firstChild;
            if (text !== null && text.nodeType === Node.TEXT_NODE) {
              const range = document.createRange();
              range.selectNodeContents(text);
              const tops = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));
              if (tops.size > 1) problems.push(label + ' value wraps: ' + (cell.textContent || '').trim());
            }
            if (cell.scrollWidth > cell.clientWidth + 1) problems.push(label + ' overflows its card');
            const box = cell.getBoundingClientRect();
            if (drawerBox !== null && box.right > drawerBox.right + 1) problems.push(label + ' is past the drawer');
          }
        }
        return { problems, cells, rows: rows.length };
      })()))()`).then((raw) => JSON.parse(raw) as { problems: string[]; cells: number; rows: number });
      expect(measured.rows).toBe(2);
      expect(measured.cells).toBe(16);
      expect(measured.problems).toEqual([]);
      expect(await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth')).toBeLessThanOrEqual(1);
      await expect(drawer.locator('.ph-table tbody tr').first()).toContainText('Renewed early');
      await expect(drawer.locator('.ph-table tbody tr').first()).toContainText('$18.40');
    });

    test('4-7: the card, the caps form, the requests and the drawer words, with new pictures', async ({ page }) => {
      mkdirSync(OUT, { recursive: true });
      await openAdmin(page);
      // 6: Requests for more sits directly under the alert line, before the meters and pauses.
      const order = await page.evaluate<string>(`(() => JSON.stringify((() => {
        const alert = document.querySelector('.admin-alert');
        const requests = document.querySelector('section[aria-label="Requests for more"]');
        const meters = document.querySelector('section[aria-label="Meters and pauses"]');
        if (alert === null || requests === null || meters === null) return { adjacent: false, before: false };
        return {
          adjacent: alert.nextElementSibling === requests,
          before: (requests.compareDocumentPosition(meters) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
        };
      })()))()`).then((raw) => JSON.parse(raw) as { adjacent: boolean; before: boolean });
      expect(order).toEqual({ adjacent: true, before: true });
      await expect(page.locator('.admin-alert__line')).toContainText("Drafting has used 75% of this month's limit");
      await page.screenshot({ path: join(OUT, `t-admin-${width}-00-requests.png`), fullPage: true });
      // 6: the Renew question of a request is the new sentence.
      await page.getByRole('button', { name: `Renew for ${ASKER}` }).click();
      const askDialog = page.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
      await expect(askDialog).toContainText(
        `Start a new allowance for ${ASKER} with their saved limits? The current one ends now.`,
      );
      await askDialog.getByRole('button', { name: 'Cancel' }).click();

      // 7: the drawer opens with the monthly counters apart from the allowance card.
      const drawer = await openDrawer(page);
      await page.screenshot({ path: join(OUT, `t-admin-${width}-01-drawer-top.png`) });
      await expect(drawer.getByRole('heading', { name: 'Monthly counters' })).toBeVisible();
      expect((await drawer.locator('.admin-drawer__monthly').innerText()).replace(/\s+/g, ' '))
        .toContain('Shared monthly drafts: 3 of 5');
      await expect(drawer.getByRole('heading', { name: "This advocate's own limits" })).toBeVisible();
      await expect(drawer.getByRole('heading', { name: 'Limits', exact: true })).toHaveCount(0);
      const apart = await page.evaluate<string>(`(() => JSON.stringify((() => {
        const monthly = document.querySelector('.admin-drawer__monthly');
        const card = document.querySelector('.period-card');
        if (monthly === null || card === null) return null;
        const m = monthly.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        return { border: getComputedStyle(monthly).borderBottomWidth, gap: Math.round(c.top - m.bottom) };
      })()))()`).then((raw) => JSON.parse(raw) as { border: string; gap: number } | null);
      expect(apart).not.toBeNull();
      expect(apart!.border).not.toBe('0px');
      expect(apart!.gap).toBeGreaterThanOrEqual(24);

      // 4: while the renew question is open the card's own buttons are off and it says the current one ends now.
      const card = drawer.locator('.period-card');
      await card.getByRole('button', { name: 'Renew', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Confirm renewal' });
      await expect(dialog).toContainText(
        `Start a new allowance for ${ADVOCATE} with their saved limits? The current one has 100 drafts, $25.00 and 30 days. It ends now.`,
      );
      await expect(card.locator('.period-card__actions').first().getByRole('button', { name: 'Renew', exact: true })).toBeDisabled();
      await expect(card.getByRole('button', { name: 'Renew with changes' })).toBeDisabled();
      await expect(dialog.getByRole('button', { name: 'Renew', exact: true })).toBeEnabled();
      await page.screenshot({ path: join(OUT, `t-admin-${width}-02-renew-question.png`) });
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(card.getByRole('button', { name: 'Renew', exact: true })).toBeEnabled();

      // 3: the history cards, scrolled into view.
      await scrollDrawerTo(page, '.ph-history');
      await page.screenshot({ path: join(OUT, `t-admin-${width}-03-history.png`) });

      // 5: the built-in defaults show no warning; a changed field says Not saved yet.
      await scrollDrawerTo(page, '.caps-form');
      const caps = drawer.locator('.caps-form');
      await expect(caps.locator('.caps-warn')).toHaveCount(0);
      const docField = caps.locator('.caps-field').filter({ hasText: 'Dollars for one document' });
      await expect(docField.locator('.caps-source__text')).toHaveText('This is the default.');
      await caps.getByLabel('Dollars for one document').fill('4.00');
      await expect(caps.locator('.caps-warn')).toHaveText('Dollars for one document is above dollars in one hour. You can still save.');
      await expect(docField.locator('.caps-source__text')).toHaveText('Not saved yet.');
      await page.screenshot({ path: join(OUT, `t-admin-${width}-04-caps-edited.png`) });
      await caps.getByLabel('Dollars for one document').fill('3.00');
      await expect(caps.locator('.caps-warn')).toHaveCount(0);
      await expect(docField.locator('.caps-source__text')).toHaveText('This is the default.');

      // 2: the checkbox and radios stay small beside their words.
      await scrollDrawerTo(page, '.reset-counter');
      await page.screenshot({ path: join(OUT, `t-admin-${width}-05-reset.png`) });

      // 7: the monthly-extra part, lower in the drawer.
      await scrollDrawerTo(page, '[aria-labelledby="admin-override-title"]');
      await expect(drawer.getByRole('heading', { name: "This advocate's own limits" })).toBeVisible();
      await page.screenshot({ path: join(OUT, `t-admin-${width}-06-extra-this-month.png`) });
    });
  });
}
