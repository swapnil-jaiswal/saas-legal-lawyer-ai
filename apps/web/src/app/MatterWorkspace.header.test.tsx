// The draft header of the workspace (decisions 2, 8, 9, 10, F-B, A-29): the title sits in a .draft-header above the
// .tab-strip, with the document type and court in small text, the save badge and Close beside it, the "Draft
// actions" menu that holds the draft's own actions (Delete), the quiet Continue buttons at the foot of each tab but
// Export, and the announced tab. Closing the menu tells the owner through onMenuClosed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { WorkspaceTab } from './MatterWorkspace';

const TITLE = 'Invented header writ';
const COURT = 'Invented District Court';
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), ...over });

// Stable functions and arrays, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn() as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

const scrollDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

interface MountOptions {
  store: ReturnType<typeof fakeStore>['store'];
  tab?: WorkspaceTab;
  onTab?: (tab: WorkspaceTab) => void;
  headerActions?: ReactNode;
  onClose?: () => void;
  onMenuClosed?: () => void;
  uiLang?: 'en' | 'hi';
}

const mount = (o: MountOptions) => render(
  <MatterWorkspace
    draftId="d1"
    store={o.store}
    deviceId={DEVICE}
    templates={templates}
    relayBaseUrl="https://relay.example.com"
    getIdToken={getIdToken}
    accountKey="sub-0001"
    fetchImpl={noFetch}
    now={now}
    newId={newId}
    onRelayCall={noRelayCall}
    onClose={o.onClose ?? (() => undefined)}
    {...(o.onMenuClosed === undefined ? {} : { onMenuClosed: o.onMenuClosed })}
    {...(o.tab === undefined ? {} : { tab: o.tab })}
    {...(o.onTab === undefined ? {} : { onTab: o.onTab })}
    {...(o.headerActions === undefined ? {} : { headerActions: o.headerActions })}
    {...(o.uiLang === undefined ? {} : { uiLang: o.uiLang })}
  />,
);

afterEach(() => {
  cleanup();
  if (scrollDescriptor === undefined) {
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  } else {
    Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDescriptor);
  }
});

describe('MatterWorkspace: the draft header above the tabs', () => {
  it('puts the title in a draft header above the tab strip, with the type and court in small text', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter({ caseDetails: { court: COURT } }))]);
    mount({ store });
    const heading = await screen.findByRole('heading', { level: 1, name: TITLE });
    const tablist = screen.getByRole('tablist', { name: 'Workspace' });
    const header = heading.closest('.draft-header');
    expect(header).not.toBeNull();
    expect(tablist.className).toContain('tab-strip');
    expect((header as Element).compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((header as Element).textContent).toContain('Writ petition');
    expect((header as Element).textContent).toContain(COURT);
    expect(within(header as HTMLElement).getByRole('button', { name: 'Draft actions' })).toBeTruthy();
    expect(within(header as HTMLElement).getByText(/^Saved /)).toBeTruthy();
  });

  it('keeps Close in the header beside the save badge and Draft actions for Delete alone, and reports every close', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    const onClose = vi.fn();
    const onMenuClosed = vi.fn();
    mount({ store, onClose, onMenuClosed, headerActions: <button type="button">Delete this draft</button> });
    const actions = await screen.findByRole('button', { name: 'Draft actions' });
    const header = actions.closest('.draft-header') as HTMLElement;
    expect(actions.getAttribute('aria-haspopup')).toBeTruthy();
    expect(actions.getAttribute('aria-expanded')).toBe('false');
    // Decision 10: one press on Close, in the header itself beside the save badge, with no menu to open first.
    const close = within(header).getByRole('button', { name: 'Back to drafts' });
    const saved = within(header).getByText(/^Saved /);
    expect(close.closest('.draft-header__menu')).toBeNull();
    expect(close.parentElement).toBe(saved.parentElement);

    // A-30: the menu holds only the draft's own actions; Close is not inside it.
    fireEvent.click(actions);
    expect(actions.getAttribute('aria-expanded')).toBe('true');
    const menu = document.getElementById(actions.getAttribute('aria-controls')!) as HTMLElement;
    expect(menu).not.toBeNull();
    expect(within(menu).getByRole('button', { name: 'Delete this draft' })).toBeTruthy();
    expect(within(menu).queryByRole('button', { name: 'Back to drafts' })).toBeNull();
    expect(onMenuClosed).not.toHaveBeenCalled();

    // Escape closes it, puts the focus back on its button and tells the owner.
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(actions.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(actions);
    expect(onMenuClosed).toHaveBeenCalledTimes(1);

    // A second press on the menu button closes it and tells the owner too.
    fireEvent.click(actions);
    fireEvent.click(actions);
    expect(actions.getAttribute('aria-expanded')).toBe('false');
    expect(onMenuClosed).toHaveBeenCalledTimes(2);

    // A press outside closes it and tells the owner.
    fireEvent.click(actions);
    expect(actions.getAttribute('aria-expanded')).toBe('true');
    fireEvent.mouseDown(document.body);
    expect(actions.getAttribute('aria-expanded')).toBe('false');
    expect(onMenuClosed).toHaveBeenCalledTimes(3);

    // Close in the header flushes first and closes the draft in one press.
    fireEvent.click(close);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('offers Continue to the next tab at the foot of every tab except Export', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    const sequence: readonly (readonly [string, string, string])[] = [
      ['Entry', 'Continue to Preview', 'Preview'],
      ['Preview', 'Continue to Sections', 'Sections'],
      ['Sections', 'Continue to Questions', 'Questions'],
      ['Questions', 'Continue to Authorities', 'Authorities'],
      ['Authorities', 'Continue to Export', 'Export'],
    ];
    for (const [from, label, to] of sequence) {
      expect(screen.getByRole('tab', { name: from }).getAttribute('aria-selected')).toBe('true');
      const button = screen.getByRole('button', { name: label });
      expect(button.className).toContain('btn-quiet');
      fireEvent.click(button);
      expect(screen.getByRole('tab', { name: to }).getAttribute('aria-selected')).toBe('true');
    }
    expect(screen.queryByRole('button', { name: /^Continue to/ })).toBeNull();
  });

  it('says the new tab name in the app announcer when the tab changes', async () => {
    const region = document.createElement('p');
    region.id = 'app-announcer';
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
    try {
      const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
      mount({ store });
      await screen.findByRole('heading', { level: 1, name: TITLE });
      const preview = screen.getByRole('tab', { name: 'Preview' });
      fireEvent.click(preview);
      await waitFor(() => expect(region.textContent).toBe('Preview'));
    } finally {
      region.remove();
    }
  });

  it('follows the tab the app controls and reports each choice', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    const onTab = vi.fn();
    const props = {
      draftId: 'd1', store, deviceId: DEVICE, templates, relayBaseUrl: 'https://relay.example.com', getIdToken,
      accountKey: 'sub-0001', fetchImpl: noFetch, now, newId, onRelayCall: noRelayCall, onClose: (): void => undefined,
      onTab,
    };
    const view = render(<MatterWorkspace {...props} tab="sections" />);
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(screen.getByRole('tab', { name: 'Sections' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Entry' }).getAttribute('aria-selected')).toBe('false');
    expect((document.getElementById('panel-sections') as HTMLElement).hidden).toBe(false);

    fireEvent.click(screen.getByRole('tab', { name: 'Questions' }));
    expect(onTab).toHaveBeenCalledWith('questions');
    // The app has not moved yet, so Sections stays in front.
    expect(screen.getByRole('tab', { name: 'Sections' }).getAttribute('aria-selected')).toBe('true');

    view.rerender(<MatterWorkspace {...props} tab="questions" />);
    expect(screen.getByRole('tab', { name: 'Questions' }).getAttribute('aria-selected')).toBe('true');
    expect((document.getElementById('panel-questions') as HTMLElement).hidden).toBe(false);
    expect((document.getElementById('panel-sections') as HTMLElement).hidden).toBe(true);
  });

  it('opens a tab other than Entry at its top and leaves Entry where it is', async () => {
    const scroll = vi.fn();
    (Element.prototype as unknown as { scrollIntoView: (arg?: unknown) => void }).scrollIntoView = scroll;
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    mount({ store });
    const heading = await screen.findByRole('heading', { level: 1, name: TITLE });
    const header = heading.closest('.draft-header');

    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(header);
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });

    scroll.mockClear();
    fireEvent.click(screen.getByRole('tab', { name: 'Entry' }));
    expect(scroll).not.toHaveBeenCalled();
  });

  it('reads the new words in Hindi too', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    mount({ store, uiLang: 'hi' });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(screen.getByRole('button', { name: 'मसौदे की कार्रवाइयाँ' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'पूर्वावलोकन पर जाएँ' })).toBeTruthy();
  });
});
