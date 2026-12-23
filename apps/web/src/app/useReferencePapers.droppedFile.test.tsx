// P1-4 HOOK. A file dropped by the switch stays in the alerts when the switch comes back on, until it is cleared,
// the draft changes, or a file of the same name is kept. Every option is made once, outside the render (worker rule 13).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { emptyMatter } from '@arzi/core/matterOps'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { AT, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import type { ReadPaperFile } from '../contractReferencePapers'
import { DEVICE, NOW, fakeStore, meOk, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'
import { useReferencePapers } from './useReferencePapers'

// The workspace's reader is held until the test releases it, so the switch can go off while the file is read.
const gate = vi.hoisted(() => ({ release: null as null | (() => void) }))
vi.mock('../referencePapers/paperFile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../referencePapers/paperFile')>()
  return {
    ...actual,
    readPaperFile: (file: { name: string }, _limits: unknown, own: { id: string; at: string }) => new Promise((resolve) => {
      gate.release = () => resolve({ ok: true as const, texts: new Map([[1, 'Invented words.']]),
        paper: paper({ id: uuid(1), name: file.name, fingerprint: print('h'), addedAt: own.at, unitCount: 1, unread: [] }) })
    }),
  }
})

const limits = { maxPages: 150, maxBytes: 1000 }
const now = (): string => AT
const stored: unknown[] = []
const file = (name: string): File => new File(['invented'], name)
// Each read waits until the test answers it, so the switch can go off while it is being read.
const held = () => {
  const answer: Record<string, () => void> = {}
  const readPaperFile: ReadPaperFile = (one, _limits, own) => new Promise((resolve) => {
    answer[one.name] = () => resolve({ ok: true, texts: new Map([[1, 'Invented words.']]),
      paper: paper({ id: own.id, name: one.name, fingerprint: print(one.name[0]!), unitCount: 1, unread: [] }) })
  })
  const ready = (name: string): Promise<void> => vi.waitFor(() => expect(answer[name]).toBeDefined())
  const send = (name: string): void => { answer[name]!(); delete answer[name] }
  return { readPaperFile, ready, send }
}
const dropped = [{ kind: 'switched_off', name: 'a.pdf' }]

// The file a.pdf is read while the switch goes off, so it is dropped. Returns the hook's controls.
const dropOne = async (ready: (name: string) => Promise<void>, send: (name: string) => void,
  rerender: (props: { draftId: string; enabled: boolean }) => void, result: { current: { add: (files: File[]) => Promise<void> } }) => {
  let adding: Promise<void> = Promise.resolve()
  act(() => { adding = result.current.add([file('a.pdf')]) })
  await ready('a.pdf')
  rerender({ draftId: 'one', enabled: false })
  await act(async () => { send('a.pdf'); await adding })
}

describe('useReferencePapers: a file dropped by the switch', () => {
  it('is not shown while the switch is off and is shown with its name once the switch is back on', async () => {
    const { readPaperFile, ready, send } = held()
    let next = 700
    const newUuid = (): string => uuid(next++)
    const onEntries = vi.fn()
    const { result, rerender } = renderHook(({ draftId, enabled }: { draftId: string; enabled: boolean }) =>
      useReferencePapers({ enabled, draftId, stored, onEntries, limits, readPaperFile, now, newUuid }),
    { initialProps: { draftId: 'one', enabled: true } })
    await dropOne(ready, send, rerender, result)
    expect(result.current.notices).toEqual([])
    rerender({ draftId: 'one', enabled: true })
    expect(result.current.notices).toEqual(dropped)
    expect(onEntries).not.toHaveBeenCalled()
  })

  it('stays through a second switch-off and switch-on and goes with clearNotices', async () => {
    const { readPaperFile, ready, send } = held()
    let next = 800
    const newUuid = (): string => uuid(next++)
    const { result, rerender } = renderHook(({ draftId, enabled }: { draftId: string; enabled: boolean }) =>
      useReferencePapers({ enabled, draftId, stored, onEntries: vi.fn(), limits, readPaperFile, now, newUuid }),
    { initialProps: { draftId: 'one', enabled: true } })
    await dropOne(ready, send, rerender, result)
    rerender({ draftId: 'one', enabled: true })
    rerender({ draftId: 'one', enabled: false })
    rerender({ draftId: 'one', enabled: true })
    expect(result.current.notices).toEqual(dropped)
    act(() => result.current.clearNotices())
    expect(result.current.notices).toEqual([])
  })

  it('goes when the draft changes', async () => {
    const { readPaperFile, ready, send } = held()
    let next = 900
    const newUuid = (): string => uuid(next++)
    const { result, rerender } = renderHook(({ draftId, enabled }: { draftId: string; enabled: boolean }) =>
      useReferencePapers({ enabled, draftId, stored, onEntries: vi.fn(), limits, readPaperFile, now, newUuid }),
    { initialProps: { draftId: 'one', enabled: true } })
    await dropOne(ready, send, rerender, result)
    rerender({ draftId: 'one', enabled: true })
    expect(result.current.notices).toEqual(dropped)
    rerender({ draftId: 'two', enabled: true })
    expect(result.current.notices).toEqual([])
  })

  it('goes when a file of the same name is kept and stays when another file is kept', async () => {
    const { readPaperFile, ready, send } = held()
    let next = 1000
    const newUuid = (): string => uuid(next++)
    const { result, rerender } = renderHook(({ draftId, enabled }: { draftId: string; enabled: boolean }) =>
      useReferencePapers({ enabled, draftId, stored, onEntries: vi.fn(), limits, readPaperFile, now, newUuid }),
    { initialProps: { draftId: 'one', enabled: true } })
    await dropOne(ready, send, rerender, result)
    rerender({ draftId: 'one', enabled: true })
    let other: Promise<void> = Promise.resolve()
    act(() => { other = result.current.add([file('b.pdf')]) })
    await ready('b.pdf')
    await act(async () => { send('b.pdf'); await other })
    expect(result.current.notices).toEqual(dropped)
    let again: Promise<void> = Promise.resolve()
    act(() => { again = result.current.add([file('a.pdf')]) })
    await ready('a.pdf')
    await act(async () => { send('a.pdf'); await again })
    expect(result.current.notices).toEqual([])
  })
})

vi.setConfig({ testTimeout: 20_000 })
const token = (): string => 'fake-id-token'
const clock = (): string => NOW
const nothing = (): void => undefined
const meFetch = (async (input: RequestInfo | URL) => {
  if (String(input).endsWith('/v1/me')) return new Response(JSON.stringify(meOk), { status: 200 })
  return new Response('{}', { status: 500 })
}) as unknown as typeof fetch
const heldPdf = (): File => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'held.pdf', { type: 'application/pdf' })
const ALERT = 'held.pdf was not added. Reference papers were switched off while it was being read. Choose it again.'

beforeEach(() => { vi.stubEnv('VITE_REFERENCE_PAPERS', 'on') })
afterEach(() => { cleanup(); vi.unstubAllEnvs(); gate.release = null })

describe('the dropped file in the workspace', () => {
  it('while the switch is off nothing is shown and after it is switched on the sentence with the file name shows', async () => {
    let idn = 0
    const fake = fakeStore([record({ id: 'd1', title: 'Invented petition' }, { ...emptyMatter() })])
    const view = (on: boolean) => (
      <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={token} accountKey="sub-0001" fetchImpl={meFetch}
        now={clock} newId={() => `id-${++idn}`} onRelayCall={nothing} onClose={nothing} referencePapers={on} />
    )
    const { rerender } = render(view(true))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Brief' })).toBeInTheDocument())
    // The tab can stand before the panel holds its file box, so the test waits for the box itself.
    const input = await waitFor(() => {
      const box = document.querySelector<HTMLInputElement>('#reference-papers input[type=file][multiple]')
      expect(box).not.toBeNull()
      return box!
    })
    await act(async () => { fireEvent.change(input, { target: { files: [heldPdf()] } }) })
    await waitFor(() => expect(gate.release).not.toBeNull())
    rerender(view(false))
    await act(async () => { gate.release!() })
    expect(screen.queryByText(ALERT)).toBeNull()
    rerender(view(true))
    expect(await screen.findByText(ALERT)).toBeInTheDocument()
  })
})
