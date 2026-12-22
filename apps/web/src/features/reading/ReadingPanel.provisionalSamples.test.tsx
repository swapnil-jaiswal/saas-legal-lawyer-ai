// The provisional P0 public order and P9 reference paper go through the reading panel: both invented files are picked,
// the second picker appears under Review, the masked pages of both are previewed under their own groups, and one
// Confirm hands the panel both documents. Invented names and text only.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument } from '@arzi/core/reading/contract'
import { maskDocument } from '@arzi/core/reading/docMask'
import { documentFromParagraphs } from '@arzi/core/reading/pageText'
import type { ReadingPanelProps } from '../../contractReading'
import { ReadingPanel } from './ReadingPanel'

interface SampleEntry { id: string; planItem: string; file: string; name: string; source: 'text'; provisional: boolean }

const SAMPLES = join(dirname(fileURLToPath(new URL(import.meta.url))), '..', '..', '..', '..', '..', 'samples',
  'reference-papers')
const manifest = JSON.parse(readFileSync(join(SAMPLES, 'manifest.json'), 'utf8')) as { samples: SampleEntry[] }
const entry = (planItem: string): SampleEntry => {
  const found = manifest.samples.find((sample) => sample.planItem === planItem)
  if (found === undefined) throw new Error(`no sample for ${planItem}`)
  return found
}
const textOf = (sample: SampleEntry): string => readFileSync(join(SAMPLES, sample.file), 'utf8')
const paragraphsOf = (sample: SampleEntry): string[] =>
  textOf(sample).split(/\r?\n[ \t]*\r?\n/).map((part) => part.trim()).filter((part) => part !== '')
const docOf = (sample: SampleEntry): ReadDocument =>
  documentFromParagraphs(sample.name, sample.source, paragraphsOf(sample))

const t = (key: string) => key
const REF_LABEL = /reading\.reference_label|second paper to compare/i
const REF_GROUP = /^(reading\.reference_preview|second paper)$/i
const NAMES = ['Zorvan Quillfeather', 'Mirel Tandakar', 'Mirelda Thornbrook']
const MAP = buildMaskMap(NAMES)
const p0 = entry('P0')
const p9 = entry('P9')
const ORDER = docOf(p0)
const REFERENCE = docOf(p9)
const mainFile = new File([textOf(p0)], p0.name, { type: 'text/plain' })
const refFile = new File([textOf(p9)], p9.name, { type: 'text/plain' })

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async (file: File) => ({ ok: true as const, doc: file.name === p9.name ? REFERENCE : ORDER })),
  preview: vi.fn((doc: ReadDocument) => {
    const masked = maskDocument(doc, MAP, [])
    return { pages: masked.pages, unmaskedHits: masked.unmaskedHits }
  }),
  ...o,
})

const pickMain = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), mainFile)
}

describe('ReadingPanel: the provisional P0 and P9 samples', () => {
  it('reads both samples through Review and hands over the order and the reference paper', async () => {
    const p = props()
    await pickMain(p)
    expect(screen.queryByLabelText(REF_LABEL)).toBeNull()
    await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
    await userEvent.upload(screen.getByLabelText(REF_LABEL), refFile)
    expect(p.readFile).toHaveBeenCalledWith(mainFile)
    expect(p.readFile).toHaveBeenCalledWith(refFile)
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).toContain('served a show-cause notice on [[PARTY_1]]')
    expect(region.textContent).toContain('notice was served on [[PARTY_1]] on 3 January 2099')
    expect(screen.getByText(REF_GROUP)).toBeTruthy()
    const ticks = screen.queryAllByRole('checkbox')
    expect(ticks.length).toBeLessThanOrEqual(1)
    if (ticks[0] !== undefined) await userEvent.click(ticks[0])
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(p.onRun).toHaveBeenCalledTimes(1)
    expect(vi.mocked(p.onRun).mock.calls[0]?.[0]).toEqual({ doc: ORDER, docHidden: [], task: 'review',
      refDoc: REFERENCE })
  })
})
