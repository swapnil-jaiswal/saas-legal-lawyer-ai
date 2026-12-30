// M1: the reference-paper page limit is fixed for reference papers and does not follow the reading panel's live limit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { emptyMatter } from '@arzi/core/matterOps'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import { DEVICE, NOW, fakeStore, meOk, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'

// The reader answers a 45-page PDF and refuses it when the limits handed to it allow fewer pages, as the real one does.
vi.mock('../referencePapers/paperFile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../referencePapers/paperFile')>()
  return {
    ...actual,
    readPaperFile: async (file: { name: string }, limits: { maxPages: number }, own: { id: string; at: string }) => {
      if (limits.maxPages < 45) return { ok: false as const, reason: 'too_many_pages' as const, pageCount: 45 }
      return { ok: true as const, texts: new Map([[1, 'Invented words.']]),
        paper: paper({ id: uuid(1), name: file.name, fingerprint: print('e'), addedAt: own.at, unitCount: 45, unread: [] }) }
    },
  }
})

vi.setConfig({ testTimeout: 20_000 })
const token = (): string => 'fake-id-token'
const now = (): string => NOW
const nothing = (): void => undefined
const meFetch = (async (input: RequestInfo | URL) => {
  if (String(input).endsWith('/v1/me')) return new Response(JSON.stringify(meOk), { status: 200 })
  return new Response('{}', { status: 500 })
}) as unknown as typeof fetch
const pdf45 = (): File => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])], 'forty-five.pdf',
  { type: 'application/pdf' })

beforeEach(() => { vi.stubEnv('VITE_REFERENCE_PAPERS', 'on') })
afterEach(() => { cleanup(); vi.unstubAllEnvs() })

describe('M1: a fixed reference-paper page limit', () => {
  it('the same 45-page PDF is accepted before and after the reading panel opened with pagesPerDocument 40', async () => {
    let idn = 0
    const fake = fakeStore([record({ id: 'd1', title: 'Invented petition' }, { ...emptyMatter() })])
    render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={token} accountKey="sub-0001" fetchImpl={meFetch}
      now={now} newId={() => `id-${++idn}`} onRelayCall={nothing} onClose={nothing} referencePapers />)
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Brief' })).toBeInTheDocument())

    const add = async (): Promise<void> => {
      const input = document.querySelector('#reference-papers input[type=file][multiple]') as HTMLInputElement
      await act(async () => { fireEvent.change(input, { target: { files: [pdf45()] } }) })
    }
    await add()
    expect(await screen.findByText('45 of 45 pages will be sent.', {}, { timeout: 5000 })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove forty-five.pdf' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove forty-five.pdf' }))
    await waitFor(() => expect(screen.queryByText('forty-five.pdf', { selector: '.papers-panel__name' })).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Summarise a document' }))
    expect(await screen.findByText('A PDF, a Word file or a text file, up to 40 pages and 25 MB.')).toBeInTheDocument()

    await add()
    expect(await screen.findByText('45 of 45 pages will be sent.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText(/forty-five\.pdf was not added/)).toBeNull()
  })
})
