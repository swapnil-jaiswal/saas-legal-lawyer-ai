// Q4, two dictation-bar repairs in the workspace (Opus M2, DeepSeek M5):
// 1. "Show <label>" for a paragraph box brings the box on screen where the advocate is: on the paper in the Reading
//    view (the open editor goes with the advocate between the views), on its card in Edit sections, never under
//    [hidden], so the advocate can see where the dictated words will go.
// 2. "Close without saving the last change" on the close-unsaved notice goes through the same dictation guard as
//    Close: while speech is pending the microphone stops and the advocate is asked; nothing leaves until they say so.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { emptyMatter } from '@arzi/core/matterOps'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'
import { emitPiece, resetSpeech, speech } from '../features/dictation/barTestKit'

vi.mock('../features/dictation/browserRecorder', async () =>
  (await import('../features/dictation/barTestState')).browserRecorderModule())
vi.mock('../features/dictation/dictationClient', async () =>
  (await import('../features/dictation/barTestState')).dictationClientModule())

const hook = vi.hoisted(() => ({
  flush: vi.fn(async (): Promise<unknown> => true),
  dropPending: vi.fn(),
  edit: vi.fn(),
  editWith: vi.fn(),
  reload: vi.fn(async () => undefined),
  dismissNotice: vi.fn(),
}))

// The matter the mocked autosave hands the workspace; set by each test before it renders.
let currentMatter: MatterBodyV1 = emptyMatter()

vi.mock('./useMatterAutosave', () => ({
  useMatterAutosave: () => ({
    matter: currentMatter,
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

// Stable functions, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'made-up-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

const plainMatter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  bareFacts: 'stored text',
})

const matterWithFacts = (): MatterBodyV1 => ({
  ...emptyMatter(),
  sections: {
    facts: {
      sectionId: 'facts',
      status: 'drafted',
      currentRev: 1,
      staleBecause: null,
      revisions: [{
        rev: 1,
        createdAt: NOW,
        instruction: null,
        model: null,
        promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'The order was passed on 3 March 2026.', factIds: [], basis: 'records' }],
      }],
    },
  },
})

/** Focus a box and wait until the header names it as the dictation target. */
const focusNamedBox = async (label: string, expected: string | RegExp): Promise<HTMLTextAreaElement> => {
  const box = (await screen.findByLabelText(label)) as HTMLTextAreaElement
  // BoxDictation attaches its focus listener in an effect after the box renders. Flush that effect, then focus the
  // box once; the header names it when the listener is attached.
  await act(async () => {})
  fireEvent.focus(box)
  await waitFor(() => expect(screen.getByText(expected)).toBeTruthy())
  return box
}

const mount = (onClose: () => void = () => undefined) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1', title: 'Invented dictation writ' }, currentMatter)]).store}
      deviceId={DEVICE}
      templates={templates}
      relayBaseUrl="https://relay.example.test"
      getIdToken={getIdToken}
      accountKey="sub-0001"
      dictation={{ enabled: true, secondsLeftToday: 600 }}
      fetchImpl={noFetch}
      now={now}
      newId={newId}
      onRelayCall={noRelayCall}
      onClose={onClose}
    />,
  )

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
  hook.flush.mockReset()
  hook.flush.mockImplementation(async () => true)
  hook.edit.mockReset()
  hook.editWith.mockReset()
  currentMatter = plainMatter()
})

afterEach(() => {
  cleanup()
  resetSpeech()
})

describe('MatterWorkspace: Show brings a paragraph box on screen where the advocate is', () => {
  it('keeps the Reading view and shows the box on the paper when Show is pressed for a paragraph target', async () => {
    currentMatter = matterWithFacts()
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit sections' }))

    // Open the paragraph editor: its box is the dictation target.
    const facts = await screen.findByRole('region', { name: 'Facts' })
    fireEvent.click(within(facts).getByRole('button', { name: 'Edit' }))
    await focusNamedBox('Paragraph text', /^Dictate into /)

    // The Reading view is chosen: the open editor goes with the advocate to the paper, and the card's is closed.
    fireEvent.click(screen.getByRole('button', { name: 'Reading view' }))
    expect(screen.getByRole('button', { name: 'Reading view' })).toHaveAttribute('aria-pressed', 'true')
    const sheet = () => screen.getByRole('article', { name: 'Reading view' })
    await waitFor(() => expect(within(sheet()).getByLabelText('Paragraph text')).toBeTruthy())
    expect(screen.getAllByLabelText('Paragraph text')).toHaveLength(1)

    // Dictation locks the target, so leaving Draft keeps it and the header offers Show.
    fireEvent.focus(within(sheet()).getByLabelText('Paragraph text'))
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy())
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }))
    const show = await screen.findByRole('button', { name: /^Show .*paragraph/i })
    fireEvent.click(show)

    // Opus M2 still holds (the box is on screen and not under [hidden]), now where the advocate was: on the paper.
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true'))
    expect(screen.getByRole('button', { name: 'Reading view' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Edit sections' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(sheet()).getByLabelText('Paragraph text')).toBeVisible()
    expect(screen.getAllByLabelText('Paragraph text')).toHaveLength(1)
  })

  it('keeps Edit sections and shows the box on its card when the advocate was on the cards', async () => {
    currentMatter = matterWithFacts()
    mount()
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit sections' }))
    const facts = await screen.findByRole('region', { name: 'Facts' })
    fireEvent.click(within(facts).getByRole('button', { name: 'Edit' }))
    await focusNamedBox('Paragraph text', /^Dictate into /)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy())
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Show .*paragraph/i }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true'))
    expect(screen.getByRole('button', { name: 'Edit sections' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('article', { name: 'Reading view' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Facts' })).getByLabelText('Paragraph text')).toBeVisible()
    expect(screen.getAllByLabelText('Paragraph text')).toHaveLength(1)
  })
})

describe('MatterWorkspace: Close without saving goes through the dictation guard', () => {
  it('stops the microphone and asks before leaving when speech is pending', async () => {
    const onClose = vi.fn()
    mount(onClose)
    await focusNamedBox('Bare facts', 'Dictate into Bare facts')

    // Close with no dictation pending: the save is refused and the close-unsaved notice is shown.
    hook.flush.mockImplementationOnce(async () => false)
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(await screen.findByText('Your last change was not saved. The draft is still open.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()

    // Speech is recorded and held in the bar while the notice is up: words not yet in the draft.
    speech.autoText = 'made-up dictated words'
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy())
    await emitPiece()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy())

    // DeepSeek M5: "Close without saving" must not unmount the workspace and drop the speech.
    fireEvent.click(screen.getByRole('button', { name: 'Close without saving the last change' }))
    expect(await screen.findByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()

    // Go back keeps the draft open and the dictation question goes; the text is still held by the bar.
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
    await waitFor(() => expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull())
    expect(onClose).not.toHaveBeenCalled()

    // Pressing it again asks again; only "Close anyway" leaves, after the save is let through.
    fireEvent.click(screen.getByRole('button', { name: 'Close without saving the last change' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Close anyway' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('closes the draft at once when no speech is pending', async () => {
    const onClose = vi.fn()
    mount(onClose)
    await focusNamedBox('Bare facts', 'Dictate into Bare facts')

    hook.flush.mockImplementationOnce(async () => false)
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(await screen.findByText('Your last change was not saved. The draft is still open.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Close without saving the last change' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })
})
