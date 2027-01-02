// Accessibility checks (P5-A11Y) at 375 and 1280 px, with Playwright only (decisions D9: no axe-core).
// Screens: sign-in, drafts list, the workspace tabs and the export screen. Checks: every button and input has an
// accessible name; keyboard focus is visible; errors sit in role="alert"; state is never shown by colour alone;
// no horizontal scroll at 200 per cent text on 375 px; on the export screen, tab order reaches Download after the
// gate summary and every target is at least 44 by 44 px. The manual checklist is docs/ACCESSIBILITY.md.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addParty, fakeWorld, fillRequiredSections, NAME_A, NAME_B, openNewDraft, openTab, showDrafts, signIn } from './fixtures/flow';

const WIDTHS = [375, 1280] as const;
const WORKSPACE_TABS = ['Brief', 'Draft', 'Authorities', 'Check and download'] as const;
const CONTROLS = 'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]';

/** Every visible control on the page (or inside `scope`) has a non-empty accessible name, computed by Playwright. */
const expectNamedControls = async (page: Page, view: string, scope?: Locator): Promise<void> => {
  const controls = (scope ?? page.locator('body')).locator(CONTROLS);
  const count = await controls.count();
  for (let i = 0; i < count; i += 1) {
    const control = controls.nth(i);
    if (!(await control.isVisible())) continue;
    const html = await control.evaluate((el) => el.outerHTML.slice(0, 120));
    await expect(control, `${view}: ${html}`).toHaveAccessibleName(/\S/);
  }
};

/** The focused element shows a focus indicator: an outline or a box shadow that is not none. */
const expectVisibleFocus = async (page: Page, view: string): Promise<void> => {
  // Browser code is a string: the e2e programme has no DOM types (tsconfig.json), as in the other specs.
  const indicator = await page.evaluate<{ focused: boolean; outline: string; shadow: string }>(`(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return { focused: false, outline: '', shadow: '' };
    const style = getComputedStyle(el);
    return { focused: true, outline: style.outlineStyle + ' ' + style.outlineWidth, shadow: style.boxShadow };
  })()`);
  expect(indicator.focused, `${view}: something has focus`).toBe(true);
  const hasOutline = !indicator.outline.startsWith('none') && !/\b0px\b/.test(indicator.outline);
  expect(hasOutline || indicator.shadow !== 'none', `${view}: visible focus (${indicator.outline}; ${indicator.shadow})`)
    .toBe(true);
};

/** Presses Tab until a control matching `name` has focus; returns the names passed on the way. */
const tabUntil = async (page: Page, name: RegExp, max = 60): Promise<string[]> => {
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate<string>(`(() => {
      const el = document.activeElement;
      if (el === null) return '';
      const labelled = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      return (el.getAttribute('aria-label') || (labelled && labelled.textContent) || el.textContent || '').trim();
    })()`);
    seen.push(label);
    if (name.test(label)) return seen;
  }
  throw new Error(`Tab never reached ${String(name)}; passed: ${seen.join(' | ')}`);
};

/** Doubles every element's computed text size (text-only zoom, not page zoom), measured before any change. */
const doubleText = async (page: Page): Promise<void> => {
  await page.evaluate(`(() => {
    const all = Array.from(document.querySelectorAll('html, body, body *'));
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
  })()`);
};

const scrollWidth = (page: Page): Promise<number> => page.evaluate<number>('document.documentElement.scrollWidth');

/** The one fold of the shorter Check and download screen: its settings and checks sit under it, closed at first. */
const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: /^(More checks and settings|और जाँचें और सेटिंग)$/ });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
};

const expectReflowAt200 = async (page: Page, view: string): Promise<void> => {
  await doubleText(page);
  expect(await scrollWidth(page), `${view}: no horizontal scroll at 200% text on 375px`).toBeLessThanOrEqual(375);
};

// ---- sign-in ----------------------------------------------------------------------------------------------------

for (const width of WIDTHS) {
  test(`sign-in screen is named and keyboard reachable (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible();
    await expectNamedControls(page, 'Sign-in');
    // The screen is drawn again when Google sign-in is ready, and that moves the focus off a button reached before it.
    await expect(async () => {
      await tabUntil(page, /Sign in with Google \(test\)/);
      await expectVisibleFocus(page, 'Sign-in button');
    }).toPass({ timeout: 15_000 });
    if (width === 375) await expectReflowAt200(page, 'Sign-in');
  });
}

test('a failed sign-in check is announced in role="alert"', async ({ page }) => {
  await fakeWorld(page, { me: { status: 500, json: { error: { code: 'internal', message: 'generic', retryable: true } } } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google (test)' }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.getByRole('alert').first()).not.toBeEmpty();
});

// ---- drafts list ------------------------------------------------------------------------------------------------

for (const width of WIDTHS) {
  test(`drafts list is named, focus is visible and errors are alerts (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await showDrafts(page);
    await page.getByRole('textbox', { name: 'Case title' }).fill(`Invented a11y list writ ${width}`);
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    // Stage 6: the new draft opens itself on the Brief; go back to the drafts list to check its row and the form.
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Back to drafts' }).click();
    await expect(page.getByRole('button', { name: `Invented a11y list writ ${width}` })).toBeVisible();
    await expectNamedControls(page, 'Drafts');

    // A draft's status is written as a word, never a colour alone.
    const row = page.getByRole('button', { name: `Invented a11y list writ ${width}` });
    await expect(row.locator('xpath=ancestor::li[1]')).toContainText(/In progress|Ready|Filed|Archived/);

    // Once a draft exists the new-draft form folds behind "+ New draft" (design stage 3); open it for the next try.
    if (!(await page.getByRole('textbox', { name: 'Case title' }).isVisible())) {
      await page.getByRole('button', { name: '+ New draft' }).click();
    }
    // An empty title is refused with a message in role="alert".
    await page.getByRole('textbox', { name: 'Case title' }).fill('');
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible();

    await page.getByRole('textbox', { name: 'Case title' }).focus();
    await page.keyboard.press('Tab');
    await expectVisibleFocus(page, 'Drafts: after Title');
    if (width === 375) await expectReflowAt200(page, 'Drafts');
  });
}

// ---- workspace tabs ---------------------------------------------------------------------------------------------

for (const width of WIDTHS) {
  test(`workspace tabs are named, say which is selected and keep focus visible (${width}px)`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented a11y tabs writ ${width}`);
    await addParty(page, NAME_A);

    const tablist = page.getByRole('tablist', { name: 'Workspace' });
    await expect(tablist).toBeVisible();
    for (const name of WORKSPACE_TABS) {
      await openTab(page, name);
      // The selected tab is told by aria-selected, not by colour alone; every other tab says false.
      for (const other of WORKSPACE_TABS) {
        if (other === name) continue;
        await expect(tablist.getByRole('tab', { name: other, exact: true })).toHaveAttribute('aria-selected', 'false');
      }
      await expectNamedControls(page, `Workspace ${name}`);
    }
    // Stage 6: Preview is the "Check what will be sent" sheet, not a tab; its controls carry names too.
    await openTab(page, 'Preview');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expectNamedControls(page, 'Preview sheet', sheet);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await openTab(page, 'Entry');
    await tablist.getByRole('tab', { name: 'Brief', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expectVisibleFocus(page, 'Workspace: after the Brief tab');
    await tablist.getByRole('tab', { name: 'Brief', exact: true }).focus();
    await expectVisibleFocus(page, 'Workspace: Brief tab');
    if (width === 375) {
      await expectReflowAt200(page, 'Workspace Entry');
    }
  });
}

// ---- settings screen --------------------------------------------------------------------------------------------

for (const width of WIDTHS) {
  test(`settings screen is named and no longer offers the legacy font option (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await expectNamedControls(page, 'Settings');
    // The dead Legacy font checkbox and its More typing options fold are gone; the working options stay.
    await expect(page.getByRole('checkbox', { name: 'Legacy font (Shusha)' })).toHaveCount(0);
    await expect(page.getByText('Legacy font (Shusha)')).toHaveCount(0);
    await expect(page.getByText('More typing options', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Write numbers in Devanagari' })).toBeVisible();
    // The Hindi typing switches sit in the closed-by-default "Typing in Hindi" line on this screen.
    const typing = page.getByRole('button', { name: 'Typing in Hindi' });
    await expect(typing).toHaveAttribute('aria-expanded', 'false');
    await typing.click();
    await expect(typing).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('checkbox', { name: 'Type Hindi with English letters' })).toBeVisible();
    if (width === 375) await expectReflowAt200(page, 'Settings');
  });
}

// ---- export screen (P4-WEB-WIRING) ------------------------------------------------------------------------------

for (const width of WIDTHS) {
  test(`export screen: names, order, 44 px targets, words for status (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented a11y export writ ${width}`);
    await addParty(page, NAME_A);
    // A paper with a first and a second party is held back until both sides are named.
    await addParty(page, NAME_B, 'Respondent');
    // A new draft stops while a required section is empty; give the required sections text, then reopen it.
    await fillRequiredSections(page, `Invented a11y export writ ${width}`);
    await openTab(page, 'Export');
    await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
    await openMore(page);

    // The shorter screen: the verdict line opens it and says its state in a word; the checks that passed are not
    // listed. The required sections hold text, so nothing blocks: the one Download is "Download Word file".
    const verdict = page.locator('.check-verdict');
    const download = page.getByRole('button', { name: 'Download Word file', exact: true });
    await expect(verdict).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download anyway', exact: true })).toHaveCount(0);
    await expect(download).toBeEnabled();
    // The Export region is the workspace itself: the drafts list beside it holds a paper-choice radio group of its
    // own, and the tab's own panels sit inside this container.
    const panel = page.getByRole('tablist', { name: 'Workspace' }).locator('xpath=..');
    await expectNamedControls(page, 'Export', panel);

    // The state is said in a word, never colour alone: the verdict line opens the screen ("Ready to download."),
    // and where the shorter screen draws a check row, that row states its own state in a word in its own status
    // element, apart from the reason text, the places listed under it and its repair link. Only rows in sight: a
    // row inside a closed fold is not read here. On this new draft the shorter screen draws no check row, so no
    // visible status row is the true screen.
    await expect(verdict).toContainText(/^Ready to download/);
    const statuses = panel.locator('.export-check-status:visible');
    const n = await statuses.count();
    for (let i = 0; i < n; i += 1) {
      await expect(statuses.nth(i).locator('xpath=ancestor::li[1]')).toContainText(/(Pass|Warning|Blocked|Nothing entered)/);
      await expect(statuses.nth(i)).toHaveText(/^(Pass|Warning|Blocked|Nothing entered)$/);
    }

    // Fable 2 = Astra 6: the verdict line opens the screen and comes before Download in reading and tab order.
    const summaryFirst = await page.evaluate<boolean>(`(() => {
      const verdict = document.querySelector('.check-verdict');
      const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Download Word file');
      return Boolean(verdict && button && (verdict.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING));
    })()`);
    expect(summaryFirst, 'the verdict precedes Download').toBe(true);
    await page.getByLabel('Paper size').focus();
    await expectVisibleFocus(page, 'Export: Paper size');
    const passed = await tabUntil(page, /^Download Word file$/);
    // Fable 2 = Astra 6: the backup line and its Back up action come after the download.
    const backupAfter = await page.evaluate<boolean>(`(() => {
      const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Download Word file');
      const backup = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Back up');
      return Boolean(button && backup && (button.compareDocumentPosition(backup) & Node.DOCUMENT_POSITION_FOLLOWING));
    })()`);
    expect(backupAfter, 'the backup line follows Download').toBe(true);
    expect(passed.some((label) => /Back up first/.test(label)), 'the old Back up first button is gone').toBe(false);
    // A blocked gate disables Download; a disabled button is skipped, so the check runs only when enabled.
    if (await download.isEnabled()) await expectVisibleFocus(page, 'Export: Download');

    // Targets at least 44 by 44 px.
    const targets = panel.locator('button, select, input, textarea');
    const t = await targets.count();
    for (let i = 0; i < t; i += 1) {
      let box = await targets.nth(i).boundingBox();
      if (box === null) continue;
      // A tick box is pressed through its label too, so the two together are the target, as in phone.spec.ts.
      const label = await targets.nth(i).evaluate((el) => {
        const input = el as unknown as { type: string; labels: ArrayLike<{ getBoundingClientRect(): { width: number; height: number } }> | null };
        if (input.type !== 'checkbox' && input.type !== 'radio') return null;
        const r = input.labels?.[0]?.getBoundingClientRect();
        return r === undefined ? null : { width: r.width, height: r.height };
      });
      if (label !== null) box = { ...box, width: box.width + label.width, height: Math.max(box.height, label.height) };
      const html = await targets.nth(i).evaluate((el) => el.outerHTML.slice(0, 80));
      expect(box.height, `height of ${html}`).toBeGreaterThanOrEqual(44);
      expect(box.width, `width of ${html}`).toBeGreaterThanOrEqual(44);
    }

    if (width === 375) await expectReflowAt200(page, 'Export');
  });
}
