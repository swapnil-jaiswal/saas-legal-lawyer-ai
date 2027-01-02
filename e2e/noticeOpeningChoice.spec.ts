// The notice opening question ("Your text already has ... Print Arzi's own lines too?") on a section 138 notice:
// the card under Draft asks once per opening part found in the typed body, keeps the typed words when the advocate
// chooses "Print Arzi's line too", prints the chosen lines, and keeps the choice across a reload. At a phone width
// the question fits, both buttons work, and the note in Check and download leads to the question. Only the outside
// world is faked (fixtures/flow.ts); the app, the gate and the .docx writer are the real ones. Invented data only.
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import {
  ACCOUNT_SUB, NAME_A, NAME_B, expectNoHorizontalScroll, fakeWorld, fillRequiredSections, openSettings, openStep,
  openTab, readDocxPart, showDrafts, signIn, signedInReady, wordText,
} from './fixtures/flow';

const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

const WIDTHS = [1280, 375] as const;
const TYPED_DATE = '4 May 2030';
const ARZI_DATE = 'Dated: 10 November 2026';
const BODY_LINE = 'The cheque was issued for an invented debt.';
const LAST_LINE = 'You are hereby called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.';

const occurrences = (text: string, needle: string): number => text.split(needle).length - 1;

const addSide = async (page: Page, name: string, role: string, address: string): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  const more = sheet.getByRole('button', { name: 'Address and other details' });
  if ((await more.getAttribute('aria-expanded')) === 'false') await more.click();
  await page.getByLabel('Address', { exact: true }).last().fill(address);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

/** Writes the typed body lines into the stored draft's notice_body section, as an advocate's own text. */
const seedBody = async (page: Page, title: string, paragraphs: readonly string[]): Promise<void> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title, paragraphs });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const done = await page.evaluate<boolean>(`(async ({ dbName, title, paragraphs }) => {
      const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open(dbName);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const readAll = () => new Promise((resolve, reject) => {
        const rt = db.transaction('drafts', 'readonly');
        const req = rt.objectStore('drafts').getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      let records = await readAll();
      if (records.every((r) => r.meta.title !== title)) { db.close(); return false; }
      // The app saves a moment after the last edit: wait until the stored record stops changing first.
      for (let settle = 0; settle < 6; settle += 1) {
        const before = JSON.stringify(records.find((r) => r.meta.title === title) ?? null);
        await new Promise((resolve) => setTimeout(resolve, 1300));
        records = await readAll();
        if (JSON.stringify(records.find((r) => r.meta.title === title) ?? null) === before) break;
      }
      const record = records.find((r) => r.meta.title === title);
      const body = { ...record.body };
      const sections = { ...(body.sections ?? {}) };
      sections.notice_body = { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
          paragraphs: paragraphs.map((text, at) => ({ id: 'typed-' + String(at + 1), text, factIds: [], basis: null })) }] };
      const tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').put({ ...record, body: { ...body, sections } }, record.meta.id);
      await new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
      return true;
    })(${args})`);
    if (done) return;
    await page.waitForTimeout(250);
  }
  throw new Error('the stored draft was not found');
};

/** Reloads the page, signs in again if asked and reopens the draft from Drafts. */
const reopen = async (page: Page, title: string): Promise<void> => {
  await page.reload();
  const gsi = page.getByRole('button', { name: 'Sign in with Google (test)' });
  const one = page.getByRole('button', { name: 'Continue with Google' });
  await expect(gsi.or(one).first()).toBeVisible({ timeout: 15_000 });
  if (await gsi.isVisible()) await gsi.click();
  else await one.click();
  await signedInReady(page);
  await showDrafts(page);
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tablist', { name: 'Workspace' })).toBeVisible({ timeout: 10_000 });
};

/** Creates a fresh section 138 notice, fills its sides, dates and required answers, then seeds the typed body. */
const setupNotice = async (page: Page, title: string, body: readonly string[]): Promise<void> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption('notice_ni_138');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await addSide(page, NAME_A, 'Sender', '1 Invented Chambers');
  await addSide(page, NAME_B, 'Addressee', '2 Invented Street');
  await openStep(page, en('stagesix_brief.step.court'));
  const more = page.getByRole('button', { name: en('doctype.more_details') });
  if ((await more.count()) > 0 && (await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await page.getByLabel(en('doctype.date.cheque_date'), { exact: true }).fill('2026-10-01');
  await page.getByLabel(en('doctype.date.presentation_date'), { exact: true }).fill('2026-10-20');
  await page.getByLabel(en('doctype.date.return_memo_date'), { exact: true }).fill('2026-10-22');
  await page.getByLabel(en('doctype.date.notice_date'), { exact: true }).fill('2026-11-10');
  await openStep(page, 'Questions about the case');
  await page.getByLabel('Filed under (section, order or rule, and the Act)', { exact: true })
    .fill('Section 138 of the Negotiable Instruments Act');
  await page.getByLabel('The amount of the cheque', { exact: true }).fill('125000');
  // The required sections get text (the body is replaced right after), with the case details and party particulars.
  await fillRequiredSections(page, title);
  await seedBody(page, title, body);
  await reopen(page, title);
  expect(world.escaped, 'no real network').toEqual([]);
};

/** Opens the Draft tab on the section cards and returns the Body of the notice card. */
const openNoticeCard = async (page: Page): Promise<Locator> => {
  await openTab(page, 'Draft');
  const edit = page.getByRole('button', { name: 'Edit sections', exact: true });
  if (await edit.isVisible()) await edit.click();
  const card = page.getByRole('region', { name: en('sections.title.body_of_the_notice'), exact: true });
  await expect(card).toBeVisible();
  return card;
};

/** The stored notice opening choice straight from the account's IndexedDB. */
const storedChoice = (page: Page, title: string): Promise<string | null> => {
  const args = JSON.stringify({ dbName: `arzi-${ACCOUNT_SUB}`, title });
  return page.evaluate<string | null>(`(async ({ dbName, title }) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const records = await new Promise((resolve, reject) => {
      const rt = db.transaction('drafts', 'readonly');
      const req = rt.objectStore('drafts').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const record = records.find((r) => r.meta.title === title);
    const value = record && record.body && record.body.docAnswers ? record.body.docAnswers.notice_opening_print : undefined;
    return typeof value === 'string' ? value : null;
  })(${args})`);
};

/** Downloads the Word file from Check and download (the plain button, or the deliberate anyway path) and reads it. */
const downloadText = async (page: Page): Promise<string> => {
  const plain = page.getByRole('button', { name: 'Download Word file', exact: true });
  const anyway = page.getByRole('button', { name: en('export_panel.download_anyway'), exact: true });
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
    if ((await plain.count()) > 0 && await plain.isEnabled()) {
      await plain.click();
      return;
    }
    await anyway.click();
    const ask = page.getByRole('region', { name: en('export_panel.download_anyway_ask') });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: en('export_panel.download_anyway_yes') }).click();
  })()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  return wordText(xml ?? '');
};

for (const width of WIDTHS) {
  test.describe(`notice opening question at ${String(width)}px`, () => {
    test.use({ viewport: { width, height: width === 375 ? 860 : 900 } });

    test('a body with no opening asks nothing', async ({ page }) => {
      const title = `Invented plain notice ${String(width)}`;
      await setupNotice(page, title, [BODY_LINE, LAST_LINE]);
      const card = await openNoticeCard(page);
      await expect(card).toContainText(BODY_LINE);
      await expect(card.locator('#notice-opening-question')).toHaveCount(0);
      await expect(page.getByText(/Your text already has/)).toHaveCount(0);
    });

    test('a cheque notice waits for one tick beside its text, which ends with any change', async ({ page }) => {
      const title = `Invented balance notice ${String(width)}`;
      const demand = 'You are hereby called upon to pay Rs. 1,00,000 within 15 days of receipt of this notice.';
      const one = '1,25,000 (Rupees one lakh twenty five thousand only)';
      const other = en('export_panel.message.cheque_demand_other', { cheque: '1,25,000', other: '1,00,000' });
      await setupNotice(page, title, [BODY_LINE, demand]);
      await openTab(page, 'Export');
      const stop = (cheque: string) => page.getByText(en('export_panel.message.cheque_demand_stop', { cheque }));
      await expect(stop(one).first()).toBeVisible();
      await expect(stop(one).first()).toContainText(other);
      await expectNoHorizontalScroll(page, width, 'cheque stop on Export');
      await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeDisabled();
      // The stop leads to the notice text, where the tick stands.
      await page.getByRole('button', { name: /^Repair in Draft/ }).first().click();
      await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
      const card = await openNoticeCard(page);
      await expect(card.getByText(`${other} ${en('sections.cheque_sum.question', { cheque: one })}`, { exact: true })).toBeVisible();
      const tick = card.getByRole('checkbox', { name: en('sections.cheque_sum.yes'), exact: true });
      await expect(tick).toHaveCount(1);
      await expect(tick).not.toBeChecked();
      await tick.click();
      await expect(tick).toBeChecked();
      await expectNoHorizontalScroll(page, width, 'cheque tick on Draft');
      if (process.env.SHOTS !== undefined) await card.screenshot({ path: `${process.env.SHOTS}/tick-${String(width)}.png` });
      await openTab(page, 'Export');
      await expect(stop(one)).toHaveCount(0);
      // The different sum stays named after the tick.
      await expect(page.getByText(en('export_panel.message.cheque_demand_confirmed', { cheque: one })).first()).toContainText(other);
      expect(await downloadText(page)).toContain('1,00,000');
      // Opened again, the tick is still there. Taken back, the download stops again.
      await reopen(page, title);
      await openNoticeCard(page);
      await expect(tick).toBeChecked();
      await tick.click();
      await expect(tick).not.toBeChecked();
      await openTab(page, 'Export');
      await expect(stop(one).first()).toBeVisible();
      await openNoticeCard(page);
      await tick.click();
      // Another cheque amount ends it.
      await openTab(page, 'Brief');
      await openStep(page, 'Questions about the case');
      await page.getByLabel('The amount of the cheque', { exact: true }).fill('150000');
      await openTab(page, 'Export');
      await expect(stop('1,50,000 (Rupees one lakh fifty thousand only)').first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Download Word file', exact: true })).toBeDisabled();
      // The old amount coming back does not bring the old tick back.
      await openTab(page, 'Brief');
      await openStep(page, 'Questions about the case');
      await page.getByLabel('The amount of the cheque', { exact: true }).fill('125000');
      await openTab(page, 'Export');
      await expect(stop(one).first()).toBeVisible();
      await openNoticeCard(page);
      await expect(tick).not.toBeChecked();
    });

    test('a demand of exactly the cheque amount waits for the same tick, with no other sum named', async ({ page }) => {
      await setupNotice(page, `Invented exact notice ${String(width)}`, [BODY_LINE,
        'You are hereby called upon to pay Rs. 1,25,000/- within 15 days of receipt of this notice.']);
      const card = await openNoticeCard(page);
      await expect(card.getByText(en('sections.cheque_sum.question', { cheque: '1,25,000 (Rupees one lakh twenty five thousand only)' }), { exact: true })).toBeVisible();
      await card.getByRole('checkbox', { name: en('sections.cheque_sum.yes'), exact: true }).click();
      await openTab(page, 'Export');
      expect(await downloadText(page)).toContain('1,25,000/-');
    });

    test('a typed date line asks once, keeps mine only and prints both when chosen',
      async ({ page }) => {
        const title = `Invented dated notice ${String(width)}`;
        await setupNotice(page, title, [TYPED_DATE, BODY_LINE, LAST_LINE]);
        const card = await openNoticeCard(page);
        // Every new cheque notice waits for its one tick before the download.
        await card.getByRole('checkbox', { name: en('sections.cheque_sum.yes'), exact: true }).click();
        const question = card.locator('#notice-opening-question');
        const row = question.locator('..');
        const asked = en('sections.notice_opening.question', { parts: en('sections.notice_opening.part.date') });
        const keep = en('sections.notice_opening.keep');
        const print = en('sections.notice_opening.print');
        await expect(question).toBeVisible();
        await expect(row.getByText(asked, { exact: true })).toHaveCount(1);
        await expect(question.getByRole('radio', { name: keep })).toBeChecked();
        await expect(question.getByRole('radio', { name: print })).not.toBeChecked();
        await expect(card).toContainText(BODY_LINE);

        // Keep mine only: the printed notice has the typed date once and no Arzi date line.
        await openTab(page, 'Export');
        const kept = await downloadText(page);
        expect(occurrences(kept, TYPED_DATE)).toBe(1);
        expect(occurrences(kept, ARZI_DATE)).toBe(0);
        expect(kept).toContain(BODY_LINE);
        expect(kept).toContain(LAST_LINE);

        // Print Arzi's line too: both date lines print once, Arzi's first, the typed words unchanged.
        await openTab(page, 'Draft');
        const printRadio = question.getByRole('radio', { name: print });
        await printRadio.click();
        await expect(printRadio).toBeChecked();
        await expect.poll(() => storedChoice(page, title)).toBe('date');
        await openTab(page, 'Export');
        const both = await downloadText(page);
        expect(occurrences(both, ARZI_DATE)).toBe(1);
        expect(occurrences(both, TYPED_DATE)).toBe(1);
        expect(both.indexOf(ARZI_DATE)).toBeLessThan(both.indexOf(TYPED_DATE));
        expect(both).toContain(BODY_LINE);
        expect(both).toContain(LAST_LINE);
      });

    test('the choice for a typed date line is kept after a reload and can be taken back',
      async ({ page }) => {
        const title = `Invented kept notice ${String(width)}`;
        await setupNotice(page, title, [TYPED_DATE, BODY_LINE, LAST_LINE]);
        const card = await openNoticeCard(page);
        // Every new cheque notice waits for its one tick before the download.
        await card.getByRole('checkbox', { name: en('sections.cheque_sum.yes'), exact: true }).click();
        const keep = en('sections.notice_opening.keep');
        const print = en('sections.notice_opening.print');
        const printRadio = card.locator('#notice-opening-question').getByRole('radio', { name: print });
        await printRadio.click();
        await expect(printRadio).toBeChecked();
        await expect.poll(() => storedChoice(page, title)).toBe('date');

        // After the autosave and a reload the choice is still Print Arzi's line too.
        await reopen(page, title);
        const again = await openNoticeCard(page);
        const questionAgain = again.locator('#notice-opening-question');
        await expect(questionAgain.getByRole('radio', { name: print })).toBeChecked();

        // Choose Keep mine only again: only the typed date prints.
        await questionAgain.getByRole('radio', { name: keep }).click();
        await expect(questionAgain.getByRole('radio', { name: keep })).toBeChecked();
        await expect.poll(() => storedChoice(page, title)).toBeNull();
        await openTab(page, 'Export');
        const mineOnly = await downloadText(page);
        expect(occurrences(mineOnly, TYPED_DATE)).toBe(1);
        expect(occurrences(mineOnly, ARZI_DATE)).toBe(0);

        if (width === 375) {
          // The note about the notice opening in Check and download leads to the question.
          const fold = page.getByRole('button', { name: en('export_panel.fold_notes_one'), exact: true });
          if ((await fold.count()) > 0 && (await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
          const notes = page.getByRole('list', { name: 'Notes', exact: true });
          const row = notes.getByRole('listitem')
            .filter({ hasText: en('notes_before_download.kind.notice_opening_printed.date') });
          await expect(row).toHaveCount(1);
          await row.getByRole('button', { name: /^Edit / }).click();
          await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
          const led = page.locator('#notice-opening-question');
          await expect(led).toBeVisible();
          const inView = await page.evaluate<boolean>(
            '(() => { const el = document.getElementById("notice-opening-question"); if (el === null) return false; const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth; })()');
          expect(inView, 'the question is in view').toBe(true);
          expect(await page.evaluate<boolean>(
            '(() => { const a = document.activeElement; return a !== null && a.closest("#notice-opening-question") !== null; })()'),
          'the keyboard is on the question').toBe(true);
          await expectNoHorizontalScroll(page, 375, 'notice opening question on Draft');
        }
      });

    test('a greeting line asks for the greeting and keeps mine only by default', async ({ page }) => {
      const title = `Invented greeted notice ${String(width)}`;
      await setupNotice(page, title, ['Dear Sir,', BODY_LINE, LAST_LINE]);
      const card = await openNoticeCard(page);
      const question = card.locator('#notice-opening-question');
      const row = question.locator('..');
      const asked = en('sections.notice_opening.question', { parts: en('sections.notice_opening.part.greeting') });
      await expect(question).toBeVisible();
      await expect(row.getByText(asked, { exact: true })).toHaveCount(1);
      await expect(question.getByRole('radio', { name: en('sections.notice_opening.keep') })).toBeChecked();
      await expect(question.getByRole('radio', { name: en('sections.notice_opening.print') })).not.toBeChecked();
      await expect(card).toContainText('Dear Sir,');
      if (width === 375) await expectNoHorizontalScroll(page, 375, 'greeting question');
    });

    test('with the interface in Hindi a date line asks in Hindi only', async ({ page }) => {
      const title = `Invented hindi notice ${String(width)}`;
      await setupNotice(page, title, [TYPED_DATE, BODY_LINE, LAST_LINE]);
      await openSettings(page);
      await page.getByRole('radiogroup').first().getByRole('radio', { name: hi('settings.lang.hi') }).check();
      await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
      const menu = page.getByRole('button', { name: hi('frame.layout.menu') });
      if (await menu.isVisible()) await menu.click();
      await page.getByRole('navigation', { name: hi('workspace.nav.main') })
        .getByRole('button', { name: hi('nav.drafts'), exact: true }).click();
      await page.getByRole('button', { name: title }).click();
      const draftTab = page.getByRole('tab', { name: hi('workspace.tab.sections'), exact: true });
      await draftTab.click();
      await expect(draftTab).toHaveAttribute('aria-selected', 'true');
      const edit = page.getByRole('button', { name: hi('stagesix_paper.view_edit'), exact: true });
      if (await edit.isVisible()) await edit.click();
      const card = page.getByRole('region', { name: hi('sections.title.body_of_the_notice'), exact: true });
      await expect(card).toBeVisible();
      const question = card.locator('#notice-opening-question');
      const row = question.locator('..');
      const asked = hi('sections.notice_opening.question', { parts: hi('sections.notice_opening.part.date') });
      await expect(question).toBeVisible();
      await expect(row.getByText(asked, { exact: true })).toHaveCount(1);
      await expect(question.getByRole('radio', { name: hi('sections.notice_opening.keep') })).toBeChecked();
      await expect(question.getByRole('radio', { name: hi('sections.notice_opening.print') })).toBeVisible();
      expect(await row.innerText(), 'the question speaks Hindi only').not.toMatch(/[A-Za-z]/);
      if (width === 375) await expectNoHorizontalScroll(page, 375, 'Hindi notice question');
    });
  });
}
