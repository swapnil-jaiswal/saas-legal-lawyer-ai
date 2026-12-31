// The reading caller refuses an over-limit file before it reads any bytes, and answers with the plain too-large reason.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { MAX_DOCUMENT_BYTES } from '@arzi/core/reading/contract'
import type { ReadDocumentFile } from '../contractReading'
import { useReading } from './useReading'

const setup = (readFile?: ReadDocumentFile) => renderHook(() => {
  const [readings, setReadings] = useState<ReadingRecord[]>([])
  return useReading({
    relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test',
    fetchImpl: (async () => { throw new Error('no relay call expected') }) as typeof fetch,
    maskMap: buildMaskMap(['Zorvan Quillfeather']), readings, onReadings: setReadings,
    ...(readFile === undefined ? {} : { readFile }),
  })
})

const fakeFile = (size: number, arrayBuffer: () => Promise<ArrayBuffer>) =>
  ({ name: 'invented-big.pdf', type: 'application/pdf', size, arrayBuffer }) as unknown as File

describe('useReading, an over-limit file', () => {
  it('refuses a 26 MB file as too large before arrayBuffer is called', async () => {
    const arrayBuffer = vi.fn(async () => new ArrayBuffer(0))
    const h = setup()
    const outcome = await h.result.current.readFile(fakeFile(26 * 1024 * 1024, arrayBuffer))
    expect(outcome).toEqual({ ok: false, reason: 'too_large' })
    expect(arrayBuffer).not.toHaveBeenCalled()
  })

  it('hands a file at the byte limit to the reader as before', async () => {
    const doc: ReadDocument = { name: 'invented-limit.txt', source: 'text', pages: [] }
    const reader = vi.fn(async () => ({ ok: true as const, doc }))
    const arrayBuffer = vi.fn(async () => new ArrayBuffer(0))
    const h = setup(reader)
    const outcome = await h.result.current.readFile(fakeFile(MAX_DOCUMENT_BYTES, arrayBuffer))
    expect(arrayBuffer).toHaveBeenCalledTimes(1)
    expect(reader).toHaveBeenCalledTimes(1)
    expect(outcome).toEqual({ ok: true, doc })
  })
})
