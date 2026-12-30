// The name questions card: one row for each word with its sentences, the people it may be and the two answers.
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OpenNameWord } from '@arzi/core/caseNameDecisions';
import { UiLangProvider } from '../../i18n/language';
import { SideSheet } from '../../ui/SideSheet';
import { NameQuestionsCard } from './NameQuestionsCard';

const जान = (over: Partial<OpenNameWord> = {}): OpenNameWord => ({
  word: 'जानकी',
  shown: 'जानकी',
  people: ['कमल सागर'],
  visibleParty: null,
  sentences: ['जानकी ने कहा कि बात सच है।'],
  joined: [],
  ...over,
});

const SAGAR: OpenNameWord = {
  word: 'sagar',
  shown: 'SAGAR',
  people: ['Kamal Sagar', 'Meera Sagar'],
  visibleParty: 'Sagar Traders',
  sentences: [
    'SAGAR said the shop was shut.',
    'The notice went to Sagar at the old address.',
    'sagar signed the receipt.',
    'No one met Sagar that day.',
    'The keys stayed with SAGAR.',
  ],
  joined: ['SAGARWAL', 'Sagarika'],
};

const show = (open: OpenNameWord[] = [जान(), SAGAR], lang: 'en' | 'hi' = 'en') => {
  const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
  const view = render(
    <UiLangProvider value={lang}>
      <NameQuestionsCard open={open} {...handlers} />
    </UiLangProvider>,
  );
  return { ...handlers, ...view };
};

afterEach(() => {
  cleanup();
});

describe('NameQuestionsCard', () => {
  it('opens as a dialog with its title focused, the plain line and buttons named with their word', () => {
    show();
    const dialog = screen.getByRole('dialog', { name: 'Is this a person in your case?' });
    expect(dialog).toBeVisible();
    const title = screen.getByRole('heading', { level: 2, name: 'Is this a person in your case?' });
    expect(title).toHaveFocus();
    expect(screen.getByText('Nothing is sent until every word is answered.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Hide in this case: जानकी' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Leave जानकी' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Hide in this case: SAGAR' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Leave SAGAR' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'जानकी' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'SAGAR' })).toBeVisible();
  });

  it('shows three sentences with the word marked, and Show all for the rest', () => {
    const { container } = show([SAGAR]);
    const row = screen.getByRole('heading', { level: 3, name: 'SAGAR' }).closest('li')!;
    expect(within(row).getAllByRole('listitem')).toHaveLength(3);
    expect(row.querySelectorAll('mark')).toHaveLength(3);
    expect([...row.querySelectorAll('mark')].map((one) => one.textContent)).toEqual(['SAGAR', 'Sagar', 'sagar']);
    const more = screen.getByRole('button', { name: 'Show all 5 sentences' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(within(row).getAllByRole('listitem')).toHaveLength(5);
    expect(row.querySelectorAll('mark')).toHaveLength(5);
    const fewer = screen.getByRole('button', { name: 'Show fewer' });
    expect(fewer).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(fewer);
    expect(within(row).getAllByRole('listitem')).toHaveLength(3);
    expect(container.querySelectorAll('ol > li')).toHaveLength(1);
  });

  it('offers no Show all when there are three sentences or fewer', () => {
    show([जान()]);
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull();
  });

  it('shows the people it may be, the visible party note, the shared note and the joined words', () => {
    show();
    expect(screen.getByText('This may be the name of: कमल सागर')).toBeVisible();
    expect(screen.getByText('This may be the name of: Kamal Sagar, Meera Sagar')).toBeVisible();
    expect(screen.getByText('It is also a short name of Sagar Traders, a party named openly in this case.')).toBeVisible();
    expect(screen.getByText('Two or more people you hid have this word: Kamal Sagar, Meera Sagar.')).toBeVisible();
    expect(screen.getByText('It also begins these longer words: SAGARWAL, Sagarika. Hide covers them in this paper only.')).toBeVisible();
  });

  it('shows no party, shared or joined note when the row has none', () => {
    show([जान()]);
    expect(screen.queryByText(/short name of/)).toBeNull();
    expect(screen.queryByText(/Two or more people/)).toBeNull();
    expect(screen.queryByText(/longer words/)).toBeNull();
  });

  it('tells in both languages when the answers could not be saved on this device', () => {
    const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
    render(
      <UiLangProvider value="en">
        <NameQuestionsCard open={[जान()]} storageRefused {...handlers} />
      </UiLangProvider>,
    );
    expect(screen.getByText('These answers could not be saved on this device. They are kept for this session only.')).toBeVisible();
    cleanup();
    render(
      <UiLangProvider value="hi">
        <NameQuestionsCard open={[जान()]} storageRefused {...handlers} />
      </UiLangProvider>,
    );
    expect(screen.getByText('ये जवाब इस डिवाइस पर सहेजे नहीं जा सके। ये केवल इस सत्र के लिए रखे गए हैं।')).toBeVisible();
  });

  it('calls onHide and onLeave with the row word', () => {
    const { onHide, onLeave } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: SAGAR' }));
    expect(onHide).toHaveBeenCalledWith('sagar');
    fireEvent.click(screen.getByRole('button', { name: 'Leave जानकी' }));
    expect(onLeave).toHaveBeenCalledWith('जानकी');
  });

  it('puts Hide all before Cancel, and calls each', () => {
    const { onHideAll, onCancel } = show();
    const hideAll = screen.getByRole('button', { name: 'Hide all' });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(hideAll.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(hideAll);
    expect(onHideAll).toHaveBeenCalledTimes(1);
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('keeps Tab inside the card, gives Shift+Tab from the title to the last button and Escape means Cancel', () => {
    const { onCancel } = show();
    const title = screen.getByRole('heading', { level: 2 });
    expect(title).toHaveFocus();
    fireEvent.keyDown(title, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Hide in this case: जानकी' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('puts the focus back where it was when the card closes', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open';
    document.body.appendChild(opener);
    opener.focus();
    const { unmount } = show();
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('renders nothing when no word is open', () => {
    const { container } = show([]);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('speaks Hindi through the language provider', () => {
    show([जान()], 'hi');
    expect(screen.getByRole('heading', { level: 2, name: 'क्या यह आपके मुकदमे का कोई व्यक्ति है?' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'इस मुकदमे में छिपाएँ: जानकी' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'जानकी छोड़ें' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'सभी छिपाएँ' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'रद्द करें' })).toBeVisible();
  });

  it('says that a place that cannot be hidden must be changed in the text, with no answer to press', () => {
    show([{ ...SAGAR, joined: [], place: 'Sa/gar', stuck: true }]);
    expect(screen.getByText(/Change them in the text and try again: Sa\/gar/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Hide these words here' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hide all' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('says what helps by the text the words stand in: only the draft can be changed', () => {
    show([{ ...SAGAR, joined: [], place: 'Sa/gar', stuck: true, where: 'judgment' }]);
    expect(screen.getByText(/Take that judgment out of the draft, or check the other citations without it\./)).toBeVisible();
    expect(screen.queryByText(/Change them in the text/)).toBeNull();
    cleanup();
    show([{ ...SAGAR, joined: [], place: 'Sa/gar', stuck: true, where: 'document' }]);
    expect(screen.getByText(/That page cannot be read with this name in it\./)).toBeVisible();
    expect(screen.queryByText(/Change them in the text/)).toBeNull();
    cleanup();
    show([{ ...SAGAR, joined: [], place: 'Sa/gar', stuck: true, where: 'draft' }]);
    expect(screen.getByText(/Change them in the text and try again: Sa\/gar/)).toBeVisible();
  });

  it('says that a left word can be hidden later only when that is true of every word asked about', () => {
    const later = /If you choose Leave, you can still hide the word later in the case register/;
    show([जान({ joined: [] })]);
    expect(screen.getByText(later)).toBeVisible();
    for (const rows of [[{ ...SAGAR, joined: ['Sagarwala'] }], [{ ...SAGAR, joined: [], place: 'Sa/gar', stuck: true as const }]]) {
      cleanup();
      show(rows);
      expect(screen.queryByText(later)).toBeNull();
    }
    cleanup();
    const none = vi.fn();
    render(<UiLangProvider value="en"><NameQuestionsCard open={[जान({ joined: [] })]} paperOnly={['जानकी']} onHide={none}
      onLeave={none} onHideAll={none} onCancel={none} /></UiLangProvider>);
    expect(screen.queryByText(later)).toBeNull();
    expect(screen.getByRole('button', { name: 'Hide in this paper: जानकी' })).toHaveTextContent('Hide in this paper');
  });

  it('keeps Shift and Tab inside the card from the word that took the keyboard', () => {
    const none = vi.fn();
    const card = (open: OpenNameWord[]) => (
      <UiLangProvider value="en"><NameQuestionsCard open={open} onHide={none} onLeave={none} onHideAll={none} onCancel={none} /></UiLangProvider>);
    const { rerender } = render(card([SAGAR, जान()]));
    screen.getByRole('button', { name: 'Hide in this case: SAGAR' }).focus();
    rerender(card([जान()]));
    expect(screen.getByRole('heading', { name: 'जानकी' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('gives the keyboard to the words when their Hide was refused and only the advice is left', () => {
    const none = vi.fn();
    const card = (open: OpenNameWord[]) => (
      <UiLangProvider value="en"><NameQuestionsCard open={open} onHide={none} onLeave={none} onHideAll={none} onCancel={none} /></UiLangProvider>);
    const place = { ...SAGAR, joined: [], sentences: [], place: 'Sa/gar' };
    const { rerender } = render(card([place]));
    screen.getByRole('button', { name: 'Hide these words here' }).focus();
    rerender(card([{ ...place, stuck: true }]));
    expect(screen.getByRole('heading', { name: 'SAGAR' })).toHaveFocus();
  });

  it('starts afresh when the same word is asked again with other sentences', () => {
    const none = vi.fn();
    const card = (open: OpenNameWord[]) => (
      <UiLangProvider value="en"><NameQuestionsCard open={open} onHide={none} onLeave={none} onHideAll={none} onCancel={none} /></UiLangProvider>);
    const { rerender } = render(card([SAGAR]));
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5 sentences' }));
    screen.getByRole('button', { name: 'Leave SAGAR' }).focus();
    rerender(card([{ ...SAGAR, sentences: [...SAGAR.sentences.slice(0, 4), 'A new sentence names Sagar.'] }]));
    expect(screen.getByRole('heading', { name: 'SAGAR' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Leave SAGAR' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5 sentences' }));
    expect(screen.getByRole('button', { name: 'Leave SAGAR' })).toBeEnabled();
  });

  it('lets Leave wait until every sentence has been on screen, and says why; Hide never waits', () => {
    const { onLeave } = show([SAGAR, जान()]);
    const leave = screen.getByRole('button', { name: 'Leave SAGAR' });
    expect(leave).toBeDisabled();
    expect(leave).toHaveAccessibleDescription('This word stands in 5 sentences. Read all of them before you choose Leave.');
    expect(screen.getByRole('button', { name: 'Hide in this case: SAGAR' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Leave जानकी' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5 sentences' }));
    expect(leave).toBeEnabled();
    expect(screen.queryByText(/Read all of them/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    fireEvent.click(leave);
    expect(onLeave).toHaveBeenCalledWith('sagar');
  });

  it('waits again when the row comes back with other sentences', () => {
    const { rerender } = show([SAGAR]);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5 sentences' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    const none = vi.fn();
    rerender(<UiLangProvider value="en"><NameQuestionsCard onHide={none} onLeave={none} onHideAll={none} onCancel={none}
      open={[{ ...SAGAR, sentences: [...SAGAR.sentences.slice(0, 4), 'A new sentence names Sagar.'] }]} /></UiLangProvider>);
    expect(screen.getByRole('button', { name: 'Leave SAGAR' })).toBeDisabled();
  });

  it('gives the keyboard to the next word after an answer, never to a button', () => {
    const none = vi.fn();
    const card = (open: OpenNameWord[]) => (
      <UiLangProvider value="en"><NameQuestionsCard open={open} onHide={none} onLeave={none} onHideAll={none} onCancel={none} /></UiLangProvider>);
    const third = जान({ word: 'quenby', shown: 'Quenby' });
    const { rerender } = render(card([जान(), SAGAR, third]));
    screen.getByRole('button', { name: 'Hide in this case: SAGAR' }).focus();
    rerender(card([जान(), third]));
    expect(screen.getByRole('heading', { name: 'Quenby' })).toHaveFocus();
    screen.getByRole('button', { name: 'Leave Quenby' }).focus();
    rerender(card([जान()]));
    expect(screen.getByRole('heading', { name: 'जानकी' })).toHaveFocus();
  });

  const KANWAL: OpenNameWord = {
    word: 'kanwal', shown: 'KANWAL', people: ['Kamal Kanwal'], visibleParty: null,
    sentences: ['KANWAL signed the notice at the chamber.'], joined: [],
  };

  it('stands in front of an open preview sheet: outside its inert branch, with the title focused', () => {
    const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
    render(
      <UiLangProvider value="en">
        <div>
          <button type="button">Background action</button>
          <NameQuestionsCard open={[KANWAL]} {...handlers} />
          <SideSheet open title="Preview" closeLabel="Close" onClose={vi.fn()}>
            <button type="button">Confirm and send</button>
            <p role="alert">Answer the name questions first.</p>
          </SideSheet>
        </div>
      </UiLangProvider>,
    );
    const card = screen.getByRole('dialog', { name: 'Is this a person in your case?' });
    expect(card.closest('[inert]')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Is this a person in your case?' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Hide in this case: KANWAL' }).closest('[inert]')).toBeNull();
    // Everything behind the questions, the preview sheet included, is out of reach while they are open.
    expect(screen.getByRole('button', { name: 'Background action' }).closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm and send' }).closest('[inert]')).not.toBeNull();
  });

  it('makes the page behind inert, keeps focus out of it and closes on Escape from anywhere', () => {
    const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
    render(
      <UiLangProvider value="en">
        <div>
          <button type="button">Background action</button>
          <NameQuestionsCard open={[KANWAL]} {...handlers} />
        </div>
      </UiLangProvider>,
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
    const bg = screen.getByRole('button', { name: 'Background action' });
    expect(bg.closest('[inert]')).not.toBeNull();
    bg.focus();
    expect(document.activeElement).not.toBe(bg);
    // Escape with the focus on <body> (not inside the card) still closes it.
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
  });

  it('closing the card over an open preview sheet leaves the sheet in front, reachable and focused', () => {
    const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
    const onClose = vi.fn();
    const view = render(
      <UiLangProvider value="en">
        <div>
          <button type="button">Bg</button>
          <NameQuestionsCard key="card" open={[KANWAL]} {...handlers} />
          <SideSheet key="sheet" open title="Preview" closeLabel="Close" onClose={onClose}>
            <button type="button">Confirm</button>
          </SideSheet>
        </div>
      </UiLangProvider>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Preview' });
    view.rerender(
      <UiLangProvider value="en">
        <div>
          <button type="button">Bg</button>
          <SideSheet key="sheet" open title="Preview" closeLabel="Close" onClose={onClose}>
            <button type="button">Confirm</button>
          </SideSheet>
        </div>
      </UiLangProvider>,
    );
    const bg = screen.getByRole('button', { name: 'Bg' });
    expect(bg.closest('[inert]')).not.toBeNull();
    expect(sheet.closest('[inert]')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Preview' })).toHaveFocus();
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves Tab to a dialog standing in front of the card', () => {
    const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
    render(
      <UiLangProvider value="en">
        <div>
          <button type="button">Bg</button>
          <NameQuestionsCard open={[KANWAL]} {...handlers} />
        </div>
      </UiLangProvider>,
    );
    const front = document.createElement('div');
    front.setAttribute('role', 'dialog');
    front.setAttribute('aria-modal', 'true');
    const front1 = document.createElement('button');
    front1.textContent = 'Front1';
    const front2 = document.createElement('button');
    front2.textContent = 'Front2';
    front.append(front1, front2);
    document.body.appendChild(front);
    front1.addEventListener('keydown', (event) => {
      if (event.key === 'Tab' && !event.defaultPrevented) front2.focus();
    });
    front1.focus();
    expect(document.activeElement).toBe(front1);
    const notCancelled = fireEvent.keyDown(front1, { key: 'Tab' });
    expect(notCancelled).toBe(true);
    expect(document.activeElement).toBe(front2);
    expect(screen.getByRole('button', { name: 'Hide in this case: KANWAL' })).not.toHaveFocus();
    front.remove();
  });

  it('keeps a sheet opened while the card is open open when the card closes', async () => {
    const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
    const Host = () => {
      const [card, setCard] = useState(true);
      const [sheet, setSheet] = useState(true);
      return (
        <UiLangProvider value="en">
          <div>
            <button type="button">Bg</button>
            {card ? <NameQuestionsCard open={[KANWAL]} {...handlers} /> : null}
            <SideSheet open={sheet} title="Preview" closeLabel="Close" onClose={() => setSheet(false)}>
              <button type="button">Confirm</button>
            </SideSheet>
            <button type="button" onClick={() => setCard(false)}>drop-card</button>
          </div>
        </UiLangProvider>
      );
    };
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'drop-card' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Preview' })).not.toBeNull());
    const sheet = screen.getByRole('dialog', { name: 'Preview' });
    expect(sheet.closest('[inert]')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Preview' })).toHaveFocus();
  });

  it('keeps the open card in front when a sheet opens while focus is on the page body', () => {
    const handlers = { onHide: vi.fn(), onLeave: vi.fn(), onHideAll: vi.fn(), onCancel: vi.fn() };
    const withoutSheet = (
      <UiLangProvider value="en">
        <div>
          <button type="button">Bg</button>
          <NameQuestionsCard open={[KANWAL]} {...handlers} />
        </div>
      </UiLangProvider>
    );
    const view = render(withoutSheet);
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    view.rerender(
      <UiLangProvider value="en">
        <div>
          <button type="button">Bg</button>
          <NameQuestionsCard open={[KANWAL]} {...handlers} />
          <SideSheet open title="Preview" closeLabel="Close" onClose={vi.fn()}>
            <button type="button">Confirm</button>
          </SideSheet>
        </div>
      </UiLangProvider>,
    );
    const card = screen.getByRole('dialog', { name: 'Is this a person in your case?' });
    const sheet = screen.getByRole('dialog', { name: 'Preview' });
    expect(card.closest('[inert]')).toBeNull();
    expect(sheet.closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Preview' })).not.toHaveFocus();
    view.rerender(
      <UiLangProvider value="en">
        <div>
          <button type="button">Bg</button>
          <SideSheet open title="Preview" closeLabel="Close" onClose={vi.fn()}>
            <button type="button">Confirm</button>
          </SideSheet>
        </div>
      </UiLangProvider>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Preview' })).toHaveFocus();
  });

  it('says on the row that a left word is asked about again', () => {
    const none = vi.fn();
    render(<UiLangProvider value="en"><NameQuestionsCard open={[SAGAR, जान()]} answeredBefore={['जानकी']} onHide={none}
      onLeave={none} onHideAll={none} onCancel={none} /></UiLangProvider>);
    const again = screen.getAllByText(/^You left this word before/);
    expect(again).toHaveLength(1);
    expect(again[0]!.closest('li')).toHaveTextContent('जानकी');
  });
});
