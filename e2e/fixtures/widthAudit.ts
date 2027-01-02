// The layout audit shared by the width specs of the new papers and the check of the final Word file.

// Runs in the page and returns the faults in the root it is given. Browser code is a string, as in the other specs.
export const AUDIT = (rootExpr: string): string => `(() => {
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
  // Only the part of a box that its own scrolling areas let through counts: a button scrolled out of its list lies
  // over nothing. A box with no part in sight is left out.
  const seenRect = (el) => {
    const r = el.getBoundingClientRect();
    const seen = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (let up = el.parentElement; up !== null; up = up.parentElement) {
      const cs = getComputedStyle(up);
      if (up === document.documentElement || up === document.body) break;
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = up.getBoundingClientRect();
      seen.left = Math.max(seen.left, c.left); seen.right = Math.min(seen.right, c.right);
      seen.top = Math.max(seen.top, c.top); seen.bottom = Math.min(seen.bottom, c.bottom);
    }
    return seen;
  };
  const boxes = controls.map((el) => [boxOf(el), seenRect(boxOf(el))]).filter(([, r]) => r.right > r.left && r.bottom > r.top);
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
