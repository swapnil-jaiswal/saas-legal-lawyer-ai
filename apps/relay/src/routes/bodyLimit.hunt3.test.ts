// Fault hunt H3: a request body far over the byte limit is refused as soon as the limit is passed, not after the
// whole stream has been read into memory. Same rule the dictation route already keeps.
import { describe, expect, it, vi } from 'vitest'
import type { Env } from '../env'
import type { ModelRouteDeps } from '../signatures'
import type { ReadingRouteDeps } from './reading'
import { handleModel } from './model'
import { handleReading } from './reading'
import { handleReadingEstimate } from './readingEstimate'
import { handleRequestMore } from './requestMore'
import { handleIk } from './ik'

const env = {} as unknown as Env

function hugeRequest(path: string) {
  const chunk = new Uint8Array(64_000).fill(0x61)
  const total = 6_400_000
  let pulled = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled >= total) {
        controller.close()
        return
      }
      pulled += chunk.byteLength
      controller.enqueue(chunk)
    },
  })
  const req = new Request('https://relay.example' + path, {
    method: 'POST',
    headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
    body: stream,
    duplex: 'half',
  } as RequestInit)
  return { req, total, pulled: () => pulled }
}

const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const modelDeps = { respond } as unknown as ModelRouteDeps
const readingDeps = { respond } as unknown as ReadingRouteDeps

describe('oversized bodies: the route stops reading at the byte limit', () => {
  it.each([
    ['/v1/model', (req: Request) => handleModel(req, env, modelDeps)],
    ['/v1/reading', (req: Request) => handleReading(req, env, readingDeps)],
    ['/v1/reading/estimate', (req: Request) => handleReadingEstimate(req, env, readingDeps)],
    ['/v1/me/request-more', (req: Request) => handleRequestMore(req, env, readingDeps)],
  ])('%s refuses 413 without pulling the whole stream', async (path, handle) => {
    const { req, total, pulled } = hugeRequest(path)
    const res = await handle(req)
    expect(res.status).toBe(413)
    expect(await res.text()).toContain('payload_too_large')
    expect(pulled()).toBeGreaterThan(0)
    expect(pulled()).toBeLessThan(total / 2)
  })
})

// Keep the mutating test harness honest: these routes never reach authorize or a ledger on this path.
void vi

describe('oversized bodies: /v1/ik refuses them too', () => {
  it('stops at the byte limit before parse, sign-in or any lookup', async () => {
    const head = new TextEncoder().encode('{"query":"q","page":0}')
    const pad = new Uint8Array(64_000).fill(0x20)
    const total = 6_400_000
    let pulled = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled === 0) {
          pulled += head.byteLength
          controller.enqueue(head)
          return
        }
        if (pulled >= total) {
          controller.close()
          return
        }
        pulled += pad.byteLength
        controller.enqueue(pad)
      },
    })
    const req = new Request('https://relay.example/v1/ik/search', {
      method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: stream, duplex: 'half',
    } as RequestInit)
    const authorize = vi.fn(async () => ({ ok: false as const, response: new Response('{}', { status: 401 }) }))
    const deps = { respond, authorize } as unknown as Parameters<typeof handleIk>[2]
    const res = await handleIk(req, env, deps, 'search')
    expect(res.status).toBe(413)
    expect(authorize).not.toHaveBeenCalled()
    expect(pulled).toBeGreaterThan(0)
    expect(pulled).toBeLessThan(total / 2)
  })
})
