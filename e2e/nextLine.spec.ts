// End-to-end: the one line "what to do next" under the draft's title, on every stage, at 390 px and 1280 px,
// for a whole petition, a notice and an application. The line is the ONLY next button on the screen: the rail and
// the folds keep the steps reachable, and no foot "Next: ..." / "Continue to ..." button is drawn.
//
// Every name, date and fact is invented; only the world outside the browser is faked (fixtures/flow.ts).
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { BARE_FACTS, fakeWorld, NAME_A, NAME_B, openSettings, openStep, openTab, signIn, showDrafts,
  type World } from './fixtures/flow';

type Role = 'Petitioner' | 'Respondent' | 'Sender' | 'Addressee' | 'Applicant' | 'Opposite party';

const TYPES: readonly { id: string; name: string; radio: string; roles: readonly [Role, Role] }[] = [
  { id: 'petition', name: 'petition', radio: 'Writ petition', roles: ['Petitioner', 'Respondent'] },
  { id: 'notice_tpa_106', name: 'notice', radio: 'Other document types', roles: ['Sender', 'Addressee'] },
  { id: 'misc_application', name: 'application', radio: 'Other document types', roles: ['Applicant', 'Opposite party'] },
];

const openDraftOfType = async (page: Page, title: string, type: (typeof TYPES)[number]): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: type.radio, exact: true }).check();
  if (type.radio === 'Other document types') {
    await page.getByLabel('Document type', { exact: true }).selectOption(type.id);
  }
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
};

const openCards = async (page: Page): Promise<void> => {
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
};

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** The line is the only next button: one primary button in the line, and no foot Next/Continue button anywhere. */
const expectOneNext = async (page: Page, place: string, text: string | RegExp, button?: string | RegExp): Promise<void> => {
  const line = page.locator('.next-line');
  await expect(line).toHaveAttribute('data-next-place', place);
  await expect(line.locator('.next-line__text')).toContainText(text);
  if (button !== undefined) await expect(line.locator('.next-line__go')).toHaveText(button);
  await expect(page.locator('.entry-steps__foot').getByRole('button', { name: /^(Next|Continue)/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Next:|Continue to )/ })).toHaveCount(0);
};

const confirmFacts = async (page: Page, world: World): Promise<void> => {
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Brief');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
};

// The verification-by-rule switch (VITE_VERIFICATION_RULE) writes a petition's verification without the AI.
const BY_RULE = process.env.VITE_VERIFICATION_RULE === 'on';

for (const width of [390, 1280] as const) {
  for (const type of TYPES) {
    test(`the next line names the true next step through a whole ${type.name} at ${width}px`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height: 844 });
      const world = await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openDraftOfType(page, `Invented line ${type.name} ${width}`, type);

      // Brief, first visit: start with the order, notice or papers the case is about.
      await expectOneNext(page, 'order', 'Start with the order, notice or papers your case is about.',
        'Start your first draft');

      // Facts typed, no party yet: both sides first, so names are hidden before anything is sent.
      await openStep(page, 'The order and the facts');
      await page.getByLabel('Bare facts').fill(BARE_FACTS);
      await expectOneNext(page, 'parties', 'Add both sides first, so that their names are hidden before anything is sent.',
        'Add parties');
      await page.locator('.next-line__go').click();
      await expect(page.getByRole('heading', { name: /Parties/ }).first()).toBeVisible();

      // Both sides named (the release asks each found name's role in place): the line asks to check what the AI will
      // receive, and its button opens the sheet.
      for (const [name, role] of [[NAME_A, type.roles[0]], [NAME_B, type.roles[1]]] as const) {
        await page.getByRole('group', { name: `Role of ${name}` }).getByRole('button', { name: role, exact: true }).click();
      }
      await expectOneNext(page, 'send', 'Check exactly what the AI will receive, including any names still visible.',
        'Check what will be sent');
      await page.locator('.next-line__go').click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
      await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
      await expect(sheet).toBeHidden();
      await confirmFacts(page, world);

      // Nothing drafted yet: still check before sending, now with the review button.
      await openTab(page, 'Brief');
      await expectOneNext(page, 'send', 'Check exactly what the AI will receive, including any names still visible.',
        'Review before sending');

      // Draft stage: draft the first section, then the line asks to read it and approve it.
      await openTab(page, 'Draft');
      await openCards(page);
      await page.getByRole('button', { name: 'Draft this section' }).first().click();
      await page.getByRole('button', { name: 'Confirm and send' }).first().click();
      await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
      await expectOneNext(page, 'review', 'Read this section, then approve it or ask for changes.', 'Read and approve');
      await expect(page.locator('.next-line .btn-primary')).toHaveCount(1);

      // Approve that section, then follow the line's own button through the rest of the paper: the basis of a sworn
      // paragraph, a further section (where judgments are asked for first, the quieter "Draft without judgments"
      // beside the button), and a section's read-and-approve. At every stop the line names that true step, its
      // place is the one the state gives, and no foot Next button is drawn. The walk ends on the download step.
      await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
      const afterApprove = page.locator('.next-line');
      const draftPanel = page.locator('#panel-draft');
      const steps: string[] = [];
      for (let stop = 0; stop < 40; stop += 1) {
        const place = (await afterApprove.getAttribute('data-next-place')) ?? '';
        const keyOf = async (): Promise<string> =>
          `${await afterApprove.getAttribute('data-next-place')}:${await afterApprove.getAttribute('data-next-focus')}`;
        const was = await keyOf();
        steps.push(place);
        if (place === 'download') break;
        // Each press is followed by the line settling on the step after it before the next stop is read.
        const moved = async (): Promise<void> => {
          await expect.poll(keyOf, { message: `the line moves on from ${was}` }).not.toBe(was);
        };
        if (place === 'review') {
          await expect(afterApprove.locator('.next-line__text'))
            .toContainText(/Read this section, then approve it|sections? (is|are) not approved/);
          await afterApprove.locator('.next-line__go').click();
          const approve = draftPanel.getByRole('button', { name: 'Approve', exact: true }).first();
          await expect(approve).toBeVisible();
          await approve.click();
          await expect(draftPanel.getByRole('button', { name: 'Approved', exact: true }).first()).toBeVisible();
          await moved();
          continue;
        }
        if (place === 'basis') {
          await expectOneNext(page, 'basis', /^Choose how the deponent knows each paragraph/,
            'Choose the basis');
          await afterApprove.locator('.next-line__go').click();
          await openCards(page);
          const selects = draftPanel.getByRole('combobox', { name: 'Basis of verification' });
          await expect(selects.first()).toBeVisible();
          const count = await selects.count();
          for (let i = 0; i < count; i += 1) {
            if ((await selects.nth(i).inputValue()) === '') {
              await selects.nth(i).selectOption({ label: 'Personal knowledge' });
            }
          }
          await moved();
          continue;
        }
        if (place === 'authorities') {
          await expectOneNext(page, 'authorities', /^Next: (add the judgments|mark the passage)/,
            /^(Go to Authorities|Open judgment)$/);
          const before = modelCalls(world, 'draft_section');
          await afterApprove.locator('.next-line__alt').click();
          await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
          await page.getByRole('button', { name: 'Confirm and send' }).first().click();
          await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
          await moved();
          continue;
        }
        if (place === 'section') {
          await expectOneNext(page, 'section', /^Next: draft the /, /^Draft the /);
          // The line names the section; its own card's button is the one pressed (an approved card keeps a button of
          // its own that would draft it again).
          const name = (await afterApprove.locator('.next-line__text').innerText()).replace(/^Next: draft the /, '');
          const before = modelCalls(world, 'draft_section');
          await afterApprove.locator('.next-line__go').click();
          const start = page.getByRole('button', { name: `Draft this section ${name}`, exact: true });
          await expect(start).toBeVisible();
          await start.click();
          if (BY_RULE && name === 'Verification') {
            // With verification by rule the clause is written on the card at once: no preview opens and nothing is sent.
            await expect(draftPanel.getByRole('region', { name: 'Verification' })
              .getByText(/^I, the deponent above named, do hereby verify/)).toBeVisible();
            await expect(page.getByRole('region', { name: 'What will be sent' })).toHaveCount(0);
            expect(modelCalls(world, 'draft_section'), 'a verification by rule sends nothing').toBe(before);
            await moved();
            continue;
          }
          await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
          await page.getByRole('button', { name: 'Confirm and send' }).first().click();
          await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
          await moved();
          continue;
        }
        throw new Error(`unexpected next-line place at stop ${stop}: ${place} (steps: ${steps.join(' > ')})`);
      }
      expect(steps[steps.length - 1], `the walk ends on the download step: ${steps.join(' > ')}`).toBe('download');

      // The download step is the real one: its line says what stops the file (a notice has no filed-under answer, so
      // its download stays blocked) and its button opens Check. Nothing on the panel competes with the line.
      const downloadText = await afterApprove.locator('.next-line__text').innerText();
      expect(downloadText).toMatch(/^Next: (fix \d+ things? that stops? the download|download the Word file)/);
      await afterApprove.locator('.next-line__go').click();
      await expect(page.getByRole('tab', { name: 'Check and download', exact: true })).toHaveAttribute('aria-selected', 'true');
      const download = page.getByRole('button', { name: 'Download Word file', exact: true });
      const anyway = page.getByRole('button', { name: 'Download anyway', exact: true });
      if (/^Next: fix /.test(downloadText)) {
        await expect(download).toBeDisabled();
        // On Check a download step carries no button in the line: the panel's own Download is the one filled button,
        // and it stays off until the blockers are cleared.
        await expect(page.locator('.next-line__go')).toHaveCount(0);
        await expect(download).toHaveClass(/btn-primary/);
      } else {
        // A ready paper shows the plain download; open points on a released paper show "Download anyway".
        await expect(download.or(anyway)).toBeEnabled();
      }
      await expect(page.locator('.next-line')).toHaveAttribute('data-next-place', 'download');
      await expect(page.locator('.next-line__text')).toContainText(downloadText);
    });
  }
}

// ---- before the first send, with a fact brought back and none confirmed yet --------------------------------

const CONFIRM_LINE = {
  en: { line: 'Confirm at least one fact in the "Check facts and dates" step.', button: 'Check facts and dates' },
  hi: { line: 'कम से कम एक तथ्य की पुष्टि "तथ्य और तारीखें जाँचें" चरण में करें।', button: 'तथ्य और तारीखें जाँचें' },
} as const;

const switchDraftToHindi = async (page: Page, title: string): Promise<void> => {
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: translate('hi', 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: translate('hi', 'workspace.nav.main') })
    .getByRole('button', { name: translate('hi', 'nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: translate('hi', 'workspace.tab.entry'), exact: true }))
    .toHaveAttribute('aria-selected', 'true');
};

const focusInside = (page: Page, id: string): Promise<boolean> =>
  page.evaluate<boolean>(`((id) => {
    const root = document.getElementById(id);
    const active = document.activeElement;
    return root !== null && active !== null && (active === root || root.contains(active));
  })(${JSON.stringify(id)})`);

const focusOnRoleButton = (page: Page, role: string): Promise<boolean> =>
  page.evaluate<boolean>(`((role) => {
    const button = document.querySelector('[data-party-role="' + role + '"]');
    return button !== null && document.activeElement === button;
  })(${JSON.stringify(role)})`);

for (const width of [390, 1280] as const) {
  for (const lang of ['en', 'hi'] as const) {
    test(`before the first send the line asks for a confirmed fact at ${width}px in ${lang}`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height: 844 });
      const world = await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      const title = `Invented next fact line ${width} ${lang}`;
      await openDraftOfType(page, title, TYPES[0]!);

      await openStep(page, 'The order and the facts');
      await page.getByLabel('Bare facts').fill(BARE_FACTS);
      await expectOneNext(page, 'parties', 'Add both sides first, so that their names are hidden before anything is sent.',
        'Add parties');
      await page.locator('.next-line__go').click();
      await expect(page.getByRole('heading', { name: /Parties/ }).first()).toBeVisible();
      for (const [name, role] of [[NAME_A, 'Petitioner'], [NAME_B, 'Respondent']] as const) {
        await page.getByRole('group', { name: `Role of ${name}` }).getByRole('button', { name: role, exact: true }).click();
      }
      await expectOneNext(page, 'send', 'Check exactly what the AI will receive, including any names still visible.',
        'Check what will be sent');
      await page.locator('.next-line__go').click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
      await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
      await expect(sheet).toBeHidden();
      await expect.poll(() => modelCalls(world, 'extract')).toBe(1);

      if (lang === 'hi') await switchDraftToHindi(page, title);
      await expectOneNext(page, 'facts', CONFIRM_LINE[lang].line, CONFIRM_LINE[lang].button);
      await page.locator('.next-line__go').click();
      const factsName = lang === 'en' ? 'Check facts and dates' : translate('hi', 'polish_entry.step.facts');
      await expect(page.getByRole('heading', { name: new RegExp(`^\\s*${factsName}`) }).first()).toBeVisible();
      await expect.poll(() => focusInside(page, 'step-facts')).toBe(true);
    });

    test(`the Parties next-line button moves the focus to its target at ${width}px in ${lang}`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height: 844 });
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      const title = `Invented next parties focus ${width} ${lang}`;
      await openDraftOfType(page, title, TYPES[0]!);

      await openStep(page, 'The order and the facts');
      await page.getByLabel('Bare facts').fill(BARE_FACTS);
      await expectOneNext(page, 'parties', 'Add both sides first, so that their names are hidden before anything is sent.',
        'Add parties');
      await page.locator('.next-line__go').click();
      await expect(page.getByRole('heading', { name: /Parties/ }).first()).toBeVisible();
      await page.getByRole('group', { name: `Role of ${NAME_A}` }).getByRole('button', { name: 'Petitioner', exact: true }).click();
      await expect(page.locator('.next-line')).toHaveAttribute('data-next-place', 'parties');

      if (lang === 'hi') {
        await switchDraftToHindi(page, title);
      } else {
        await expectOneNext(page, 'parties', 'Only one side added. The cause title needs both.', 'Add Respondent');
      }
      await page.locator('.next-line__go').click();
      await expect.poll(() => focusOnRoleButton(page, 'respondent')).toBe(true);
    });
  }
}

// At 200% text both bars grow; the navigation must still stand above the next-line bar and the page's scroll padding
// must clear both, so no tapped or focused control lands under either.
test('at 200% text the phone navigation and scroll padding clear the next-line bar at 390px', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openDraftOfType(page, 'Invented large text line', TYPES[0]!);
  await expect(page.locator('.next-line')).toBeVisible();
  await page.evaluate(`(() => {
    const all = Array.from(document.querySelectorAll('*'));
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
  })()`);
  await page.waitForFunction(`(() => {
    const nav = document.querySelector('.app-layout__nav');
    const line = document.querySelector('.next-line');
    if (nav === null || line === null) return false;
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom);
    return padding >= nav.getBoundingClientRect().height + line.getBoundingClientRect().height - 1;
  })()`, undefined, { timeout: 3000 });
  const measured = await page.evaluate<{ lineTop: number; lineBottom: number;
    navTop: number; navBottom: number; navHeight: number; scrollPadding: number }>(`(() => {
    const nav = document.querySelector('.app-layout__nav').getBoundingClientRect();
    const line = document.querySelector('.next-line').getBoundingClientRect();
    return {
      lineTop: line.top, lineBottom: line.bottom, navTop: nav.top, navBottom: nav.bottom, navHeight: nav.height,
      scrollPadding: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom),
    };
  })()`);
  expect(measured.navHeight, 'large text makes the bar taller than its old 57 px').toBeGreaterThan(57);
  expect(measured.navBottom, 'navigation stands above the next-line bar').toBeLessThanOrEqual(measured.lineTop + 0.5);
  expect(measured.scrollPadding, 'scroll padding clears both bars')
    .toBeGreaterThanOrEqual(measured.lineBottom - measured.navTop - 1);
});
