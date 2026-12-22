// Low finding: Close with dictated text waiting asks the dictation question; the advocate chooses "Close anyway";
// the save is refused and the close-unsaved notice offers "Try again". Try again must not ask the dictation question
// a second time: it goes straight to saving and closing, with the dictated text still left out of the draft.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'
import { emitPiece, resetSpeech, speech } from '../features/dictation/barTestKit'

vi.mock('../features/dictation/browserRecorder', async () =>
  (await import('../features/dictation/barTestState')).browserRecorderModule())
vi.mock('../features/dictation/dictationClient', async () =>
  (await import('../features/dictation/barTestState')).dictationClientModule())

const hook = vi.hoisted(() => ({
  matter: {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'stored text',
    reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [],
    annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
    confirmations: [],
  },
  flush: vi.fn(async (): Promise<unknown> => true),
  dropPending: vi.fn(),
  edit: vi.fn(),
  editWith: vi.fn(),
  reload: vi.fn(async () => undefined),
  dismissNotice: vi.fn(),
}))

vi.mock('./useMatterAutosave', () => ({
  useMatterAutosave: () => ({
    matter: hook.matter,
    saving: false,
    pending: false,
    notice: null,
    conflictCopyId: null,
    unreadable: false,
    edit: hook.edit,
    editWith: hook.editWith,
    flush: hook.flush,
    dropPending: hook.dropPending,
    reload: hook.reload,
    dismissNotice: hook.dismissNotice,
  }),
}))

// Stable functions and objects, made once: a new one on every render could restart the workspace's effects.
const getIdToken = (): string => 'made-up-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];
const dictation = { enabled: true, secondsLeftToday: 600 };

const mount = (onClose: () => void) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1' }, {})]).store}
      deviceId={DEVICE}
      templates={templates}
      relayBaseUrl="https://relay.example.test"
      getIdToken={getIdToken}
      accountKey="sub-0001"
      dictation={dictation}
      fetchImpl={noFetch}
      now={now}
      newId={newId}
      onRelayCall={noRelayCall}
      onClose={onClose}
    />,
  )

const DICTATION_QUESTION = 'Dictated text has not been put in the draft.';
const SAVE_REFUSED = 'Your last change was not saved. The draft is still open.';
const DICTATED = 'made-up dictated words';

/** Focus the facts box and dictate one piece into the bar, where the text waits for the advocate. */
const dictateIntoBar = async (): Promise<void> => {
  const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement;
  await waitFor(() => {
    fireEvent.focus(facts);
    expect(screen.getByText('Dictate into Bare facts')).toBeTruthy();
  });
  speech.autoText = DICTATED;
  fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy());
  await emitPiece();
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy());
};

const NEW_SPEECH = 'made-up later words';

/** Dictate again from the header after the refused save and leave the microphone live, with one piece answered. */
const dictateAgain = async (): Promise<void> => {
  speech.autoText = NEW_SPEECH;
  fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy());
  await emitPiece();
};

/** Dictate, Close anyway, and have the save refused so the close-unsaved notice is up. */
const closeAnywayWithRefusedSave = async (onClose: () => void): Promise<void> => {
  await dictateIntoBar();
  fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
  expect(await screen.findByText(DICTATION_QUESTION)).toBeTruthy();
  hook.flush.mockImplementationOnce(async () => false);
  fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
  expect(await screen.findByText(SAVE_REFUSED)).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
};

/** The dictation question is up, the microphone is stopped and the workspace has not closed. */
const expectQuestionNotClosed = async (onClose: () => void): Promise<void> => {
  expect(await screen.findByText(DICTATION_QUESTION)).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull());
  expect(onClose).not.toHaveBeenCalled();
};

beforeEach(() => {
  resetSpeech();
  window.localStorage.clear();
  window.localStorage.setItem('arzi.dictation.notice', 'seen');
  hook.flush.mockReset()
  hook.flush.mockImplementation(async () => true)
  hook.dropPending.mockReset()
  hook.edit.mockReset()
  hook.editWith.mockReset()
})

afterEach(() => {
  cleanup();
  resetSpeech();
});

describe('MatterWorkspace Close retry after "Close anyway"', () => {
  it('does not ask the dictation question again on Try again after a refused save', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await dictateIntoBar();

    // Close asks about the waiting dictated text; nothing is saved or closed yet.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(await screen.findByText(DICTATION_QUESTION)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(hook.flush).not.toHaveBeenCalled();

    // "Close anyway" starts the save, which is refused: the close-unsaved notice is shown.
    hook.flush.mockImplementationOnce(async () => false);
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
    expect(await screen.findByText(SAVE_REFUSED)).toBeTruthy();
    expect(screen.queryByText(DICTATION_QUESTION)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(hook.flush).toHaveBeenCalledTimes(1);

    // Try again goes straight to the save and the close: the question the advocate already answered is not asked again.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(hook.flush).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(DICTATION_QUESTION)).toBeNull();
    // A plain Close never drops the unsaved change, even after the dictation question was answered.
    expect(hook.dropPending).not.toHaveBeenCalled();

    // The discard chosen with "Close anyway" still holds: the dictated words never entered the draft.
    expect(JSON.stringify(hook.edit.mock.calls)).not.toContain(DICTATED);
    expect(JSON.stringify(hook.editWith.mock.calls)).not.toContain(DICTATED);
  });

  it('asks the dictation question again on a fresh Close once the finished attempt has ended', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await dictateIntoBar();

    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(await screen.findByText(DICTATION_QUESTION)).toBeTruthy();
    hook.flush.mockImplementationOnce(async () => false);
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
    expect(await screen.findByText(SAVE_REFUSED)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    // The workspace stays mounted here (the app would unmount it). "Close anyway" discarded the text it answered
    // for, so a fresh Close asks only about speech recorded since then.
    await dictateIntoBar();
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(await screen.findByText(DICTATION_QUESTION)).toBeTruthy();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks on Close without saving when new speech starts after Close anyway and the refused save', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await closeAnywayWithRefusedSave(onClose);

    // New speech, unheard and unanswered, starts while the close-unsaved notice is up.
    await dictateAgain();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();

    // The old answer does not carry over: the microphone stops and the dictation question is asked.
    fireEvent.click(screen.getByRole('button', { name: 'Close without saving the last change' }));
    await expectQuestionNotClosed(onClose);
    expect(hook.dropPending).not.toHaveBeenCalled();

    // Answering the dictation question for "Close without saving" drops the unsaved change and closes.
    fireEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(hook.dropPending).toHaveBeenCalledTimes(1);
  });

  it('asks on Try again when new speech starts after Close anyway and the refused save', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await closeAnywayWithRefusedSave(onClose);

    await dictateAgain();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await expectQuestionNotClosed(onClose);
  });

  it('asks on the header Back to drafts after Stop when new speech started after Close anyway and the refused save', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await closeAnywayWithRefusedSave(onClose);

    await dictateAgain();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await expectQuestionNotClosed(onClose);
  });

  it('asks Try again again after Go back on new speech that started after Close anyway and the refused save', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await closeAnywayWithRefusedSave(onClose);

    await dictateAgain();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await expectQuestionNotClosed(onClose);

    // Go back keeps the draft open and the unanswered speech pending; Try again asks again instead of closing.
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByText(DICTATION_QUESTION)).toBeNull());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await expectQuestionNotClosed(onClose);
  });

  it('does not let Insert put the text discarded by Close anyway into the draft after the refused save', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await closeAnywayWithRefusedSave(onClose);

    // The discarded text is dropped when "Close anyway" is chosen: nothing is left in the bar to Insert.
    const insert = screen.queryByRole('button', { name: 'Insert into Bare facts' });
    if (insert !== null) fireEvent.click(insert);
    const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement;
    expect(facts.value).not.toContain(DICTATED);
    expect(JSON.stringify(hook.edit.mock.calls)).not.toContain(DICTATED);
    expect(JSON.stringify(hook.editWith.mock.calls)).not.toContain(DICTATED);
    expect(screen.queryByRole('button', { name: 'Insert into Bare facts' })).toBeNull();
  });
});
