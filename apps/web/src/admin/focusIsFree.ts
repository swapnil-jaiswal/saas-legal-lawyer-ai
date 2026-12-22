/** True when nothing else on the page holds the keyboard: focus is on the body, nowhere, or inside `own`. */
export function focusIsFree(own: Element | null): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || (own !== null && own.contains(active));
}
