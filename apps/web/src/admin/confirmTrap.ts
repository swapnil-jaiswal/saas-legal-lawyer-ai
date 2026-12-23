/** Keyboard handling shared by the admin's confirm boxes outside the drawer: Tab and Shift+Tab stay inside the open
 *  box, so a modal question never lets the keyboard reach a control behind it. */
const TABBABLE = 'button, [href], input, select, textarea, [tabindex]';

/** Wraps Tab at the ends of `box` and pulls focus into it when it sits outside. */
export function trapConfirmTab(
  box: HTMLElement,
  event: { key: string; shiftKey: boolean; preventDefault(): void },
): void {
  if (event.key !== 'Tab') return;
  const items = Array.from(box.querySelectorAll<HTMLElement>(TABBABLE)).filter((element) =>
    element.tabIndex >= 0 && !element.matches(':disabled') && element.closest('[aria-hidden="true"]') === null);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (active === null || !box.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  }
}
