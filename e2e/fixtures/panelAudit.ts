// The panel checks shared by the width specs of the hearing sheet and the client question list.
import { expect, type Locator, type Page } from '@playwright/test';

// The panel is checked in the browser by a script string: the e2e programme has no DOM types (tsconfig.json). The audit
// returns a list of faults; an empty list is a pass. Tap targets, text off the screen or cut off, text boxes drawn over
// each other, and controls wider than their box.
const AUDIT_SCRIPT = `(() => {
  const out = [];
  const vw = document.documentElement.clientWidth;
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const labelOf = (el) => {
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) return l;
    }
    return el.closest('label');
  };
  const nameOf = (el) => ((el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/ +/g, ' ')).slice(0, 48);
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
  const root = document.querySelector('[data-testid="draft-tool"]') || document.body;

  const targets = root.querySelectorAll('button, select, input[type=radio], input[type=checkbox], [role=button], [role=radio], [role=checkbox]');
  for (const el of targets) {
    let box = null;
    let label = null;
    if (el.tagName === 'INPUT') {
      const lab = labelOf(el);
      if (lab && shown(lab)) { box = lab.getBoundingClientRect(); label = lab; }
      else if (shown(el)) box = el.getBoundingClientRect();
    } else if (shown(el)) {
      box = el.getBoundingClientRect();
    }
    if (box !== null && box.height < 43.5) out.push('tap target ' + Math.round(box.height) + ' px: ' + nameOf(label ?? el));
  }

  for (const el of root.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const isControl = ['BUTTON', 'SELECT', 'TEXTAREA', 'INPUT', 'LABEL'].includes(el.tagName);
    if (!isControl && !ownText(el)) continue;
    const r = el.getBoundingClientRect();
    if (ownText(el) && (r.right > vw + 0.5 || r.left < -0.5)) out.push('off the screen: ' + nameOf(el));
    if (r.left < 8 || r.right > vw - 8) out.push('touches the edge: ' + nameOf(el));
    const cs = getComputedStyle(el);
    const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push('cut off: ' + nameOf(el));
    if (isControl && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.push('wider than its box: ' + nameOf(el));
  }

  const cands = [];
  for (const el of root.querySelectorAll('button, select, textarea, input, label, [role=tab], [role=radio], [role=checkbox], p, h1, h2, h3, h4, li, span, legend, strong, dt, dd')) {
    if (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox')) continue;
    if (!shown(el)) continue;
    if (!(el.matches('button, select, textarea, input, label, [role=tab]') || ownText(el))) continue;
    cands.push(el);
  }
  for (let i = 0; i < cands.length; i += 1) {
    const a = cands[i];
    const ra = a.getBoundingClientRect();
    for (let j = i + 1; j < cands.length; j += 1) {
      const b = cands[j];
      if (a.contains(b) || b.contains(a)) continue;
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2) out.push('over another: ' + nameOf(a) + ' / ' + nameOf(b));
    }
  }
  return out;
})()`;

// Every button, field and tick box of the panel is brought into the middle of the screen, and the element that is on
// top at its centre must be the control itself (or its label). A control that another element covers is a fault.
const REACH_SCRIPT = `(() => {
  const out = [];
  const root = document.querySelector('[data-testid="draft-tool"]');
  if (root === null) return ['no panel on the screen'];
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const nameOf = (el) => ((el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/ +/g, ' ')).slice(0, 48);
  const controls = Array.from(root.querySelectorAll('button, select, textarea, input, [role=button]'));
  let count = 0;
  for (const el of controls) {
    const target = el.closest('label') || el;
    if (!shown(target)) continue;
    count += 1;
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = target.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
      out.push('not in view: ' + nameOf(el));
      continue;
    }
    const hit = document.elementFromPoint(x, y);
    if (hit === null || !(target.contains(hit) || hit.contains(target) || el.contains(hit))) {
      out.push('covered: ' + nameOf(el) + ' by ' + (hit === null ? 'nothing' : hit.tagName.toLowerCase()));
    }
  }
  if (count === 0) out.push('no control measured');
  return out;
})()`;

const audit = (page: Page): Promise<string[]> => page.evaluate<string[]>(AUDIT_SCRIPT);
const reach = (page: Page): Promise<string[]> => page.evaluate<string[]>(REACH_SCRIPT);

export const panelOf = (page: Page): Locator => page.getByTestId('draft-tool');

/** The rules for one view: no sideways scroll, nothing cut off or covered, every control reached and not covered. */
export const checkPanel = async (page: Page, width: number, view: string): Promise<void> => {
  const innerWidth = await page.evaluate<number>('window.innerWidth');
  const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
  expect.soft(scrollWidth, `${view} at ${width}px: no sideways scroll`).toBeLessThanOrEqual(innerWidth);
  expect.soft(await audit(page), `${view} at ${width}px: nothing cut off, covered or too small`).toEqual([]);
  expect.soft(await reach(page), `${view} at ${width}px: every control is in view and not covered`).toEqual([]);
};
