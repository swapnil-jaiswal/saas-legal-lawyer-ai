// One polite live region for the whole app (drawn by AppLayout with id app-announcer). A new view or tab says its name
// here; the focus stays where the reader put it. Contract written first; piece A draws the region.
export const ANNOUNCER_ID = 'app-announcer';

export const announce = (text: string): void => {
  const region = typeof document === 'undefined' ? null : document.getElementById(ANNOUNCER_ID);
  if (region === null) return;
  // Clearing first makes a screen reader read the same words again.
  region.textContent = '';
  window.setTimeout(() => { region.textContent = text; }, 50);
};
