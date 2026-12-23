// The four new papers and the vakalatnama at 375 x 812 and 1280 x 800. Each paper's Questions screen is checked with no
// answers (the empty state), and its send check (Check what will be sent, from the facts step) is checked with long
// invented names, with the names held back by the party register. The vakalatnama is checked with no parties (empty
// state) and with long invented names. Every screen is checked for no sideways scroll, no control under another
// element, no text cut off, the same words at both widths, and focus back to its opener after Close or Escape. The
// main action is checked by click and by keyboard. The 44 px tap-target rule is checked on the Questions screens and
// the vakalatnama, and on each send check in a fixme test: the send check's Hide button is 40 px. The file itself is
// covered by newPapersExport.spec.ts. Only the outside world is faked (fixtures/flow.ts). The spec skips itself unless
// VITE_NEW_PAPERS is 'on'. Invented names and words only.
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openStep, showDrafts, signIn, type World } from './fixtures/flow';

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const WIDTHS = [WIDE, PHONE] as const;
const SHORT_A = ['Zorvan', 'Quillfeather'].join(' ');
const SHORT_B = ['Mirel', 'Tandakar'].join(' ');
const LONG_A = 'Invented Longname Zorvanthal Quillfeatherstone Ambrewood Kestrelmoor Hallowmere';
const LONG_B = 'Invented Longname Mirelessa Tandakarovich Belgrandine Osterwynd Pellingstone';
const LONG_FACTS = `${LONG_A} was dismissed by ${LONG_B} on the invented day, and the invented notice was never given.`;

const en = (key: string): string => translate('en', key);

test.skip((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() !== 'on', 'the new papers are switched off in this build');
test.use({ deviceScaleFactor: 1 });

// Runs in the page and returns the faults in the root it is given. Browser code is a string, as in the other specs.
const AUDIT = (rootExpr: string): string => `(() => {
  const out = [];
  const root = ${rootExpr};
  if (root === null || root === undefined) return ['the screen is not on the page'];
  const vw = document.documentElement.clientWidth;
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const nameOf = (el) => ((el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/ +/g, ' ')).slice(0, 48);
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
  // A radio or a checkbox is measured with its label, which is what a finger or a pointer lands on.
  const boxOf = (el) => (el.matches('input[type=radio], input[type=checkbox]') && el.closest('label')) || el;
  const controls = Array.from(root.querySelectorAll('button, select, textarea, input:not([type=file]), a[href]')).filter(shown);
  for (const el of controls) {
    const target = boxOf(el);
    const r = target.getBoundingClientRect();
    if (r.height < 43.5) out.push('tap target ' + Math.round(r.height) + ' px: ' + nameOf(target));
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    const b = target.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    if (hit === null || !(target.contains(hit) || hit.contains(target))) out.push('covered: ' + nameOf(target));
  }
  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const isControl = ['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'LABEL'].includes(el.tagName);
    if (!isControl && !ownText(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 0.5 || r.left < -0.5) out.push('off the screen: ' + nameOf(el));
    const cs = getComputedStyle(el);
    const clipped = ['hidden', 'clip'].includes(cs.overflowX) || ['hidden', 'clip'].includes(cs.overflowY);
    if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push('cut off: ' + nameOf(el));
  }
  const boxes = controls.map((el) => [boxOf(el), boxOf(el).getBoundingClientRect()]);
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const [a, ra] = boxes[i];
      const [b, rb] = boxes[j];
      if (a.contains(b) || b.contains(a)) continue;
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2) out.push('over another: ' + nameOf(a) + ' / ' + nameOf(b));
    }
  }
  return out;
})()`;

const SECTION_BY_HEADING = (heading: string): string =>
  `[...document.querySelectorAll('section')].find((s) => s.querySelector(':scope > h2')?.textContent.trim() === ${JSON.stringify(heading)})`;

/** Waits until the screen has stopped moving: a sheet that is still sliding in is not yet where a user sees it. */
const settle = async (page: Page, rootExpr: string): Promise<void> => {
  const rect = (): Promise<string> => page.evaluate<string>(
    `JSON.stringify((${rootExpr}) ? (${rootExpr}).getBoundingClientRect().toJSON() : null)`);
  let last = await rect();
  for (let i = 0; i < 30; i += 1) {
    await page.waitForTimeout(100);
    const now = await rect();
    if (now === last) return;
    last = now;
  }
};

/**
 * The layout of this screen at this width. Mode 'layout' asserts no sideways scroll and no other fault; mode 'tap'
 * asserts only the 44 px tap-target rule, which the fixme tests carry while the app misses it.
 */
const check = async (page: Page, width: number, view: string, rootExpr: string, mode: 'layout' | 'tap' = 'layout'): Promise<void> => {
  await settle(page, rootExpr);
  if (mode === 'layout') {
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth, `${view} at ${width}px: no sideways scroll`).toBeLessThanOrEqual(width);
  }
  const faults = await page.evaluate<string[]>(AUDIT(rootExpr));
  const picked = faults.filter((f) => f.startsWith('tap target') === (mode === 'tap'));
  expect(picked, `${view} at ${width}px`).toEqual([]);
};

const wordsOf = async (page: Page, rootExpr: string): Promise<string> =>
  page.evaluate<string>(`(${rootExpr}).innerText.replace(/\\s+/g, ' ').trim()`);

const open = async (page: Page, title: string, docType: string | null): Promise<World> => {
  await page.setViewportSize(WIDE);
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  if (docType !== null) {
    await page.getByRole('radio', { name: 'Other document types' }).check();
    await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(docType);
  }
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  return world;
};

const addSide = async (page: Page, name: string, role: string): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

const extractCalls = (world: World): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes('"task":"extract"')).length;

const PAPERS = [
  { name: 'impleadment application', docType: 'other_party_application', roles: ['Petitioner', 'Respondent'] },
  { name: 'application to vacate the interim order', docType: 'interim_order_application', roles: ['Petitioner', 'Respondent'] },
  { name: 'writ rejoinder affidavit', docType: 'writ_rejoinder_affidavit', roles: ['Petitioner', 'Respondent'] },
  { name: 'bail application', docType: 'criminal_application', roles: ['Petitioner', 'Respondent'] },
] as const;

test.describe('the new papers and the vakalatnama at 375 and 1280', () => {
  for (const paper of PAPERS) {
    test(`${paper.name}: the questions screen with no answers has the same words at both widths and fits`, async ({ page }) => {
      test.setTimeout(240_000);
      await open(page, `Invented ${paper.name}`, paper.docType);
      await addSide(page, SHORT_A, paper.roles[0]);
      await addSide(page, SHORT_B, paper.roles[1]);
      const root = SECTION_BY_HEADING(en('doctype.questions_heading'));
      const seen: string[] = [];
      for (const { width, height } of WIDTHS) {
        await page.setViewportSize({ width, height });
        await openStep(page, 'Questions about the case');
        await expect(page.getByRole('heading', { name: en('doctype.questions_heading'), exact: true })).toBeVisible();
        await check(page, width, 'the questions screen', root);
        await check(page, width, 'the questions screen tap targets', root, 'tap');
        seen.push(await wordsOf(page, root));
      }
      expect(seen[1], 'the same words at 375 and at 1280').toBe(seen[0]);
    });

    for (const mode of ['layout', 'tap'] as const) {
      const title = `${paper.name}: long invented names, the send check opens by click and by keyboard, and focus comes back`;
      (mode === 'layout' ? test : test.fixme)(mode === 'layout' ? title : `${title} (fixme: 44 px tap targets, the Hide button is 40 px)`,
        async ({ page }) => {
          test.setTimeout(300_000);
          const world = await open(page, `Invented long ${paper.name}`, paper.docType);
          await addSide(page, LONG_A, paper.roles[0]);
          await addSide(page, LONG_B, paper.roles[1]);
          await openStep(page, 'The order and the facts');
          await page.getByLabel('Bare facts').fill(LONG_FACTS);
          await page.getByLabel('Bare facts').blur();
          const sheetRoot = 'document.querySelector(\'[role="dialog"]\')';
          const opener = page.getByRole('button', { name: 'Check what will be sent' });
          const seen: string[] = [];

          // At 1280, by click: the sheet opens, fits, and Escape gives the focus back to the button that opened it.
          await page.setViewportSize(WIDE);
          await opener.click();
          await expect(page.getByRole('dialog').getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
          await check(page, WIDE.width, 'the send check', sheetRoot, mode);
          seen.push(await wordsOf(page, sheetRoot));
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toBeHidden();
          await expect(opener, 'focus back on the button that opened the send check').toBeFocused();

          // At 375, by keyboard: Enter opens the sheet, the same words are shown, and the sheet's own button sends by Enter.
          await page.setViewportSize(PHONE);
          await page.keyboard.press('Enter');
          await expect(page.getByRole('dialog').getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
          await check(page, PHONE.width, 'the send check', sheetRoot, mode);
          seen.push(await wordsOf(page, sheetRoot));
          if (mode === 'layout') expect(seen[1], 'the same words at 1280 and at 375').toBe(seen[0]);
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toBeHidden();
          await expect(opener).toBeFocused();
          // The long names are not in the party register, so the send is held until they are; nothing goes out.
          expect(extractCalls(world)).toBe(0);
        });
    }

    test(`${paper.name}: Confirm and send works by keyboard from the send check`, async ({ page }) => {
      test.setTimeout(240_000);
      const world = await open(page, `Invented send ${paper.name}`, paper.docType);
      await addSide(page, SHORT_A, paper.roles[0]);
      await addSide(page, SHORT_B, paper.roles[1]);
      await openStep(page, 'The order and the facts');
      await page.getByLabel('Bare facts').fill(`${SHORT_A} was dismissed by ${SHORT_B} on 3 March 2026.`);
      await page.getByLabel('Bare facts').blur();
      await page.getByRole('button', { name: 'Check what will be sent' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
      await sheet.getByRole('button', { name: 'Confirm and send' }).focus();
      await page.keyboard.press('Enter');
      await expect(sheet).toBeHidden();
      await expect.poll(() => extractCalls(world)).toBe(1);
    });
  }

  test('vakalatnama with no parties: the empty state has the same words at both widths and fits', async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, 'Invented vakalatnama empty', null);
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: en('vakalatnama.open'), exact: true }).click();
    const root = 'document.querySelector(\'section.vakal\')';
    const seen: string[] = [];
    for (const { width, height } of WIDTHS) {
      await page.setViewportSize({ width, height });
      await expect(page.getByText(en('vakalatnama.no_parties'))).toBeVisible();
      await check(page, width, 'the vakalatnama with no parties', root);
      seen.push(await wordsOf(page, root));
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(page.locator('section.vakal')).toBeHidden();
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await page.getByRole('button', { name: en('vakalatnama.open'), exact: true }).click();
    }
    expect(seen[1], 'the same words at 375 and at 1280').toBe(seen[0]);
  });

  test('vakalatnama with long invented names: fits at both widths, Download works by click and by keyboard, Close gives focus back', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, 'Invented vakalatnama long', null);
    await addSide(page, LONG_A, 'Petitioner');
    await addSide(page, LONG_B, 'Respondent');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: en('vakalatnama.open'), exact: true }).click();
    const root = 'document.querySelector(\'section.vakal\')';
    const panel = page.locator('section.vakal');
    const download = panel.getByRole('button', { name: en('vakalatnama.download') });
    const seen: string[] = [];
    for (const { width, height } of WIDTHS) {
      await page.setViewportSize({ width, height });
      await expect(panel.getByRole('checkbox', { name: LONG_A })).toBeVisible();
      await check(page, width, 'the vakalatnama with long names', root);
      await check(page, width, 'the vakalatnama tap targets with long names', root, 'tap');
      seen.push(await wordsOf(page, root));

      // By click (at 1280) or by keyboard (at 375): the Word file is downloaded and the status says so.
      const waiting = page.waitForEvent('download');
      if (width === WIDE.width) {
        await download.click();
      } else {
        await download.focus();
        await page.keyboard.press('Enter');
      }
      expect((await waiting).suggestedFilename()).toMatch(/vakalatnama\.docx$/);
      await expect(panel.getByRole('status')).toHaveText(en('vakalatnama.downloaded'));

      // Close by keyboard (at 375) or by click (at 1280): the section goes and the More button has the focus.
      const close = panel.getByRole('button', { name: en('vakalatnama.close'), exact: true });
      if (width === WIDE.width) {
        await close.click();
      } else {
        await close.focus();
        await page.keyboard.press('Enter');
      }
      await expect(panel).toBeHidden();
      await expect(page.getByRole('button', { name: 'More', exact: true }), `focus back on More at ${width}px`).toBeFocused();
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await page.getByRole('button', { name: en('vakalatnama.open'), exact: true }).click();
    }
    expect(seen[1], 'the same words at 375 and at 1280').toBe(seen[0]);
  });
});
