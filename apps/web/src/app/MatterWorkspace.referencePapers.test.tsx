// P1-6 and P2-6 WIRING. The it.fails cases wait for their pieces, which take each `.fails` away. The plain cases hold
// today and prove that nothing changes with the switch off (docs/REFERENCE_PAPERS.md).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { emptyMatter } from '@arzi/core/matterOps'
import type { Fact, Party } from '@arzi/core/matter'
import { AT, paper } from '@arzi/core/referencePapers/testPapers'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW, fakeStore, record } from './appFakes'
import { MatterWorkspace } from './MatterWorkspace'

vi.setConfig({ testTimeout: 20_000 })
const HEADING = 'Reference papers'
const WAITS = 'Drafting waits for your reference papers'
// One scanned page, so that nothing of the paper needs the file itself.
const unread = paper({ unitCount: 1, unread: [{ n: 1, status: 'scanned' }] })
const typed = { ...unread, decisions: [{ kind: 'typed' as const, n: 1, text: 'Typed words.', at: AT }] }
const fact: Fact = { id: 'f1', text: 'The notice was served.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: NOW }
const party: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'a teacher' }
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch
const token = (): string => 'fake-id-token'
const now = (): string => NOW
const nothing = (): void => undefined
let idn = 0
const newId = (): string => `id-${++idn}`

/** `lawyer` is the admin's switch as App hands it on; absent stands for off, an error or an older relay. */
const open = async (papers?: unknown[], lawyer?: boolean) => {
  const body = { ...emptyMatter(), parties: [party], facts: [fact], ...(papers === undefined ? {} : { referencePapers: papers }) }
  const fake = fakeStore([record({ id: 'd1', title: 'Invented petition' }, body)])
  render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={token} accountKey="sub-0001" fetchImpl={noFetch} now={now} newId={newId}
    onRelayCall={nothing} onClose={nothing} {...(lawyer === undefined ? {} : { referencePapers: lawyer })} />)
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Brief' })).toBeInTheDocument())
  return fake
}
const pressDraft = async () => {
  fireEvent.click(screen.getByRole('tab', { name: 'Draft' }))
  fireEvent.click((await screen.findAllByRole('button', { name: 'Draft this section' }))[0]!)
}
const switchOn = (): void => { vi.stubEnv('VITE_REFERENCE_PAPERS', 'on') }

beforeEach(() => { idn = 0 })
afterEach(() => { cleanup(); vi.unstubAllEnvs() })

describe('P1-6: the papers in the workspace', () => {
  it('with the switch off nothing is shown and the stored papers stay as they are', async () => {
    const { rows } = await open([unread, 'broken'])
    expect(screen.queryByText(HEADING)).toBeNull()
    expect((rows.get('d1')?.body as Record<string, unknown>).referencePapers).toEqual([unread, 'broken'])
  })

  it('one switch alone shows nothing and keeps the stored papers', async () => {
    const lawyerOnly = await open([unread], true)
    expect(screen.queryByText(HEADING)).toBeNull()
    expect((lawyerOnly.rows.get('d1')?.body as Record<string, unknown>).referencePapers).toEqual([unread])
    cleanup()
    switchOn()
    const buildOnly = await open([unread])
    expect(screen.queryByText(HEADING)).toBeNull()
    expect((buildOnly.rows.get('d1')?.body as Record<string, unknown>).referencePapers).toEqual([unread])
  })

  it('with both switches on shows the list, and a damaged entry does not stop the draft opening', async () => {
    switchOn()
    await open([unread, 'broken'], true)
    expect(screen.getByRole('heading', { name: HEADING })).toBeInTheDocument()
    expect(screen.getByText(/One stored paper is damaged/)).toBeInTheDocument()
  })
})

describe('P2-6: the block at the draft button', () => {
  it('with the switch off a page that was not read changes nothing', async () => {
    await open([unread])
    await pressDraft()
    expect(await screen.findByRole('region', { name: 'What will be sent' })).toBeInTheDocument()
    expect(screen.queryByText(WAITS)).toBeNull()
  })

  it('one switch alone never makes drafting wait', async () => {
    switchOn()
    await open([unread])
    await pressDraft()
    expect(await screen.findByRole('region', { name: 'What will be sent' })).toBeInTheDocument()
  })

  it('with both switches on a case without papers drafts as today', async () => {
    switchOn()
    await open(undefined, true)
    await pressDraft()
    expect(await screen.findByRole('region', { name: 'What will be sent' })).toBeInTheDocument()
  })

  it('a page that was not read stops the preview and says why', async () => {
    switchOn()
    await open([unread], true)
    await pressDraft()
    expect(await screen.findByText(WAITS)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'What will be sent' })).toBeNull()
  })

  it('once every page is resolved the preview opens', async () => {
    switchOn()
    await open([typed], true)
    await pressDraft()
    expect(await screen.findByRole('region', { name: 'What will be sent' })).toBeInTheDocument()
  })

  // Takes back the typed text of page 1 on the Brief stage, so the paper has a page not read again. Taking typed words
  // back asks first, so the button is pressed twice. The Draft stage is shown again afterwards.
  const takeBackTyped = async (): Promise<void> => {
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }))
    const takeBack = screen.getByRole('button', { name: 'Page 1: take this choice back' })
    fireEvent.click(takeBack)
    fireEvent.click(takeBack)
    await waitFor(() => expect(screen.queryByText('Typed words.')).toBeNull())
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }))
  }

  it('Try again after a failed section draft waits too, when a paper changed after the failure', async () => {
    switchOn()
    await open([typed], true)
    await pressDraft()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and send' }))
    await screen.findByRole('button', { name: 'Try again' })
    await takeBackTyped()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(WAITS)).toBeInTheDocument()
  })
})
