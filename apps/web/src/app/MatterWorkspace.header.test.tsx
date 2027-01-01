// The draft header of the workspace (decisions 2, 8, 9, 10, F-B, A-29): the title sits in a .draft-header above the
// .tab-strip, with the document type and court in small text, the save badge and Close beside it, the "Draft
// actions" menu that holds the draft's own actions (Delete), the quiet Continue buttons at the foot of each tab but
// Export, and the announced tab. Closing the menu tells the owner through onMenuClosed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { Stage } from './stages';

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
  stage?: Stage;
  onStage?: (stage: Stage) => void;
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
    {...(o.stage === undefined ? {} : { stage: o.stage })}
    {...(o.onStage === undefined ? {} : { onStage: o.onStage })}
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
    // The stage strip replaced the old tab strip and now sits in the header, under the title.
    expect(tablist.className).toContain('stage-stepper');
    expect((header as Element).contains(tablist)).toBe(true);
    expect(heading.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((header as Element).textContent).toContain('Writ petition');
    expect((header as Element).textContent).toContain(COURT);
    expect(within(header as HTMLElement).getByRole('button', { name: 'More' })).toBeTruthy();
    expect(within(header as HTMLElement).getByText(/^Saved /)).toBeTruthy();
  });

  it('keeps Close in the header as "‹ Drafts" above the title and More for Delete alone, and reports every close', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    const onClose = vi.fn();
    const onMenuClosed = vi.fn();
    mount({ store, onClose, onMenuClosed, headerActions: <button type="button">Delete this draft</button> });
    const actions = await screen.findByRole('button', { name: 'More' });
    const header = actions.closest('.draft-header') as HTMLElement;
    // More is a plain disclosure of buttons, not a menu: no aria-haspopup and no menu roles.
    expect(actions.getAttribute('aria-haspopup')).toBeNull();
    expect(actions.getAttribute('role')).toBeNull();
    expect(actions.getAttribute('aria-expanded')).toBe('false');
    // Decision 10, final polish: one press on Close, in the header itself as the "‹ Drafts" link above the title, with
    // no menu to open first. Its name says where it goes; the right group holds only Saved and More.
    const close = within(header).getByRole('button', { name: 'Back to drafts' });
    const saved = within(header).getByText(/^Saved /);
    const heading = within(header).getByRole('heading', { level: 1, name: TITLE });
    expect(close.closest('.draft-header__menu')).toBeNull();
    expect(close.parentElement).toBe(header);
    expect(close.className).toContain('draft-header__back');
    expect(close.textContent).toBe('‹Drafts');
    expect(close.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const tools = saved.closest('.draft-header__tools') as HTMLElement;
    expect(tools).not.toBeNull();
    expect(tools.contains(actions)).toBe(true);
    expect(tools.contains(close)).toBe(false);

    // A-30: the menu holds only the draft's own actions; Close is not inside it.
    fireEvent.click(actions);
    expect(actions.getAttribute('aria-expanded')).toBe('true');
    const menu = document.getElementById(actions.getAttribute('aria-controls')!) as HTMLElement;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute('role')).toBeNull();
    expect(within(menu).queryByRole('menu')).toBeNull();
    expect(within(menu).queryByRole('menuitem')).toBeNull();
    const deleteAction = within(menu).getByRole('button', { name: 'Delete this draft' });
    expect(deleteAction.getAttribute('role')).toBeNull();
    expect(within(menu).queryByRole('button', { name: 'Back to drafts' })).toBeNull();
    expect(onMenuClosed).not.toHaveBeenCalled();

    // Arrow keys belong to the page: a disclosure does not take them.
    fireEvent.keyDown(deleteAction, { key: 'ArrowDown' });
    expect(actions.getAttribute('aria-expanded')).toBe('true');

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

  it('keeps one next-step line under the title on every stage, with no quiet Continue foot', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    // One main button on every stage: the next-step line. The old "Continue to" foot buttons are gone.
    for (const tab of ['Brief', 'Draft', 'Authorities', 'Check and download']) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getByRole('tab', { name: tab }).getAttribute('aria-selected')).toBe('true');
      expect(document.querySelectorAll('.next-line')).toHaveLength(1);
      expect(screen.queryByRole('button', { name: /^Continue to/ })).toBeNull();
    }
  });

  it('moves the focus to the new stage tab when the next line\'s button opens another stage', async () => {
    const approvedSection = (key: string) => ({
      sectionId: key, status: 'approved' as const, currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: 'personal_knowledge' }] }],
    });
    const ready: MatterBodyV1 = {
      ...matter(),
      docTypeId: 'petition',
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Invented One', aliases: [], description: '' },
        { id: 'p2', role: 'respondent', order: 2, name: 'Invented Two', aliases: [], description: '' },
      ],
      bareFacts: 'The order was passed on 3 March 2026.',
      facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
        quote: null, createdAt: NOW }],
      sections: { synopsis: approvedSection('synopsis'), facts: approvedSection('facts') } as unknown as MatterBodyV1['sections'],
    };
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, ready)]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    const line = document.querySelector('.next-line') as HTMLElement;
    const button = within(line).getByRole('button', { name: 'Go to Authorities' });
    button.focus();
    fireEvent.click(button);
    const tab = screen.getByRole('tab', { name: 'Authorities' });
    fireEvent.click(tab);
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab);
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
      const draft = screen.getByRole('tab', { name: 'Draft' });
      fireEvent.click(draft);
      await waitFor(() => expect(region.textContent).toBe('Draft'));
    } finally {
      region.remove();
    }
  });

  it('follows the tab the app controls and reports each choice', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    const onStage = vi.fn();
    const props = {
      draftId: 'd1', store, deviceId: DEVICE, templates, relayBaseUrl: 'https://relay.example.com', getIdToken,
      accountKey: 'sub-0001', fetchImpl: noFetch, now, newId, onRelayCall: noRelayCall, onClose: (): void => undefined,
      onStage,
    };
    const view = render(<MatterWorkspace {...props} stage="draft" />);
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('false');
    expect((document.getElementById('panel-draft') as HTMLElement).hidden).toBe(false);

    fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
    expect(onStage).toHaveBeenCalledWith('authorities');
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');

    view.rerender(<MatterWorkspace {...props} stage="authorities" />);
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    expect((document.getElementById('panel-authorities') as HTMLElement).hidden).toBe(false);
    expect((document.getElementById('panel-draft') as HTMLElement).hidden).toBe(true);
  });

  it('opens a tab other than Entry at its top and leaves Entry where it is', async () => {
    const scroll = vi.fn();
    (Element.prototype as unknown as { scrollIntoView: (arg?: unknown) => void }).scrollIntoView = scroll;
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    const header = screen.getByRole('heading', { level: 1, name: TITLE }).closest('.draft-header') as HTMLElement;

    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    // The stage's own panel is scrolled to its top; the sticky header cannot scroll, and the page's scroll padding
    // keeps the panel's top clear of it.
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(document.getElementById('panel-draft'));
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(scroll.mock.instances[0]).not.toBe(header);

    scroll.mockClear();
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    expect(scroll).not.toHaveBeenCalled();
  });

  it('keeps the browser\'s place on Back: a stage changed with a popstate is not scrolled to its top', async () => {
    const scroll = vi.fn();
    (Element.prototype as unknown as { scrollIntoView: (arg?: unknown) => void }).scrollIntoView = scroll;
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    const props = {
      draftId: 'd1', store, deviceId: DEVICE, templates, relayBaseUrl: 'https://relay.example.com', getIdToken,
      accountKey: 'sub-0001', fetchImpl: noFetch, now, newId, onRelayCall: noRelayCall, onClose: (): void => undefined,
    };
    const view = render(<MatterWorkspace {...props} stage="draft" />);
    await screen.findByRole('heading', { level: 1, name: TITLE });
    // The heading can be found before the effect that listens for popstate has run: let the effects finish first.
    await act(async () => { await Promise.resolve(); });
    scroll.mockClear();
    window.dispatchEvent(new PopStateEvent('popstate'));
    view.rerender(<MatterWorkspace {...props} stage="check" />);
    expect(scroll.mock.instances.map((el) => (el as Element | null)?.id ?? '')).toEqual([]);

    // A press on a tab after that still opens its stage at its top.
    fireEvent.pointerDown(document.body);
    view.rerender(<MatterWorkspace {...props} stage="draft" />);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(document.getElementById('panel-draft'));
  });

  it('reads the new words in Hindi too', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, matter())]);
    mount({ store, uiLang: 'hi' });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(screen.getByRole('button', { name: 'अधिक' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'मसौदों पर वापस' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'जाँच और डाउनलोड' }).querySelector('[data-short]')?.getAttribute('data-short')).toBe('डाउनलोड');
    expect(screen.getByRole('tab', { name: 'मसौदा' })).toBeTruthy();
  });
});
