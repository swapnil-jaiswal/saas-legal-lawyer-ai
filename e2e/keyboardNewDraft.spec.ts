// Keyboard only at 1280 px, from the New draft form to the downloaded Word file: every stop on the way shows the
// focus and carries a name for a screen reader, the focus is never dropped after the draft opens, after a sheet
// closes, after the send and after the file is made. Only the outside world is faked (fixtures/flow.ts).
import { expect, test, type Page } from '@playwright/test';
import { BARE_FACTS, expectNoHorizontalScroll, fakeWorld, NAME_A, NAME_B } from './fixtures/flow';

const SIGN_IN = /Sign in with Google \(test\)/;
const WORKSPACE_TABS = ['Brief', 'Draft', 'Authorities', 'Check and download'] as const;

interface Stop { what: string; name: string; role: string; ring: boolean; visible: boolean }

const readStop = (page: Page): Promise<Stop> =>
  page.evaluate<Stop>(`(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return { what: '(none)', name: '', role: '', ring: false, visible: false };
    const css = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const labelled = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    const ids = (el.getAttribute('aria-labelledby') || '').trim();
    const by = ids === '' ? '' : ids.split(' ').filter(Boolean)
      .map((id) => (document.getElementById(id) || {}).textContent || '').join(' ');
    const name = (el.getAttribute('aria-label') || by || (labelled && labelled.textContent) || el.textContent || '').trim();
    const outline = css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) >= 1;
    return { what: el.tagName.toLowerCase() + ' "' + name.slice(0, 60) + '"', name: name,
      role: el.getAttribute('role') || '', ring: outline,
      visible: box.width > 0 && box.height > 0 && css.visibility !== 'hidden' };
  })()`);

/** Tabs until the named control has the focus; every stop passed is drawn, named and shows the focus. */
const walkTo = async (page: Page, name: RegExp, max = 300): Promise<Stop> => {
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const stop = await readStop(page);
    if (stop.what === '(none)') continue;
    seen.push(stop.what);
    expect(stop.visible, `stop ${i} is drawn: ${stop.what}`).toBe(true);
    expect(stop.ring, `stop ${i} shows the focus: ${stop.what}`).toBe(true);
    expect(stop.name, `stop ${i} has a name: ${stop.what}`).not.toBe('');
    if (name.test(stop.what)) return stop;
  }
  throw new Error(`Tab never reached ${String(name)}; last stops: ${seen.slice(-20).join(' -> ')}`);
};

const expectFocusKept = async (page: Page, when: string): Promise<void> => {
  const stop = await readStop(page);
  expect(stop.what, `${when}: the focus is not dropped to the page`).not.toBe('(none)');
  expect(stop.visible, `${when}: the focused control is drawn`).toBe(true);
  expect(stop.ring, `${when}: the focused control shows the focus`).toBe(true);
  expect(stop.name, `${when}: the focused control has a name`).not.toBe('');
};

const openTabByKeyboard = async (page: Page, name: string): Promise<void> => {
  let stop: Stop | null = null;
  for (let i = 0; i < 600; i += 1) {
    await page.keyboard.press('Tab');
    const reached = await readStop(page);
    if (reached.what === '(none)') continue;
    expect(reached.visible, `tab stop ${i} is drawn: ${reached.what}`).toBe(true);
    expect(reached.ring, `tab stop ${i} shows the focus: ${reached.what}`).toBe(true);
    expect(reached.name, `tab stop ${i} has a name: ${reached.what}`).not.toBe('');
    if (reached.role === 'tab' && (WORKSPACE_TABS as readonly string[]).includes(reached.name)) {
      stop = reached;
      break;
    }
  }
  if (stop === null) throw new Error('Tab never reached the workspace tab list');
  for (let i = 0; i < WORKSPACE_TABS.length; i += 1) {
    if ((await readStop(page)).name === name) break;
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
};

test('keyboard only at 1280: New draft to the downloaded Word file', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  // Section drafts can be held open (to walk the wait) or refused; every other model call goes to the fake world.
  let sectionMode: 'ok' | 'hold' | 'fail' = 'ok';
  const releaseSection: { fn: (() => void) | null } = { fn: null };
  await page.route('**/v1/model', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fallback();
    let task: string | undefined;
    try { task = (JSON.parse(req.postData() ?? '{}') as { task?: string }).task; } catch { return route.fallback(); }
    if (task !== 'draft_section' && task !== 'revise_section') return route.fallback();
    const mode = sectionMode;
    if (mode === 'hold') await new Promise<void>((resolve) => { releaseSection.fn = resolve; });
    if (mode === 'fail') {
      const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
      return route.fulfill({
        status: 504,
        headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Cache-Control': 'no-store' },
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'upstream_timeout', message: 'Owner: provider timed out', retryable: true } }),
      });
    }
    return route.fallback();
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Arzi' })).toBeVisible();
  await walkTo(page, SIGN_IN, 5);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

  // The New draft form: every stop on the way to Create carries a visible focus and a name.
  await walkTo(page, /^button "Drafts"$/, 30);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true })).toBeVisible();
  await walkTo(page, /^input "Case title"$/, 30);
  const title = 'Invented keyboard download writ';
  await page.keyboard.type(title);
  await walkTo(page, /^button "Create and open draft"$/, 30);
  await page.keyboard.press('Space');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await expectFocusKept(page, 'after the new draft opens');

  // The bare facts, typed with the keyboard in the order step of the Brief.
  await walkTo(page, /^button "The order and the facts/, 160);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^The order and the facts/ }).first()).toBeVisible();
  await walkTo(page, /^textarea "Bare facts"$/, 40);
  await page.keyboard.type(BARE_FACTS);

  // Two parties, one on each side; each sheet gives the focus back when it closes.
  for (const [index, name] of [NAME_A, NAME_B].entries()) {
    await walkTo(page, /^button "Parties/, 160);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: /^Parties/ }).first()).toBeVisible();
    await walkTo(page, /^button "Add another person"$/, 40);
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(page.getByLabel('Name', { exact: true }).last()).toBeFocused();
    await page.keyboard.type(name);
    const role = page.getByLabel('Choose the role').last();
    await page.keyboard.press('Tab');
    await expect(role).toBeFocused();
    const wantedRole = index === 0 ? 'petitioner' : 'respondent';
    for (let n = 0; n <= index; n += 1) await page.keyboard.press('ArrowDown');
    await expect(role).toHaveValue(wantedRole);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    const closing = await readStop(page);
    expect(closing.name, 'Shift+Tab reaches the sheet Close button').toMatch(/Close/);
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
    await expectFocusKept(page, `after the party sheet ${index + 1} closes`);
  }

  // Send through the preview sheet; the sheet takes the focus and gives it back.
  await walkTo(page, /^button "The order and the facts/, 220);
  await page.keyboard.press('Enter');
  await walkTo(page, /^button "Check what will be sent"$/, 140);
  await page.keyboard.press('Enter');
  const preview = page.getByRole('dialog');
  await expect(preview).toBeVisible();
  await expect(page.getByRole('region', { name: 'Masked text' })).toBeVisible();
  await expectFocusKept(page, 'when the send preview opens');
  await walkTo(page, /^button "Confirm and send"$/, 60);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(() => world.sent.filter((s) => s.path === '/v1/model').length).toBe(1);
  await expectFocusKept(page, 'after the send preview closes');

  // Confirm the extracted fact by keyboard.
  await walkTo(page, /^button "Open Check facts and dates"$/, 400);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^Check facts and dates/ }).first()).toBeVisible();
  await walkTo(page, /^button "Confirm this fact"/, 220);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: 'Facts' }).getByText('Confirmed').first()).toBeVisible();

  // The Draft stage by keyboard: a section draft held open keeps the focus on a drawn wait line, the sheet that
  // asked for the send closes and gives the focus back, the answer puts the focus on Approve, and a refused
  // redraft returns it to Redraft with the error named on the way and no sideways scroll.
  await openTabByKeyboard(page, 'Draft');
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) {
    await walkTo(page, /^button "Edit sections"$/, 240);
    await page.keyboard.press('Enter');
  }
  await walkTo(page, /^button "Draft this section /, 240);
  await page.keyboard.press('Enter');
  const sendSheet = page.getByRole('region', { name: 'What will be sent' });
  await expect(sendSheet).toBeVisible();
  await expectFocusKept(page, 'when the draft preview sheet opens from the card');
  sectionMode = 'hold';
  await walkTo(page, /^button "Confirm and send"$/, 80);
  await page.keyboard.press('Enter');
  await expect(sendSheet).toBeHidden();
  await expect(page.getByText(/^Drafting now\./)).toBeVisible();
  await expect.poll(async () => (await readStop(page)).name).toMatch(/^Drafting now\.|^Stop waiting$/);
  await expectFocusKept(page, 'while a section draft runs');
  sectionMode = 'ok';
  releaseSection.fn?.();
  await expect.poll(async () => (await readStop(page)).what).toContain('Approve');
  await expectFocusKept(page, 'after a section draft arrives');

  await walkTo(page, /^textarea "Tell Arzi what to change"$/, 120);
  await page.keyboard.type('Make it shorter.');
  await walkTo(page, /^button "Redraft"$/, 80);
  await page.keyboard.press('Enter');
  await expect(sendSheet).toBeVisible();
  sectionMode = 'fail';
  await walkTo(page, /^button "Confirm and send"$/, 80);
  await page.keyboard.press('Enter');
  await expect(sendSheet).toBeHidden();
  await expect(page.getByRole('alert').filter({ hasText: 'The service took too long to answer' })).toBeVisible();
  await expect.poll(async () => (await readStop(page)).what).toContain('Redraft');
  await expectFocusKept(page, 'after a refused redraft');
  await expectNoHorizontalScroll(page, 1280, 'Draft error');

  // Clear the instruction left in the box so the next stage switch has no unsaved words to ask about.
  await walkTo(page, /^textarea "Tell Arzi what to change"$/, 120);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  // The check and download stage: Enter on Download makes the file, and the focus stays visible.
  await openTabByKeyboard(page, 'Check and download');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  await walkTo(page, /^button "Download Word file"$/, 80);
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  expect(String(await file.path())).not.toBe('');
  await expectFocusKept(page, 'after the Word file is made');
});
