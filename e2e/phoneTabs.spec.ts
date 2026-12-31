// Below 1024 px only the 48 px stage strip stays pinned when a draft is scrolled; the title row flows away, a
// focused field clears it, an open sheet covers it, and the tab order and keyboard moves stay as they were. At 1366
// the laptop header stays pinned as before. English and Hindi, 1366 and 390.
import { expect, test, type Page } from '@playwright/test';
import { BARE_FACTS, fakeWorld, openNewDraft, openSettings, signIn } from './fixtures/flow';

const TITLE = 'Invented Tabs Writ';

const toHindi = async (page: Page, title: string): Promise<void> => {
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: 'मेन्यू' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'मुख्य' }).getByRole('button', { name: 'मसौदे', exact: true }).click();
  await page.getByRole('main').getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
};

const LABELS = {
  en: {
    steps: { facts: 'The order and the facts', parties: 'Parties' },
    factsField: 'Bare facts',
    // Names found in the bare facts stand above the register, so its button reads "Add another person" (151c26831).
    addParty: 'Add another person',
    tabs: ['Brief', 'Draft', 'Authorities', 'Check and download'],
  },
  hi: {
    steps: { facts: 'आदेश और तथ्य', parties: 'पक्षकार' },
    factsField: 'मूल तथ्य',
    addParty: 'एक और व्यक्ति जोड़ें',
    tabs: ['सार', 'मसौदा', 'नज़ीरें', 'जाँच और डाउनलोड'],
  },
} as const;

interface Strip {
  scrollY: number;
  stepper: { top: number; bottom: number; height: number; left: number; right: number };
  header: { top: number; bottom: number };
  title: { top: number; bottom: number };
  headerPosition: string;
  headerZ: string;
}

const measureStrip = (page: Page): Promise<Strip> => page.evaluate<Strip>(`(() => {
  const s = document.querySelector('.stage-stepper').getBoundingClientRect();
  const t = document.querySelector('.draft-header__title').getBoundingClientRect();
  const h = document.querySelector('.draft-header');
  const hr = h.getBoundingClientRect();
  const hs = getComputedStyle(h);
  return {
    scrollY: window.scrollY,
    stepper: { top: s.top, bottom: s.bottom, height: s.height, left: s.left, right: s.right },
    header: { top: hr.top, bottom: hr.bottom },
    title: { top: t.top, bottom: t.bottom },
    headerPosition: hs.position,
    headerZ: hs.zIndex,
  };
})()`);

const openStepNamed = async (page: Page, name: string): Promise<void> => {
  const prefix = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const rail = page.locator('.entry-steps__rail');
  const fold = page.getByRole('button', { name: prefix }).and(page.locator('button[aria-expanded]')).first();
  await expect(rail.or(fold).first()).toBeVisible({ timeout: 5000 });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: prefix }).click();
  } else if ((await fold.getAttribute('aria-expanded')) !== 'true') {
    await fold.click();
  }
  await expect(page.getByRole('heading', { name: prefix }).first()).toBeVisible();
};

const SIZES = [{ width: 1366, height: 768 }, { width: 390, height: 844 }] as const;

for (const size of SIZES) {
  for (const lang of ['en', 'hi'] as const) {
    test(`stage strip stays reachable when scrolled at ${size.width}x${size.height} (${lang})`, async ({ page }) => {
      test.setTimeout(120_000);
      const words = LABELS[lang];
      await page.setViewportSize(size);
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openNewDraft(page, TITLE);
      await openStepNamed(page, LABELS.en.steps.facts);
      await page.getByLabel(LABELS.en.factsField).fill(BARE_FACTS);
      if (lang === 'hi') await toHindi(page, TITLE);
      await openStepNamed(page, words.steps.facts);

      // The four stages keep their order and their accessible names.
      const tabs = page.locator('.stage-stepper [role="tab"]');
      await expect(tabs).toHaveCount(4);
      const names = await tabs.evaluateAll((els) => els.map((el) =>
        el.getAttribute('aria-label') || (el.textContent || '').trim()));
      expect(names).toEqual([...words.tabs]);

      // Scroll to the foot of the page, where the stage strip used to be far above.
      await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
      await expect.poll(() => page.evaluate<number>('window.scrollY')).toBeGreaterThan(120);
      const strip = await measureStrip(page);
      expect(strip.stepper.top, 'the stage strip is on screen').toBeGreaterThanOrEqual(-1);
      expect(strip.stepper.bottom, 'the stage strip ends on screen').toBeLessThanOrEqual(size.height);
      expect(strip.stepper.height, 'the strip is at most 48 px high').toBeLessThanOrEqual(49);
      expect(strip.headerPosition).toBe('sticky');
      if (size.width < 1024) {
        expect(strip.stepper.top, 'the strip sits at the top').toBeLessThan(5);
        expect(strip.headerZ).toBe('3');
        expect(strip.title.bottom, 'the title row flows away above the strip').toBeLessThanOrEqual(strip.stepper.top + 1);
      } else {
        expect(strip.title.top, 'the laptop header keeps its title in view').toBeGreaterThanOrEqual(-1);
        expect(strip.stepper.bottom, 'the strip stays within the pinned header')
          .toBeLessThanOrEqual(strip.header.bottom + 1);
      }

      // The keyboard moves between stages and keeps the focus on the selected tab.
      await page.locator('.stage-stepper [role="tab"][aria-selected="true"]').focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('#tab-draft')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#tab-draft')).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('#tab-brief')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#tab-brief')).toBeFocused();
      if (size.width < 1024) {
        // A plain focus call on a pinned stage tab (as a script or a screen reader makes it) leaves the page still.
        const beforeFocus = await page.evaluate<number>('window.scrollY');
        await page.evaluate(`document.getElementById('tab-authorities').focus()`);
        const afterFocus = await page.evaluate<number>('window.scrollY');
        expect(Math.abs(afterFocus - beforeFocus), 'focusing a pinned tab leaves the page where it was').toBeLessThanOrEqual(1);
      }

      // A field focused from deep in the page stands below the strip, not under it.
      await openStepNamed(page, words.steps.facts);
      const field = page.getByLabel(words.factsField);
      await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
      await field.focus();
      const focus = await page.evaluate<{ tag: string; top: number; bottom: number; stripBottom: number;
        hit: boolean }>(`(() => {
        const el = document.activeElement;
        const r = el.getBoundingClientRect();
        const s = document.querySelector('.stage-stepper').getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + 8, r.bottom - 1));
        return {
          tag: el.tagName.toLowerCase(), top: r.top, bottom: r.bottom, stripBottom: s.bottom,
          hit: hit !== null && (el.contains(hit) || hit.contains(el)),
        };
      })()`);
      expect(focus.tag).toBe('textarea');
      expect(focus.top, 'the focused field starts below the strip').toBeGreaterThanOrEqual(focus.stripBottom - 1);
      expect(focus.hit, 'the focused field is not covered at its top').toBe(true);

      // An open sheet stands above the strip and answers for every point they share.
      await openStepNamed(page, words.steps.parties);
      await page.getByRole('button', { name: words.addParty, exact: true }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const cover = await page.evaluate<{ overlap: boolean; inDialog: boolean }>(`(() => {
        const s = document.querySelector('.stage-stepper').getBoundingClientRect();
        const d = document.querySelector('[role="dialog"]').getBoundingClientRect();
        const left = Math.max(s.left, d.left), right = Math.min(s.right, d.right);
        const top = Math.max(s.top, d.top), bottom = Math.min(s.bottom, d.bottom);
        if (right - left < 1 || bottom - top < 1) return { overlap: false, inDialog: true };
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        return { overlap: true, inDialog: hit !== null && hit.closest('[role="dialog"]') !== null };
      })()`);
      if (cover.overlap) expect(cover.inDialog, 'the sheet is above the stage strip').toBe(true);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    });
  }
}

// At 200% text (every element's text size doubled) the pinned strip grows to hold its stage labels: no word sits
// outside the strip, and the strip stays pinned at the top of the phone screen. English and Hindi.
for (const lang of ['en', 'hi'] as const) {
  test(`pinned stage strip grows to hold its labels at 200% text on a phone (${lang})`, async ({ page }) => {
    test.setTimeout(120_000);
    const words = LABELS[lang];
    await page.setViewportSize({ width: 375, height: 844 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);
    await openStepNamed(page, LABELS.en.steps.facts);
    await page.getByLabel(LABELS.en.factsField).fill(BARE_FACTS);
    if (lang === 'hi') await toHindi(page, TITLE);
    await openStepNamed(page, words.steps.facts);
    await page.evaluate(`(() => {
      const all = Array.from(document.querySelectorAll('html, body, body *'));
      const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
      all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
    })()`);
    await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
    await expect.poll(() => page.evaluate<number>('window.scrollY')).toBeGreaterThan(120);
    const fit = await page.evaluate<{ strip: { top: number; bottom: number; height: number };
      labelTop: number; labelBottom: number; raised: boolean }>(`(() => {
      const s = document.querySelector('.stage-stepper').getBoundingClientRect();
      const labels = Array.from(document.querySelectorAll('.stage-stepper__label')).map((l) => l.getBoundingClientRect());
      return {
        strip: { top: s.top, bottom: s.bottom, height: s.height },
        labelTop: Math.min(...labels.map((r) => r.top)), labelBottom: Math.max(...labels.map((r) => r.bottom)),
        raised: document.documentElement.style.getPropertyValue('--stage-strip-h') !== '',
      };
    })()`);
    expect(fit.strip.height, 'the strip grew past 48 px').toBeGreaterThan(48);
    expect(fit.raised, 'the strip height is kept on the root').toBe(true);
    expect(fit.strip.top, 'the strip sits at the top of the screen').toBeGreaterThanOrEqual(-1);
    expect(fit.strip.top, 'the strip sits at the top of the screen').toBeLessThan(5);
    expect(fit.labelTop, 'no stage label sits above the strip').toBeGreaterThanOrEqual(fit.strip.top - 0.5);
    expect(fit.labelBottom, 'no stage label sits below the strip').toBeLessThanOrEqual(fit.strip.bottom + 0.5);
  });
}

// A title-row control that keeps focus (More after Escape) leaves the header sticky below 1024 px, so the stage
// strip stays pinned at the top of the phone screen. English and Hindi.
for (const lang of ['en', 'hi'] as const) {
  test(`stage strip stays pinned when a title-row control keeps focus (${lang})`, async ({ page }) => {
    test.setTimeout(120_000);
    const words = LABELS[lang];
    await page.setViewportSize({ width: 390, height: 844 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, TITLE);
    await openStepNamed(page, LABELS.en.steps.facts);
    await page.getByLabel(LABELS.en.factsField).fill(BARE_FACTS);
    if (lang === 'hi') await toHindi(page, TITLE);
    await openStepNamed(page, words.steps.facts);

    await page.locator('.draft-header__more > button').click();
    await page.keyboard.press('Escape');
    // The menu gives the focus back to its button as it closes, and the browser brings that button on screen a few
    // frames later by itself (no code of the app scrolls); the page is scrolled down once that is over.
    await expect(page.locator('.draft-header__more > button')).toBeFocused();
    await page.evaluate(`new Promise((done) => { let n = 0; const next = () => { n += 1; if (n < 12) requestAnimationFrame(next); else done(null); }; next(); })`);
    await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
    await expect.poll(() => page.evaluate<number>('window.scrollY')).toBeGreaterThan(120);

    const state = await page.evaluate<{ focus: string; headerPosition: string;
      stepper: { top: number; bottom: number } }>(`(() => {
      const s = document.querySelector('.stage-stepper').getBoundingClientRect();
      const h = document.querySelector('.draft-header');
      const active = document.activeElement;
      return {
        focus: active && active.closest('.draft-header__more') !== null ? 'more' : (active ? active.tagName : 'none'),
        headerPosition: getComputedStyle(h).position,
        stepper: { top: s.top, bottom: s.bottom },
      };
    })()`);
    expect(state.focus, 'focus stays on the title-row More control').toBe('more');
    expect(state.headerPosition, 'the header stays sticky').toBe('sticky');
    expect(state.stepper.top, 'the stage strip sits at the top').toBeGreaterThanOrEqual(-1);
    expect(state.stepper.top, 'the stage strip sits at the top').toBeLessThan(5);
    expect(state.stepper.bottom, 'the stage strip is on screen').toBeLessThanOrEqual(844);

    // Keyboard focus on a title-row control still brings that control on screen (at the top of the page).
    await page.evaluate(`document.querySelector('.draft-header__back').focus()`);
    const back = await page.evaluate<{ top: number; bottom: number }>(`(() => {
      const r = document.querySelector('.draft-header__back').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    })()`);
    expect(back.top, 'the focused Back control is on screen').toBeGreaterThanOrEqual(0);
    expect(back.bottom, 'the focused Back control is on screen').toBeLessThanOrEqual(844);
  });
}

test('print leaves the draft header static and carries none of the pinned strip styling', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, TITLE);
  const onScreen = await page.evaluate<{ shadow: string; height: string }>(`(() => {
    const s = getComputedStyle(document.querySelector('.stage-stepper'));
    return { shadow: s.boxShadow, height: s.height };
  })()`);
  expect(onScreen.shadow).not.toBe('none');
  expect(onScreen.height).toBe('48px');
  await page.emulateMedia({ media: 'print' });
  const printed = await page.evaluate<{ shadow: string; header: string }>(`(() => ({
    shadow: getComputedStyle(document.querySelector('.stage-stepper')).boxShadow,
    header: getComputedStyle(document.querySelector('.draft-header')).position,
  }))()`);
  expect(printed.shadow).toBe('none');
  expect(printed.header).toBe('static');
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ media: 'print' });
  const laptopHeader = await page.evaluate<string>(
    `getComputedStyle(document.querySelector('.draft-header')).position`);
  expect(laptopHeader).toBe('static');
});
