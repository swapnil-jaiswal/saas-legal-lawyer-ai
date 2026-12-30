// The tracker screen on a phone, looked at more closely (look only, no product change): the tracker table as cards
// and the week view, at 360, 375 and 412 px wide and at 200 per cent text on 375 px.
//
// On every screen this file measures the page as it stands:
//   1. no sideways scroll: the page is no wider than the phone;
//   2. nothing cut off or overlapping: no text is hidden by a clip box, every element stays inside the viewport, two
//      pieces of text never cover each other, and no control is covered by another element;
//   3. every button is at least 44 px high, and every control is a 44 x 44 px target counting the free space around
//      it, the rule of e2e/phone.spec.ts;
//   4. a long English or Hindi case title wraps inside its card (two lines or more, nothing spilling past the card);
//   5. the week view can be worked with the keyboard alone.
//
// Only the outside world is faked, through fixtures/flow. The day is fixed at Sunday 13 December 2026, so the week
// is always Monday 7 to Sunday 13 December 2026: the overdue draft sits ahead of the week, the long English title
// on Wednesday 9 and the long Hindi title on Friday 11.
//
// Three checks that were kept as test.fail until the repairs landed: see the notes beside each at the bottom.
import { expect, test, type Page } from '@playwright/test';
import { fakeWorld, signIn, showDrafts } from './fixtures/flow';

const SIZES = [
  { width: 360, height: 740, label: '360x740' },
  { width: 375, height: 812, label: '375x812' },
  { width: 412, height: 915, label: '412x915' },
] as const;

const MIN_TARGET = 44;
const TODAY = 'Sun 13 Dec 2026';

// ---- invented case titles and notes --------------------------------------------------------------------------

/** 120 characters: whole words, then one run of 40 or more letters with no space to break at. */
const LONG_TITLE_HEAD = (() => {
  const words = 'Invented petition challenging the impugned order and asking for a stay of its operation till the'
    .trim().split(' ');
  let head = '';
  for (const word of words) {
    const next = head === '' ? word : `${head} ${word}`;
    if (next.length > 79) break;
    head = next;
  }
  return head;
})();
const LONG_EN_TITLE = `${LONG_TITLE_HEAD} ${'X'.repeat(120 - LONG_TITLE_HEAD.length - 1)}`;

/** A long Hindi case title: a run of words, then one made-up word of over forty letters with no space in it. */
const HINDI_NAME = ['श्रीमती', 'रुक्मिणी', 'देवी', 'पत्नी', 'स्वर्गीय', 'रामनाथ', 'प्रसाद', 'श्रीवास्तव'].join(' ');
const HINDI_UNBROKEN = 'रिटयाचिकाअतिलंबाशब्दावलीसंख्याअंकितप्रतिवादीविरुद्ध';
const LONG_HI_TITLE = `${HINDI_NAME} की ${HINDI_UNBROKEN}`;

const LONG_NOTE = `Invented order note ${'Z'.repeat(70)}`;
const OVERDUE_TITLE = 'Invented overdue writ';
const UNDATED_TITLE = 'Invented undated writ';

interface SeedDraft {
  title: string;
  docType: string;
  due: string;
  urgent?: boolean;
  note?: string;
}

/** Four drafts: the long English title due Wednesday, the long Hindi title due Friday, one overdue, one undated. */
const FOUR: SeedDraft[] = [
  { title: LONG_EN_TITLE, docType: 'petition', due: '2026-12-09', urgent: true, note: LONG_NOTE },
  { title: LONG_HI_TITLE, docType: 'notice_tpa_106', due: '2026-12-11', note: LONG_NOTE },
  { title: OVERDUE_TITLE, docType: 'petition', due: '2026-12-02' },
  { title: UNDATED_TITLE, docType: 'petition', due: '' },
];

// ---- the measurements, taken in the page ---------------------------------------------------------------------

interface Audit {
  /** document.documentElement.scrollWidth. */
  scrollWidth: number;
  /** window.innerWidth. */
  viewWidth: number;
  /** Text a clip box hides: the element and what it holds. */
  cut: string[];
  /** Controls another element answers for at their centre. */
  covered: string[];
  /** Controls under 44 x 44 px even counting the free space around them. */
  small: string[];
  /** Visible elements reaching outside the left or right edge of the phone. */
  off: string[];
  /** Two pieces of text whose boxes overlap, neither inside the other. */
  overlaps: string[];
  /** Every visible button, link and [role=button], with its own box. */
  buttons: { name: string; width: number; height: number }[];
}

/**
 * The rules measured on the page as it stands. Browser code is a string: the e2e programme has no DOM types
 * (tsconfig.json), as in the other specs. The clip, cover and target rules are those of e2e/phone.spec.ts, kept
 * the same so a phone rule means one thing in this repository.
 */
const audit = (page: Page): Promise<Audit> => page.evaluate<Audit>(`(() => {
  const MIN = ${MIN_TARGET};
  const CONTROLS = 'button, a[href], input, select, textarea, [role="button"], [role="tab"]';
  const squeeze = (text) => (text || '').replace(/\\s+/g, ' ').trim().slice(0, 40);
  const desc = (el) => {
    const label = el.getAttribute('aria-label') || el.textContent || el.getAttribute('value') || '';
    const kind = el.tagName.toLowerCase() + (el.id === '' ? '' : '#' + el.id);
    const text = squeeze(label);
    return text === '' ? kind : kind + ' "' + text + '"';
  };
  const shown = (el) => {
    if (el.closest('[hidden]') !== null) return false;
    // Text kept only for a screen reader (the one live region, for instance) is hidden on purpose, not cut off.
    if (el.closest('.visually-hidden') !== null) return false;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false;
    const box = el.getBoundingClientRect();
    return box.width >= 1 && box.height >= 1;
  };

  const cut = [];
  const covered = [];
  const small = [];
  const off = [];
  const vw = window.innerWidth;

  // 2a. A clip box that hides text. A scroll box (auto or scroll) is not a clip, and a text field is not either.
  for (const el of document.querySelectorAll('body *')) {
    const kind = el.tagName.toLowerCase();
    if (!shown(el)) continue;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (box.right > vw + 1 || box.left < -1) off.push(desc(el) + ' ' + Math.round(box.left) + '..' + Math.round(box.right));
    if (kind === 'input' || kind === 'textarea' || kind === 'select') continue;
    const clipsX = style.overflowX === 'hidden' || style.overflowX === 'clip';
    const clipsY = style.overflowY === 'hidden' || style.overflowY === 'clip';
    if ((clipsX && el.scrollWidth > el.clientWidth + 1) || (clipsY && el.scrollHeight > el.clientHeight + 1)) {
      cut.push(desc(el));
    }
  }

  // 2b. No two pieces of text lie over each other. Every run of text is measured line by line (the rects of its
  // own text node, not the one box of a wrapped inline span), and two runs are a pair only when neither element
  // holds the other, so a heading and its own span are not compared.
  // Runs in two different stacking layers (the sticky phone bar over the page body) may pass over each other: the
  // bar floats above the content while the page scrolls. Text on the same layer still never covers text.
  const layer = (el) => {
    for (let node = el; node !== null; node = node.parentElement) {
      const position = getComputedStyle(node).position;
      if (position === 'sticky' || position === 'fixed') return node;
    }
    return null;
  };
  const runs = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (parent === null || !shown(parent)) continue;
    if (['SCRIPT', 'STYLE', 'TEXTAREA'].includes(parent.tagName)) continue;
    if ((node.textContent || '').trim() === '') continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
    if (rects.length > 0) runs.push({ parent, text: node.textContent || '', rects, layer: layer(parent) });
  }
  const overlaps = [];
  for (let i = 0; i < runs.length; i += 1) {
    for (let j = i + 1; j < runs.length; j += 1) {
      const a = runs[i]; const b = runs[j];
      if (a.parent.contains(b.parent) || b.parent.contains(a.parent)) continue;
      if (a.layer !== b.layer) continue;
      let hit = false;
      for (const ra of a.rects) {
        for (const rb of b.rects) {
          const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (w > 1 && h > 1) hit = true;
        }
      }
      if (hit) overlaps.push(squeeze(a.text) + ' over ' + squeeze(b.text));
    }
  }

  const controls = Array.from(document.querySelectorAll(CONTROLS)).filter(shown);

  // 2c. No control covered: at its centre the page answers with that control, not with something laid over it.
  const startScroll = window.scrollY;
  for (const el of controls) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue;
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (hit === null || !(el.contains(hit) || hit.contains(el))) {
      covered.push(desc(el) + ' is under ' + (hit === null ? 'nothing' : desc(hit)));
    }
  }
  window.scrollTo(0, startScroll);

  // 3. A 44 x 44 px target, or free space around it up to that size. A small link inside a sentence is excepted.
  const boxes = controls.map((el) => ({ el, box: el.getBoundingClientRect() }));
  const union = (a, b) => ({
    left: Math.min(a.left, b.left), right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom),
    width: Math.max(a.right, b.right) - Math.min(a.left, b.left),
    height: Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top),
  });
  const inSentence = (el) => {
    if (el.tagName.toLowerCase() !== 'a') return false;
    const around = el.closest('p, li, td, span');
    if (around === null) return false;
    return (around.textContent || '').length > (el.textContent || '').length + 10;
  };
  for (const { el, box } of boxes) {
    if (inSentence(el)) continue;
    let own = { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
    if (el.id !== '') {
      const label = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (label !== null && shown(label)) own = union(own, label.getBoundingClientRect());
    }
    const wrapping = el.closest('label');
    if (wrapping !== null && shown(wrapping)) own = union(own, wrapping.getBoundingClientRect());
    if (own.width >= MIN && own.height >= MIN) continue;

    const pageBottom = box.top + window.scrollY + box.height;
    let left = own.left;
    let right = vw - own.right;
    let up = own.top + window.scrollY;
    let down = document.documentElement.scrollHeight - pageBottom;
    for (const other of boxes) {
      if (other.el === el || el.contains(other.el) || other.el.contains(el)) continue;
      const o = other.box;
      const vOverlap = o.top < own.bottom && o.bottom > own.top;
      const hOverlap = o.left < own.right && o.right > own.left;
      if (vOverlap) {
        if (o.right <= own.left) left = Math.min(left, own.left - o.right);
        if (o.left >= own.right) right = Math.min(right, o.left - own.right);
      }
      if (hOverlap) {
        if (o.bottom <= own.top) up = Math.min(up, own.top - o.bottom);
        if (o.top >= own.bottom) down = Math.min(down, o.top - own.bottom);
      }
    }
    const wide = own.width >= MIN || own.width + left + right >= MIN;
    const tall = own.height >= MIN || own.height + up + down >= MIN;
    if (!wide || !tall) {
      small.push(desc(el) + ' is ' + Math.round(own.width) + 'x' + Math.round(own.height) + ' px, free space ' +
        Math.round(left) + '/' + Math.round(right) + '/' + Math.round(up) + '/' + Math.round(down));
    }
  }

  const buttons = Array.from(document.querySelectorAll('button, [role="button"], a[href]')).filter(shown).map((el) => {
    const box = el.getBoundingClientRect();
    return { name: desc(el), width: Math.round(box.width), height: Math.round(box.height) };
  });

  return {
    scrollWidth: document.documentElement.scrollWidth, viewWidth: vw, cut, covered, small, off,
    overlaps: overlaps.slice(0, 12), buttons,
  };
})()`);

interface TitleBox {
  text: string;
  /** Line boxes the title's text is drawn on. */
  lines: number;
  whiteSpace: string;
  btnRight: number;
  boxRight: number;
  scrollOver: boolean;
}

/** Measures each title button's text: how many lines it takes and whether it stays inside its card. */
const titleBoxes = (page: Page, selector: string, card: string): Promise<TitleBox[]> =>
  page.evaluate<TitleBox[]>(`((selector, card) => {
    return Array.from(document.querySelectorAll(selector)).map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0).length;
      const own = el.getBoundingClientRect();
      const bound = el.closest(card).getBoundingClientRect();
      return {
        text: (el.textContent || '').slice(0, 60),
        lines,
        whiteSpace: getComputedStyle(el).whiteSpace,
        btnRight: Math.round(own.right),
        boxRight: Math.round(bound.right),
        scrollOver: el.scrollWidth > el.clientWidth + 1,
      };
    });
  })(${JSON.stringify(selector)}, ${JSON.stringify(card)})`);

/** Doubles every element's computed text size (text-only zoom, not page zoom), as e2e/a11y.spec.ts does. */
const doubleText = (page: Page): Promise<void> => page.evaluate(`(() => {
  const all = Array.from(document.querySelectorAll('html, body, body *'));
  const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
  all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
})()`);

// ---- driving the real screens ---------------------------------------------------------------------------------

/** Signs in, makes the drafts through the new-draft form, and gives each one its due date, note and flag. */
const seed = async (page: Page, size: { width: number; height: number }, drafts: SeedDraft[]): Promise<void> => {
  // The day is fixed, so the week is always 7 to 13 December 2026 (time 14:00 IST keeps it Sunday in any time zone).
  await page.clock.setFixedTime(new Date('2026-12-13T08:30:00Z'));
  await page.setViewportSize({ width: size.width, height: size.height });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);

  for (const draft of drafts) {
    // Once a draft exists the new-draft form folds behind "+ New draft" (design stage 3); it is opened when hidden.
    const titleBox = page.getByRole('textbox', { name: 'Case title' });
    // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
    await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
    await titleBox.fill(draft.title);
    // Design stage 6: the common types are radio rows; any other type opens the picker of all types.
    if (draft.docType === 'petition') {
      await page.getByRole('radio', { name: 'Writ petition', exact: true }).check();
    } else {
      await page.getByRole('radio', { name: 'Other document types' }).check();
      await page.getByRole('combobox', { name: 'Document type' }).selectOption(draft.docType);
    }
    await page.getByRole('button', { name: 'Create and open draft' }).click();
    // Design stage 6: the new draft opens itself on its Brief; go back to the list for the next one.
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Back to drafts' }).click();
    await expect(page.getByRole('button', { name: draft.title, exact: true }).first()).toBeVisible();
  }
  for (const draft of drafts) {
    // The list sorts itself the moment a date is written, so the row is found by its title each time.
    const row = page.getByRole('button', { name: draft.title, exact: true }).locator('xpath=ancestor::li[1]');
    // The five date fields of a row sit behind its own "Edit dates" fold (design stage 3, decision F-D).
    const fold = row.getByRole('button', { name: 'Dates' });
    if ((draft.due !== '' || draft.urgent === true || draft.note !== undefined)
      && (await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    if (draft.due !== '') {
      await row.getByLabel('Due date').fill(draft.due);
      await expect(row.getByLabel('Due date')).toHaveValue(draft.due);
    }
    if (draft.urgent === true) {
      await row.getByLabel('Urgent').click();
      await expect(row.getByLabel('Urgent')).toBeChecked();
    }
    if (draft.note !== undefined) {
      await row.getByLabel('Note').fill(draft.note);
      await expect(row.getByLabel('Note')).toHaveValue(draft.note);
    }
  }
};

const openTracker = async (page: Page, rows: number): Promise<void> => {
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  await expect(page.locator('table tbody tr')).toHaveCount(rows);
};

const openWeek = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'This week', exact: true })).toBeVisible();
};

/** Rules 1 to 3 on the page as it stands, named by the screen and the size. */
const expectPhoneLayout = async (page: Page, size: { width: number; label: string }, where: string): Promise<Audit> => {
  const found = await audit(page);
  expect(found.viewWidth, `${where} ${size.label}: the phone is ${size.width} px wide`).toBe(size.width);
  expect(found.scrollWidth, `${where} ${size.label}: no sideways scroll`).toBeLessThanOrEqual(size.width);
  expect(found.cut, `${where} ${size.label}: text a clip box hides`).toEqual([]);
  expect(found.off, `${where} ${size.label}: elements outside the phone`).toEqual([]);
  expect(found.overlaps, `${where} ${size.label}: text boxes that overlap`).toEqual([]);
  expect(found.covered, `${where} ${size.label}: controls another element covers`).toEqual([]);
  expect(found.small, `${where} ${size.label}: controls under 44 x 44 px, with the free space around them`)
    .toEqual([]);
  for (const button of found.buttons) {
    expect(button.height, `${where} ${size.label}: button ${button.name} is at least 44 px high`)
      .toBeGreaterThanOrEqual(MIN_TARGET);
  }
  return found;
};

/** The two long titles take more than one line and stay inside their card. */
const expectWraps = (boxes: TitleBox[], card: string, view: string): void => {
  for (const needle of ['Invented petition challenging', 'श्रीमती रुक्मिणी']) {
    const found = boxes.find((box) => box.text.startsWith(needle));
    expect(found, `${view}: the title starting ${needle} is on screen`).toBeDefined();
    if (found === undefined) continue;
    expect(found.lines, `${view}: "${needle}…" wraps onto two lines or more`).toBeGreaterThanOrEqual(2);
    expect(found.whiteSpace, `${view}: "${needle}…" is not kept on one line`).not.toBe('nowrap');
    expect(found.scrollOver, `${view}: "${needle}…" does not spill out of its button`).toBe(false);
    expect(found.btnRight, `${view}: "${needle}…" stays inside its ${card}`).toBeLessThanOrEqual(found.boxRight + 1);
  }
};

// ---- the tracker table as cards, at each phone width ---------------------------------------------------------

for (const size of SIZES) {
  test(`tracker cards fit a phone with long English and Hindi titles (${size.label})`, async ({ page }) => {
    test.setTimeout(120_000);
    expect(LONG_EN_TITLE.length, 'the English title is 120 characters').toBe(120);
    await seed(page, size, FOUR);
    await openTracker(page, FOUR.length);

    await expectPhoneLayout(page, size, 'Tracker');
    // The card rule: the table is stacked as cards, and its wrapper is not a sideways scroll box on a phone.
    const wrapper = await page.evaluate<{ headDisplay: string; overflowX: string; tableFits: boolean }>(`(() => {
      const table = document.querySelector('table');
      const head = table.querySelector('thead');
      const wrap = document.querySelector('.tracker-table-wrap');
      return {
        headDisplay: getComputedStyle(head).display,
        overflowX: getComputedStyle(wrap).overflowX,
        tableFits: table.scrollWidth <= table.clientWidth + 1,
      };
    })()`);
    expect(wrapper.headDisplay, 'column heads are folded into the cards').toBe('none');
    expect(wrapper.overflowX, 'the card wrapper does not scroll sideways').not.toBe('auto');
    expect(wrapper.tableFits, 'the table fits the card column').toBe(true);

    // Every draft is listed, the long titles wrap inside their cards, and the urgent and overdue words are there.
    const table = page.locator('table');
    await expect(table).toContainText('Invented petition challenging');
    await expect(table).toContainText('श्रीमती रुक्मिणी');
    await expect(table).toContainText('Urgent');
    await expect(table).toContainText('Overdue');
    const boxes = await titleBoxes(page, '.tracker-title-button', 'td');
    expect(boxes.length, 'one title button for each draft in the table').toBe(FOUR.length);
    expectWraps(boxes, 'card', 'Tracker');
  });
}

// ---- the week view, at each phone width ----------------------------------------------------------------------

for (const size of SIZES) {
  test(`week view fits a phone with overdue and long English and Hindi titles (${size.label})`, async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, size, FOUR);
    await openWeek(page);

    // The week holding the fixed day: Monday 7 to Sunday 13 December 2026, the overdue draft ahead of it.
    await expect(page.getByText('Week of 7 Dec 2026 to 13 Dec 2026')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Overdue drafts' })).toContainText(OVERDUE_TITLE);
    const wednesday = page.getByRole('region', { name: 'Wed 9 Dec 2026' });
    const friday = page.getByRole('region', { name: 'Fri 11 Dec 2026' });
    await expect(wednesday).toContainText('Invented petition challenging');
    await expect(friday).toContainText('श्रीमती रुक्मिणी');
    await expect(page.getByRole('region', { name: 'Mon 7 Dec 2026' })).toContainText('Nothing is due on this day');
    await expect(page.getByRole('region', { name: TODAY })).toContainText('Nothing is due on this day');

    await expectPhoneLayout(page, size, 'Week');
    const boxes = await titleBoxes(page, 'section[aria-label] li button', 'li');
    expect(boxes.length, 'one title button for each dated draft in the week').toBe(3);
    expectWraps(boxes, 'day card', 'Week');
  });
}

// ---- 200 per cent text on 375 px ------------------------------------------------------------------------------

test('tracker cards at 200 per cent text on 375 px', async ({ page }) => {
  test.setTimeout(120_000);
  const size = { width: 375, height: 812, label: '375x812 at 200% text' };
  await seed(page, size, FOUR);
  await openTracker(page, FOUR.length);
  await doubleText(page);

  await expectPhoneLayout(page, size, 'Tracker');
  const boxes = await titleBoxes(page, '.tracker-title-button', 'td');
  expectWraps(boxes, 'card', 'Tracker at 200%');
});

test('week view at 200 per cent text on 375 px', async ({ page }) => {
  test.setTimeout(120_000);
  const size = { width: 375, height: 812, label: '375x812 at 200% text' };
  await seed(page, size, FOUR);
  await openWeek(page);
  await doubleText(page);

  await expectPhoneLayout(page, size, 'Week');
  const boxes = await titleBoxes(page, 'section[aria-label] li button', 'li');
  expectWraps(boxes, 'day card', 'Week at 200%');
});

// ---- the week view by keyboard -------------------------------------------------------------------------------

/** The focused element, as a tag, its text and its focus ring. */
const focused = (page: Page): Promise<{ tag: string; text: string; outline: string }> => page.evaluate<{
  tag: string; text: string; outline: string;
}>(`(() => {
  const el = document.activeElement;
  if (el === null || el === document.body) return { tag: 'BODY', text: '', outline: 'none' };
  const style = getComputedStyle(el);
  return {
    tag: el.tagName,
    text: (el.textContent || '').replace(/\\s+/g, ' ').trim(),
    outline: style.outlineStyle + ' ' + style.outlineWidth,
  };
})()`);

/** The focused element, as a box in the viewport: whether the keyboard's place is on screen after a close. */
interface FocusedRect {
  tag: string;
  text: string;
  top: number;
  bottom: number;
  left: number;
  right: number;
  viewWidth: number;
  viewHeight: number;
}

const focusedRect = (page: Page): Promise<FocusedRect | null> => page.evaluate<FocusedRect | null>(`(() => {
  const el = document.activeElement;
  if (el === null || el === document.body) return null;
  const box = el.getBoundingClientRect();
  return {
    tag: el.tagName,
    text: (el.textContent || '').replace(/\\s+/g, ' ').trim(),
    top: box.top,
    bottom: box.bottom,
    left: box.left,
    right: box.right,
    viewWidth: window.innerWidth,
    viewHeight: window.innerHeight,
  };
})()`);

/** The focus is on the row again and its own box (with its focus ring) lies inside the viewport. */
const expectFocusOnScreen = async (page: Page, text: string, where: string): Promise<void> => {
  await expect.poll(async () => {
    const box = await focusedRect(page);
    return box === null ? '' : box.text;
  }, { message: `${where}: the focus is back on the row that was opened` }).toBe(text);
  await expect.poll(async () => {
    const box = await focusedRect(page);
    if (box === null) return false;
    return box.top >= 0 && box.left >= 0 && box.bottom <= box.viewHeight + 1 && box.right <= box.viewWidth + 1;
  }, { message: `${where}: the focused row's box is inside the viewport` }).toBe(true);
};

test('the week view can be worked from the keyboard alone (375x812)', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, SIZES[1], FOUR);

  // The switch takes the keyboard: Enter on the Week button opens the week and leaves focus on the button.
  const weekButton = page.getByRole('button', { name: 'Week', exact: true });
  await weekButton.focus();
  await page.keyboard.press('Enter');
  await expect(weekButton).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'This week', exact: true })).toBeVisible();
  expect((await focused(page)).text, 'focus stays on the Week button after the switch').toBe('Week');

  // Tab walks the week's drafts in the order they are drawn — the overdue one, then Wednesday, then Friday — and
  // every stop shows the focus ring.
  const seen: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press('Tab');
    const stop = await focused(page);
    expect(stop.tag, `tab stop ${i + 1} inside the week is a button`).toBe('BUTTON');
    expect(stop.outline, `tab stop ${i + 1} ("${stop.text.slice(0, 24)}") shows the focus ring`).toBe('solid 3px');
    seen.push(stop.text);
  }
  expect(seen, 'the three dated drafts are reached in the order the week shows them')
    .toEqual([OVERDUE_TITLE, LONG_EN_TITLE, LONG_HI_TITLE]);

  // Enter on the last one opens that draft, and the keyboard lands inside the opened draft, not back on the page.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: LONG_HI_TITLE, level: 1 })).toBeVisible();
  const landed = await focused(page);
  expect(landed.tag, 'focus moves into the opened draft').not.toBe('BODY');
  expect(landed.text, 'the opened draft names itself to the keyboard').toContain('श्रीमती रुक्मिणी');
});

// ---- DEFECT checks (were test.fail until the repairs landed) ---------------------------------------------------

// Check 1 — closing a draft opened from the week view drops the keyboard back on <body>.
// Screen: Week view, after opening a draft from a day and pressing "Back to drafts". The week returns, but focus
// sits on document.body: the next Tab starts at the Menu button at the top of the page, so a keyboard user loses
// the row they were on and must tab through the whole page again. Opening a draft already moves focus to the
// draft's heading (checked above); closing it must put focus back on the row that was opened, as the shared
// draft page does in apps/web/src/app/App.tsx (closeDraft / the draftPage wrapper). Most likely at fault:
// apps/web/src/app/App.tsx, with the draft page's close control in MatterWorkspace.tsx.
test('closing a draft opened from the week view returns the keyboard to the week (375x812)', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, SIZES[1], FOUR);
  await openWeek(page);

  const friday = page.getByRole('region', { name: 'Fri 11 Dec 2026' }).getByRole('button', { name: LONG_HI_TITLE });
  await friday.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

  const back = page.getByRole('button', { name: 'Back to drafts' });
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'This week', exact: true })).toBeVisible();
  const after = await focused(page);
  expect(after.text, 'focus is back on the week row that was opened').toBe(LONG_HI_TITLE);
  // The focused row is the last thing scrolled to: its box, and so its focus ring, is inside the viewport.
  await expectFocusOnScreen(page, LONG_HI_TITLE, 'Phone 375x812 week view');
});

test('closing a draft opened from the week view returns the keyboard to the week on a laptop (1280x860)', async ({ page }) => {
  test.setTimeout(120_000);
  const laptop = { width: 1280, height: 860, label: '1280x860' };
  await seed(page, laptop, FOUR);
  await openWeek(page);

  const friday = page.getByRole('region', { name: 'Fri 11 Dec 2026' }).getByRole('button', { name: LONG_HI_TITLE });
  await friday.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

  const back = page.getByRole('button', { name: 'Back to drafts' });
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'This week', exact: true })).toBeVisible();
  await expectFocusOnScreen(page, LONG_HI_TITLE, 'Laptop 1280x860 week view');
});

// Phone round, item 8 (changed on purpose): a draft opened from Due goes back to Due, where the row that opened it
// still stands, so the keyboard returns to that row (before, Back went to Drafts and the Drafts heading took it).
test('closing a draft opened from Due returns to Due with the keyboard on the row that opened it (375x812)', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, SIZES[1], FOUR);

  await page.getByRole('button', { name: 'Dates due', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true })).toBeVisible();
  await page.getByRole('button', { name: OVERDUE_TITLE, exact: true }).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');

  const back = page.getByRole('button', { name: 'Back to Dates due' });
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true })).toHaveCount(0);
  await expect.poll(() => page.evaluate<string>(`(() => {
    const el = document.activeElement;
    return el === null ? '' : el.tagName + ':' + (el.textContent || '').trim();
  })()`), { message: 'the Due row that opened the draft takes the focus back' }).toBe(`BUTTON:${OVERDUE_TITLE}`);
  await expectFocusOnScreen(page, OVERDUE_TITLE, 'Phone 375x812 back to Due');
});

// Check 2 — a one-word case title is a button much narrower than 44 px.
// Screen: Tracker cards and the Week view. Every title button takes the width of its word: "A" is 11-12 px wide
// and "रिट" 17-20 px wide at 375 px (measured: Tracker "A" 11x44, "रिट" 17x44, "Writ" 34x44; Week "A" 12x44,
// "रिट" 20x44, "Writ" 38x44). The height is 44 px, and free space lies around the word, so the free-space rule of
// phone.spec.ts lets it pass, but the drawn button itself is under 44 px wide. Fix: min-width: 44px on the title
// button. Most likely at fault: apps/web/src/features/drafts/TrackerTable.css (.tracker-table-wrap
// .tracker-title-button, which sets min-height only) and apps/web/src/features/drafts/WeekView.tsx
// (titleButtonStyle, which sets no min-width).
test('a one-word title keeps a 44 px wide button on a phone (375x812)', async ({ page }) => {
  test.setTimeout(120_000);
  const short: SeedDraft[] = [
    { title: 'Writ', docType: 'petition', due: '2026-12-09' },
    { title: 'A', docType: 'petition', due: '2026-12-11' },
    { title: 'रिट', docType: 'petition', due: '2026-12-02' },
  ];
  await seed(page, SIZES[1], short);

  await openTracker(page, short.length);
  const inTable = await page.evaluate<{ text: string; width: number }[]>(`(() => {
    return Array.from(document.querySelectorAll('.tracker-title-button')).map((el) => {
      const box = el.getBoundingClientRect();
      return { text: (el.textContent || '').trim(), width: Math.round(box.width) };
    });
  })()`);
  expect(inTable.length).toBe(3);
  for (const button of inTable) {
    expect(button.width, `Tracker: the "${button.text}" title button is at least 44 px wide`)
      .toBeGreaterThanOrEqual(MIN_TARGET);
  }

  await openWeek(page);
  const inWeek = await page.evaluate<{ text: string; width: number }[]>(`(() => {
    return Array.from(document.querySelectorAll('section[aria-label] li button')).map((el) => {
      const box = el.getBoundingClientRect();
      return { text: (el.textContent || '').trim(), width: Math.round(box.width) };
    });
  })()`);
  expect(inWeek.length).toBe(3);
  for (const button of inWeek) {
    expect(button.width, `Week: the "${button.text}" title button is at least 44 px wide`)
      .toBeGreaterThanOrEqual(MIN_TARGET);
  }
});

// Check 3 — the tracker's table wrapper is an empty tab stop on a phone.
// Screen: Tracker view. The wrapper around the table is focusable (tabIndex={0}) so that a keyboard can scroll
// the columns that do not fit on a desktop. On a phone the stylesheet sets overflow-x: visible, so there is
// nothing to scroll: Tab stops on the wrapper (focus ring drawn around the whole table) and the next Tab only
// reaches the first title button. Its accessible name is "Drafts", the name of the page heading, and not the
// tracker. Fix: render tabIndex only while the wrapper really scrolls (or leave it out on the phone card
// layout). Most likely at fault: apps/web/src/features/drafts/TrackerTable.tsx line 93 (tabIndex={0},
// role="region", aria-label={t('nav.drafts')}) with apps/web/src/features/drafts/TrackerTable.css lines 5-7
// (overflow-x: visible !important).
test('the tracker table wrapper is not an empty tab stop on a phone (375x812)', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, SIZES[1], FOUR);
  await openTracker(page, FOUR.length);

  // From Clear, the next Tab stop is a title button, not a wrapper that has nothing to scroll at phone width.
  // Clear sits inside the "Filters (n)" fold (design stage 3), which is opened first when it is closed.
  const filtersFold = page.getByRole('button', { name: /^Filters \(\d+\)$/ });
  if ((await filtersFold.getAttribute('aria-expanded')) !== 'true') await filtersFold.click();
  await page.getByRole('button', { name: 'Clear', exact: true }).focus();
  await page.keyboard.press('Tab');
  const stop = await page.evaluate<{
    className: string; wrapperFocusable: boolean; wrapperScrolls: boolean; name: string;
  }>(`(() => {
    const el = document.activeElement;
    const wrap = document.querySelector('.tracker-table-wrap');
    return {
      className: el === null ? '' : el.className,
      wrapperFocusable: wrap !== null && wrap.tabIndex >= 0,
      wrapperScrolls: wrap !== null && wrap.scrollWidth > wrap.clientWidth + 1,
      name: el === null ? '' : el.getAttribute('aria-label') || '',
    };
  })()`);
  expect(stop.className, 'the next tab stop is a title button, not a wrapper that cannot scroll')
    .not.toBe('tracker-table-wrap');
  expect(stop.wrapperFocusable && !stop.wrapperScrolls, 'a focusable region would have something to scroll')
    .toBe(false);
  expect(stop.name, 'the next tab stop is not a region named like the page heading').not.toBe('Drafts');
});
