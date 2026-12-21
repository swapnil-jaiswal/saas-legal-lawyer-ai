// Phone check of the tracker at 375 px: rows stack as small cards with their labels, no sideways scroll, title
// buttons at least 44 px high, and document types and draft row short labels read in Hindi with the English term in
// brackets. Only the outside world is faked, through fixtures/flow.
import { expect, test } from '@playwright/test';
import { fakeWorld, signIn, showDrafts } from './fixtures/flow';

test('the tracker is cards on a phone and document types read in Hindi', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);

  for (const [title, docType] of [['Invented phone writ', undefined], ['Invented phone notice', 'notice_tpa_106']] as const) {
    // Once a draft exists the new-draft form folds behind "+ New draft" (design stage 3); it is opened when hidden.
    const titleBox = page.getByRole('textbox', { name: 'Case title' });
    // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
    await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
    await titleBox.fill(title);
    // Stage 6: the form offers Writ petition, Stay application only, and Other document types, which opens the picker.
    if (docType !== undefined) {
      await page.getByRole('radio', { name: 'Other document types' }).check();
      await page.getByRole('combobox', { name: 'Document type' }).selectOption(docType);
    }
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    // Stage 6: the new draft opens itself on the Brief; go back to the list and see its row there.
    await expect(page.getByRole('heading', { name: title, exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Back to drafts' }).click();
    await expect(page.getByRole('button', { name: title, exact: true }).first()).toBeVisible();
  }

  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  await expect(page.locator('table tbody tr')).toHaveCount(2);

  const layout = await page.evaluate<{
    headDisplay: string; cellDisplays: string[]; labels: string[]; buttonHeight: number; pageWidth: number;
    viewWidth: number; wrapOverflow: string;
  }>(`(() => {
    const table = document.querySelector('table');
    const head = table && table.querySelector('thead');
    const row = table && table.querySelector('tbody tr');
    const cells = row ? [...row.querySelectorAll('td')] : [];
    const button = row && row.querySelector('button');
    const labels = cells.map((cell) => getComputedStyle(cell, '::before').content);
    return {
      headDisplay: head ? getComputedStyle(head).display : '',
      cellDisplays: cells.map((cell) => getComputedStyle(cell).display),
      labels,
      buttonHeight: button ? button.getBoundingClientRect().height : 0,
      pageWidth: document.documentElement.scrollWidth,
      viewWidth: window.innerWidth,
      wrapOverflow: table && table.parentElement ? getComputedStyle(table.parentElement).overflowX : '',
    };
  })()`);
  expect(layout.headDisplay, 'column heads are folded into the cards').toBe('none');
  expect(layout.cellDisplays.every((display) => display === 'block'), 'cells stack').toBe(true);
  expect(layout.labels.length).toBe(7);
  expect(layout.labels.every((label) => /^"[\u0900-\u097F A-Za-z]+"$/.test(label)), 'every cell shows its label')
    .toBe(true);
  expect(layout.buttonHeight, 'the title button is a 44 px target').toBeGreaterThanOrEqual(44);
  expect(layout.pageWidth, 'no sideways scroll').toBeLessThanOrEqual(layout.viewWidth);
  expect(layout.wrapOverflow).not.toBe('auto');

  // Hindi: document type names in the tracker, and the short labels of the drafts list rows.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

  await page.getByRole('button', { name: 'मसौदे' }).click();
  const table = page.locator('table');
  await expect(table).toContainText('रिट याचिका (Writ petition)');
  await expect(table).toContainText('संपत्ति अंतरण अधिनियम की धारा 106 का नोटिस (Notice under section 106 of the Transfer of Property Act)');
  await page.getByRole('button', { name: 'सूची', exact: true }).click();
  await expect(page.getByText('रिट (Writ)').first()).toBeVisible();
  await expect(page.getByText('लीगल नोटिस (Legal)').first()).toBeVisible();
  const width = await page.evaluate<boolean>('document.documentElement.scrollWidth <= window.innerWidth');
  expect(width, 'no sideways scroll in Hindi either').toBe(true);
});
