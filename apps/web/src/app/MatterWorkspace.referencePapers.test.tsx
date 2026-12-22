// P1-6 and P2-6 WIRING. The it.fails cases wait for their pieces, which take each `.fails` away. The plain cases hold
// today and prove that nothing changes with the switch off (docs/REFERENCE_PAPERS.md).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { emptyMatter } from '@arzi/core/matterOps'
import { translate } from '@arzi/core/i18n'
import type { Fact, Party, SectionDraft } from '@arzi/core/matter'
import { AT, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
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

// P2-6 repair: the gate at each way into drafting, the block notice, the focus after "Show the papers", and the words
// typed for a page while its switch is off.
describe('P2-6 repair: the gate, the notice, the focus and the typed words', () => {
  const parties: Party[] = [party]
  const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'Old ground.', factIds: [], basis: 'records' }] }] }
  let calls: string[] = []
  const recordCalls = (async (u: RequestInfo | URL) => { calls.push(String(u)); return new Response('{}', { status: 500 }) }) as typeof fetch
  const mountCase = (papers: unknown[] | undefined, on: boolean, extra: Record<string, unknown> = {}) => {
    const body = { ...emptyMatter(), parties, facts: [fact], ...(papers === undefined ? {} : { referencePapers: papers }), ...extra }
    const { store, rows } = fakeStore([record({ id: 'd1' }, body)])
    const ui = (lawyer: boolean) => <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={token} accountKey="sub-0001" fetchImpl={recordCalls} now={now} newId={newId}
      onRelayCall={nothing} onClose={nothing} referencePapers={lawyer} />
    const r = render(ui(on))
    return { flip: (v: boolean) => act(async () => { r.rerender(ui(v)) }), rows }
  }
  // The papers as the stored draft holds them now.
  const storedPapers = (rows: Map<string, unknown>): Array<{ name: string; decisions: unknown[] }> =>
    ((rows.get('d1') as { body: Record<string, unknown> }).body.referencePapers ?? []) as Array<{ name: string; decisions: unknown[] }>
  const pause = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  const press = async (e: Element) => { await act(async () => { fireEvent.click(e); await new Promise((r) => setTimeout(r, 30)) }) }
  const btn = (name: string | RegExp) => screen.getByRole('button', { name })
  const tab = (name: string) => press(screen.getByRole('tab', { name }))
  const region = (n: string) => within(screen.getByRole('region', { name: n }))
  const previewShown = () => screen.queryByRole('region', { name: 'What will be sent' }) !== null
  const pageInput = () => document.querySelector('#reference-papers input[type=file][multiple]') as HTMLInputElement
  const dirtyThenRedraft = async () => {
    await press(btn('Edit sections'))
    await press(region('Grounds').getByRole('button', { name: 'Edit' }))
    fireEvent.change(region('Grounds').getByRole('textbox', { name: 'Paragraph text' }), { target: { value: 'My words.' } })
    fireEvent.change(region('Grounds').getByLabelText('Tell Arzi what to change'), { target: { value: 'Shorter' } })
    await press(region('Grounds').getByRole('button', { name: 'Redraft' }))
  }
  beforeEach(() => { calls = []; window.localStorage.clear(); vi.stubEnv('VITE_REFERENCE_PAPERS', 'on') })

  it('Confirm and send waits while a page is still being read', async () => {
    mountCase([typed], true); await pause(); await tab('Draft')
    await press(screen.getAllByRole('button', { name: 'Draft this section' })[0]!)
    expect(previewShown()).toBe(true)
    await tab('Brief')
    const file = new File(['x'], 'slow.txt', { type: 'text/plain' })
    Object.defineProperty(file, 'arrayBuffer', { value: () => new Promise(() => undefined) })
    await act(async () => { fireEvent.change(pageInput(), { target: { files: [file] } }) })
    await tab('Draft')
    const before = calls.length
    await press(btn('Confirm and send'))
    expect(screen.getByText(WAITS)).toBeInTheDocument()
    expect(calls.length).toBe(before)
    expect(previewShown()).toBe(true)
  })

  it('turning the switch on with the preview open makes Confirm and send wait', async () => {
    const { flip } = mountCase([unread], false); await pause(); await tab('Draft')
    await press(screen.getAllByRole('button', { name: 'Draft this section' })[0]!)
    await flip(true)
    await press(btn('Confirm and send'))
    expect(screen.getByText(WAITS)).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('turning the switch on while an unsaved question is open makes the queued draft wait', async () => {
    const { flip } = mountCase([unread], false, { sections: { grounds } }); await pause(); await tab('Draft')
    await dirtyThenRedraft()
    expect(btn('Discard changes')).toBeTruthy()
    await flip(true)
    await press(btn('Discard changes'))
    expect(screen.getByText(WAITS)).toBeInTheDocument()
    expect(previewShown()).toBe(false)
  })

  it('turning the switch on while an unsaved question is open makes the queued send wait', async () => {
    const { flip } = mountCase([unread], false, { sections: { grounds } }); await pause(); await tab('Draft')
    await press(btn('Edit sections'))
    fireEvent.change(region('Grounds').getByLabelText('Tell Arzi what to change'), { target: { value: 'Shorter' } })
    await press(region('Grounds').getByRole('button', { name: 'Redraft' }))
    await press(region('Grounds').getByRole('button', { name: 'Edit' }))
    fireEvent.change(region('Grounds').getByRole('textbox', { name: 'Paragraph text' }), { target: { value: 'My words.' } })
    await press(btn('Confirm and send'))
    await flip(true)
    await press(btn('Discard changes'))
    expect(screen.getByText(WAITS)).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('Try again after an extraction is not held by a blocked Draft press', async () => {
    mountCase([unread], true, { bareFacts: 'The plot was sold in March.' }); await pause()
    await press(btn('Check what will be sent'))
    await press(btn('Confirm and send'))
    expect(btn('Try again')).toBeTruthy()
    await tab('Draft')
    await press(screen.getAllByRole('button', { name: 'Draft this section' })[0]!)
    expect(screen.getByText(WAITS)).toBeInTheDocument()
    await press(btn('Try again'))
    // the failed call was the extraction: its preview sheet must open again
    expect(screen.queryByRole('button', { name: 'Confirm and send' })).not.toBeNull()
  })

  it('the block notice does not come back when the switch goes off and on', async () => {
    const { flip } = mountCase([unread], true); await pause(); await tab('Draft')
    await press(screen.getAllByRole('button', { name: 'Draft this section' })[0]!)
    await flip(false)
    expect(screen.queryByText(WAITS)).toBeNull()
    await flip(true)
    expect(screen.queryByText(WAITS)).toBeNull()
  })

  it('the block notice does not come back when a new file is read after the papers were resolved', async () => {
    mountCase([unread], true); await pause(); await tab('Draft')
    await press(screen.getAllByRole('button', { name: 'Draft this section' })[0]!)
    await tab('Brief')
    await press(btn(/Page 1.*not needed|not needed/i))
    expect(screen.queryByText(WAITS)).toBeNull()
    const file = new File(['x'], 'slow.txt', { type: 'text/plain' })
    Object.defineProperty(file, 'arrayBuffer', { value: () => new Promise(() => undefined) })
    await act(async () => { fireEvent.change(pageInput(), { target: { files: [file] } }) })
    expect(screen.queryByText(WAITS)).toBeNull()
  })

  it('Show the papers moves focus to the papers', async () => {
    mountCase([unread], true); await pause(); await tab('Draft')
    await press(screen.getAllByRole('button', { name: 'Draft this section' })[0]!)
    await press(btn('Show the papers'))
    expect(document.querySelector('#reference-papers')!.contains(document.activeElement)).toBe(true)
  })

  it('Show the papers moves focus to the papers when Brief is already open', async () => {
    mountCase([unread], true); await pause(); await tab('Draft')
    await press(screen.getAllByRole('button', { name: 'Draft this section' })[0]!)
    await tab('Brief')
    await press(btn('Show the papers'))
    expect(document.querySelector('#reference-papers')!.contains(document.activeElement)).toBe(true)
  })

  it('typed words survive the switch going off and on', async () => {
    const { flip } = mountCase([unread], true); await pause()
    const box = () => document.querySelector('#reference-papers textarea') as HTMLTextAreaElement | null
    fireEvent.change(box()!, { target: { value: 'Half typed page.' } })
    await flip(false); await flip(true)
    expect(box()!.value).toBe('Half typed page.')
  })

  // Switch off: the words typed while it was on are still unsaved, and the question asks about them as it does for
  // any other unsaved words. While either switch is off the draft's referencePapers field is never written. Save
  // changes writes nothing, leaves the words in memory only, closes the question and says plainly that the words
  // are kept on this screen and not saved while reference papers are off; Discard changes drops them.
  it('switch off: typed words ask before a stage change; Save changes keeps them on screen and writes nothing', async () => {
    const { flip, rows } = mountCase([unread], true); await pause()
    const before = JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)
    fireEvent.change(document.querySelector('#reference-papers textarea')!, { target: { value: 'Half typed page.' } })
    await flip(false)
    await tab('Draft')
    await press(btn('Save changes'))
    expect(JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)).toBe(before)
    expect((document.querySelector('#reference-papers textarea') as HTMLTextAreaElement).value).toBe('Half typed page.')
    expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
    expect(screen.getByText(translate('en', 'reference_papers.typed_kept_off'))).toBeInTheDocument()
  })

  // M1: after the switches are turned back on, a draft refused because its paper was removed or replaced names that
  // reason and never repeats the kept-while-off note; the live region was on the screen before its words changed.
  it('switch back on: a replaced file says why the words are kept, not that papers are off', async () => {
    const p12 = paper({ unitCount: 13, unread: [{ n: 12, status: 'scanned' }], name: 'gone.pdf' })
    const { flip } = mountCase([p12], true); await pause()
    fireEvent.change(document.querySelector('#reference-papers textarea')!, { target: { value: 'My words' } })
    await flip(false)
    await tab('Draft')
    const liveBefore = document.querySelector('[role="status"][data-save-refused-note]')
    expect(liveBefore).not.toBeNull()
    await press(btn('Save changes'))
    expect(liveBefore).toHaveTextContent(translate('en', 'reference_papers.typed_kept_off'))
    await flip(true)
    expect(screen.queryByText(translate('en', 'reference_papers.typed_kept_off'))).toBeNull()
    const better = new File(['Invented words of the better file.'], 'better.txt', { type: 'text/plain' })
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Replace gone.pdf with a better file'), { target: { files: [better] } })
    })
    await waitFor(() => expect(screen.getByRole('article', { name: 'better.txt' })).toBeInTheDocument())
    await tab('Draft')
    await press(btn('Save changes'))
    expect(screen.queryByText(translate('en', 'reference_papers.typed_kept_off'))).toBeNull()
    expect(screen.getByText(translate('en', 'reference_papers.typed_earlier_file'))).toBeInTheDocument()
  })

  it('the kept-words note goes when the box saves the words after the switch is back on', async () => {
    const p12 = paper({ unitCount: 13, unread: [{ n: 12, status: 'scanned' }], name: 'back.pdf' })
    const { flip, rows } = mountCase([p12], true); await pause()
    fireEvent.change(document.querySelector('#reference-papers textarea')!, { target: { value: 'My words' } })
    await flip(false)
    await tab('Draft')
    await press(btn('Save changes'))
    expect(screen.getByText(translate('en', 'reference_papers.typed_kept_off'))).toBeInTheDocument()
    await flip(true)
    await press(screen.getAllByRole('button', { name: translate('en', 'reference_papers.typed_save') })[0]!)
    await waitFor(() => expect(storedPapers(rows)[0]?.decisions).toEqual([
      expect.objectContaining({ kind: 'typed', n: 12, text: 'My words' }),
    ]))
    expect(screen.queryByText(translate('en', 'reference_papers.typed_kept_off'))).toBeNull()
  })

  // Every other way the hidden panels can ask for a change while the switch is off: none writes the draft's field.
  it('switch off: the hidden decisions and paper list write nothing', async () => {
    const leftOutPaper = paper({ id: uuid(3), name: 'Read paper.pdf', fingerprint: print('c'), unitCount: 2, unread: [] })
    const setAsidePaper = paper({ id: uuid(4), name: 'Set aside.pdf', fingerprint: print('d'), unitCount: 1,
      unread: [{ n: 1, status: 'scanned' }], setAside: [{ kind: 'not_needed', n: 1, at: AT }] })
    const cases: { papers: unknown[]; clicks: (string | RegExp)[]; twice?: number[] }[] = [
      { papers: [unread], clicks: ['Page 1: not needed'] },
      { papers: [leftOutPaper], clicks: ['Page 1: leave out'] },
      { papers: [typed], clicks: ['Page 1: take this choice back'], twice: [0] },
      { papers: [setAsidePaper], clicks: ['Page 1: use this choice again', 'Page 1: delete this choice'] },
    ]
    for (const one of cases) {
      cleanup()
      const { flip, rows } = mountCase(one.papers, true); await pause()
      await flip(false)
      const before = JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)
      for (const [at, name] of one.clicks.entries()) {
        const control = screen.getByRole('button', { name, hidden: true })
        await press(control)
        if (one.twice?.includes(at)) await press(control)
      }
      await pause()
      expect(JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)).toBe(before)
    }
  })

  it('build switch off after it was on: the hidden panel writes nothing', async () => {
    const { flip, rows } = mountCase([unread], true); await pause()
    const before = JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)
    vi.stubEnv('VITE_REFERENCE_PAPERS', '')
    await flip(true)
    await press(screen.getByRole('button', { name: 'Page 1: not needed', hidden: true }))
    await pause()
    expect(JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)).toBe(before)
  })

  it('switch off: the hidden add file input writes nothing', async () => {
    const { flip, rows } = mountCase([unread], true); await pause()
    const before = JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)
    await flip(false)
    const input = document.querySelector('#reference-papers input[type=file][multiple]') as HTMLInputElement
    const file = new File(['Invented words'], 'added.txt', { type: 'text/plain' })
    await act(async () => { fireEvent.change(input, { target: { files: [file] } }) })
    await pause()
    expect(JSON.stringify(((rows.get('d1') as { body: Record<string, unknown> }).body).referencePapers)).toBe(before)
  })

  it('switch off: Discard changes drops the typed words and the stage change goes on', async () => {
    const { flip, rows } = mountCase([unread], true); await pause()
    fireEvent.change(document.querySelector('#reference-papers textarea')!, { target: { value: 'Half typed page.' } })
    await flip(false)
    await tab('Draft')
    await press(btn('Discard changes'))
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true')
    expect(storedPapers(rows)[0]?.decisions).toEqual([])
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
  })

  it('switch off: Back to drafts asks about typed words first', async () => {
    const { flip } = mountCase([unread], true); await pause()
    fireEvent.change(document.querySelector('#reference-papers textarea')!, { target: { value: 'Half typed page.' } })
    await flip(false)
    await press(btn('Back to drafts'))
    expect(btn('Save changes')).toBeTruthy()
  })

  // Removing a paper (confirmed) takes its unsaved page words with it. Words of another paper keep their question.
  const twoPapers = [
    paper({ unitCount: 1, unread: [{ n: 1, status: 'scanned' }], name: 'Paper one.pdf' }),
    paper({ id: uuid(2), name: 'Paper two.pdf', fingerprint: print('b'), unitCount: 1, unread: [{ n: 1, status: 'scanned' }] }),
  ]
  const typeOn = async (name: string, text: string) => {
    const article = screen.getByRole('article', { name })
    await act(async () => { fireEvent.change(article.querySelector('textarea')!, { target: { value: text } }) })
  }
  const removePaper = async (name: string) => {
    await press(btn(`Remove ${name}`))
    await press(btn(`Remove ${name}`))
  }

  it('removing a paper with unsaved words leaves no question behind', async () => {
    switchOn()
    mountCase(twoPapers, true); await pause()
    await typeOn('Paper one.pdf', 'Words for the removed paper.')
    await removePaper('Paper one.pdf')
    await tab('Draft')
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true')
  })

  it('removing a paper keeps the unsaved words of another paper', async () => {
    switchOn()
    const { rows } = mountCase(twoPapers, true); await pause()
    await typeOn('Paper one.pdf', 'Words for the removed paper.')
    await typeOn('Paper two.pdf', 'Words for the kept paper.')
    await removePaper('Paper one.pdf')
    await pause()
    await tab('Draft')
    await press(btn('Save changes'))
    await waitFor(() => expect(storedPapers(rows).map((one) => one.name)).toEqual(['Paper two.pdf']))
    expect(storedPapers(rows)[0]?.decisions).toEqual([expect.objectContaining({ kind: 'typed', n: 1, text: 'Words for the kept paper.' })])
  })
})
