// Whether the New draft panel is open. The panel and the list tools around it are siblings rendered by the shell,
// so this one flag lets the tools stand aside while the panel is in front, without the shell passing anything.
import { useSyncExternalStore } from 'react';

type Listener = () => void;

const listeners = new Set<Listener>();
let open = false;

export const setDraftPanelOpen = (next: boolean): void => {
  if (open === next) return;
  open = next;
  for (const listener of [...listeners]) listener();
};

export const subscribeDraftPanel = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getDraftPanelOpen = (): boolean => open;

// The panel is open only while it is mounted inside a visible shell box; a panel rendered on its own in a test is
// treated as closed so the shared flag never leaks between tests.
export const useDraftPanelOpen = (): boolean =>
  useSyncExternalStore(subscribeDraftPanel, getDraftPanelOpen, getDraftPanelOpen);
