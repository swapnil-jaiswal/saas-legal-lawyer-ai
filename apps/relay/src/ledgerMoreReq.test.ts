// Admin page: the more-request ledger, pure (a map of stored values in, a map of writes out). Made-up data only.
import { describe, expect, it } from 'vitest'
import {
  MORE_REQ_NOTE_MAX_CHARS,
  MORE_REQ_PREFIX,
  MORE_REQ_SAME_MS,
  askForMore,
  closeRequest,
  moreReqKey,
  noteOf,
  openRequests,
  readMoreReq,
} from './ledgerMoreReq'
import type { MoreReqAsk, MoreReqRecord, MoreReqResult } from './ledgerMoreReq'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ACC = 'sub-1001'
const OTHER = 'sub-1002'
const KEY = moreReqKey(ACC)
const NOTE = 'More drafts for a long written statement.'
const EMOJI = '\u{1F600}'

const good = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 1, askedMs: NOW, limit: 'drafts', note: NOTE, state: 'open', ...over,
})

/** An in-memory store: writes replace a value, null deletes a key. */
function store(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed))
  const snapshot = () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  const apply = (writes: Map<string, unknown>) => {
    for (const [key, value] of writes) if (value === null) data.delete(key); else data.set(key, value)
  }
  return { data, snapshot, apply }
}

const writesOf = (res: MoreReqResult<MoreReqRecord | null>): Map<string, unknown> => {
  if (!res.ok) throw new Error('expected an ok answer')
  return res.writes
}

describe('constants', () => {
  it('uses the moreReq: key, a 200 code point note and a 10 second repeat window', () => {
    expect(MORE_REQ_PREFIX).toBe('moreReq:')
    expect(moreReqKey(ACC)).toBe('moreReq:sub-1001')
    expect(MORE_REQ_NOTE_MAX_CHARS).toBe(200)
    expect(MORE_REQ_SAME_MS).toBe(10_000)
  })
})

describe('noteOf', () => {
  it('trims and keeps one plain line; empty and blank stay empty', () => {
    expect(noteOf('  Need a larger allowance.  ')).toBe('Need a larger allowance.')
    expect(noteOf('')).toBe('')
    expect(noteOf('   ')).toBe('')
    expect(noteOf('\n\t ')).toBe('')
  })

  it('counts code points so no emoji is cut: 199 and 200 pass, 201 is refused', () => {
    const at200 = EMOJI.repeat(200)
    expect(at200.length).toBe(400)
    expect(noteOf(at200)).toBe(at200)
    expect(noteOf(EMOJI.repeat(201))).toBeNull()
    expect(noteOf('a'.repeat(199) + EMOJI)).toBe('a'.repeat(199) + EMOJI)
    expect(noteOf('a'.repeat(199) + EMOJI + 'b')).toBeNull()
    expect(noteOf('a'.repeat(199))).toBe('a'.repeat(199))
    expect(noteOf('a'.repeat(200))).toBe('a'.repeat(200))
    expect(noteOf('a'.repeat(201))).toBeNull()
    // Marks are removed before counting, so they do not eat into the limit.
    expect(noteOf('\u202A' + at200 + '\u202E')).toBe(at200)
    // The joiners are kept and count as their own code points: 100 Hindi pairs are 200 code points.
    const pairs = 'क\u200D'.repeat(100)
    expect([...pairs].length).toBe(200)
    expect(noteOf(pairs)).toBe(pairs)
    expect(noteOf(pairs + 'क')).toBeNull()
  })

  it('removes control characters and direction marks', () => {
    for (let cp = 0x202A; cp <= 0x202E; cp += 1) {
      expect(noteOf(`Need ${String.fromCodePoint(cp)}more`)).toBe('Need more')
    }
    for (let cp = 0x2066; cp <= 0x2069; cp += 1) {
      expect(noteOf(`Need ${String.fromCodePoint(cp)}more`)).toBe('Need more')
    }
    const direction = ['\u061C', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E',
      '\u2066', '\u2067', '\u2068', '\u2069']
    for (const mark of direction) expect(noteOf(`Need ${mark}more`)).toBe('Need more')
    const invisible = ['\u200B', '\u2060', '\uFEFF', '\u00AD', '\u0000', '\u0007', '\u001B', '\u007F', '\u0085',
      '\u009B', '\t']
    for (const mark of invisible) expect(noteOf(`Need ${mark}more`)).toBe('Need more')
    expect(noteOf('Need\u202E more')).toBe('Need more')
    expect(noteOf('\u202A\u200E Need more \u202C\u2069')).toBe('Need more')
  })

  it('keeps the two joiners Hindi needs, U+200C and U+200D', () => {
    expect(noteOf('क\u200Cख')).toBe('क\u200Cख')
    expect(noteOf('क\u200Dक')).toBe('क\u200Dक')
    expect(noteOf('  क\u200Cख और क\u200Dक  ')).toBe('क\u200Cख और क\u200Dक')
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
    expect(noteOf(family)).toBe(family)
  })

  it('turns line breaks into one space', () => {
    expect(noteOf('First line\nSecond line')).toBe('First line Second line')
    expect(noteOf('First line\r\nSecond line')).toBe('First line Second line')
    expect(noteOf('First line\rSecond line')).toBe('First line Second line')
    expect(noteOf('First line\u2028Second line')).toBe('First line Second line')
    expect(noteOf('First line\u2029Second line')).toBe('First line Second line')
    expect(noteOf('\n  First line  \n')).toBe('First line')
    expect(noteOf('one\ntwo\nthree')).toBe('one two three')
  })

  it('anything that is not a text is null', () => {
    for (const bad of [5, null, undefined, true, {}, ['a'], Symbol('x')]) expect(noteOf(bad)).toBeNull()
  })
})

describe('readMoreReq', () => {
  it('missing reads as null; other keys and other accounts do not count', () => {
    expect(readMoreReq(new Map(), ACC)).toBeNull()
    expect(readMoreReq(new Map([['period:sub-1001', good()]]), ACC)).toBeNull()
    expect(readMoreReq(new Map([[moreReqKey(OTHER), good()]]), ACC)).toBeNull()
    expect(readMoreReq(new Map([[KEY, good()]]), '')).toBeNull()
    expect(readMoreReq(new Map([[KEY, good()]]), 'sub:1001')).toBeNull()
    expect(readMoreReq(new Map([[KEY, good()]]), 42 as unknown as string)).toBeNull()
  })

  it('reads back an open and a done record, each time as a fresh copy', () => {
    const values = new Map<string, unknown>([[KEY, good()]])
    const first = readMoreReq(values, ACC)
    expect(first).toEqual(good())
    if (first !== null) first.note = 'changed'
    expect(readMoreReq(values, ACC)).toEqual(good())
    expect(readMoreReq(new Map([[KEY, good({ state: 'done' })]]), ACC))
      .toEqual(good({ state: 'done' }))
  })

  it('reads the allowed edges: askedMs 0 and the largest safe whole number, limit null, note empty or 200 code points', () => {
    for (const askedMs of [0, 1, Number.MAX_SAFE_INTEGER]) {
      const record = good({ askedMs })
      expect(readMoreReq(new Map([[KEY, record]]), ACC)).toEqual(record)
    }
    const empty = good({ limit: null, note: '' })
    expect(readMoreReq(new Map([[KEY, empty]]), ACC)).toEqual(empty)
    const at200 = good({ note: EMOJI.repeat(200) })
    expect(readMoreReq(new Map([[KEY, at200]]), ACC)).toEqual(at200)
  })

  it('a damaged value of any kind reads as null and never throws', () => {
    const base = good()
    const missing = (field: string): Record<string, unknown> => {
      const copy = { ...base }
      delete copy[field]
      return copy
    }
    const damaged: unknown[] = [
      // Not a plain object.
      'text', 42, null, true, undefined, [], [base], new Map(),
      // Wrong v or no v.
      good({ v: 0 }), good({ v: 2 }), good({ v: '1' }), good({ v: null }), good({ v: undefined }),
      // A missing field.
      missing('v'), missing('askedMs'), missing('limit'), missing('note'), missing('state'),
      // An extra field.
      good({ extra: 1 }), good({ closedMs: NOW }),
      // Wrong type or out of range time.
      good({ askedMs: '1000' }), good({ askedMs: null }), good({ askedMs: true }), good({ askedMs: [] }),
      good({ askedMs: {} }), good({ askedMs: -1 }), good({ askedMs: -0.5 }), good({ askedMs: 1.5 }),
      good({ askedMs: NaN }), good({ askedMs: Infinity }), good({ askedMs: -Infinity }),
      good({ askedMs: Number.MAX_SAFE_INTEGER + 2 }),
      // Wrong limit or note.
      good({ limit: 5 }), good({ limit: {} }), good({ limit: [] }), good({ limit: true }), good({ limit: undefined }),
      good({ note: 5 }), good({ note: null }), good({ note: {} }), good({ note: ['a'] }),
      // A note that was never cleaned, or is too long.
      good({ note: 'one\ntwo' }), good({ note: '\u202Ahi' }), good({ note: '  hi  ' }),
      good({ note: 'a'.repeat(201) }), good({ note: EMOJI.repeat(201) }),
      // Wrong state.
      good({ state: 'closed' }), good({ state: 'OPEN' }), good({ state: 1 }), good({ state: null }),
      good({ state: true }),
    ]
    for (const bad of damaged) {
      const values = new Map<string, unknown>([[KEY, bad]])
      expect(() => readMoreReq(values, ACC)).not.toThrow()
      expect(readMoreReq(values, ACC)).toBeNull()
    }
  })
})

describe('askForMore', () => {
  it('writes a new open request with the cleaned note and leaves the stored map untouched', () => {
    const s = store()
    const before = s.snapshot()
    const res = askForMore(s.data, ACC, { limit: 'drafts', note: '  Need \u202Amore\r\ndrafts  ' }, NOW)
    const expected: MoreReqRecord = { v: 1, askedMs: NOW, limit: 'drafts', note: 'Need more drafts', state: 'open' }
    expect(res).toEqual({ ok: true, value: expected, writes: new Map([[KEY, expected]]) })
    expect(s.snapshot()).toBe(before)
    s.apply(writesOf(res))
    expect(s.data.get(KEY)).toEqual(expected)
    expect(readMoreReq(s.data, ACC)).toEqual(expected)
  })

  it('takes no limit and an empty note; the stored value has exactly five fields', () => {
    const res = askForMore(new Map(), ACC, { limit: null, note: '' }, 0)
    const expected: MoreReqRecord = { v: 1, askedMs: 0, limit: null, note: '', state: 'open' }
    expect(writesOf(res).get(KEY)).toEqual(expected)
    const fields = Object.keys(writesOf(res).get(KEY) as Record<string, unknown>).sort()
    expect(fields).toEqual(['askedMs', 'limit', 'note', 'state', 'v'])
    expect(res.ok && res.value).toEqual(expected)
  })

  it('one open request for each account: a second ask keeps askedMs and replaces note and limit', () => {
    const s = store({ [KEY]: good() })
    const res = askForMore(s.data, ACC, { limit: 'days', note: 'Please raise the days too.' }, NOW + 1_000)
    const expected: MoreReqRecord = {
      v: 1, askedMs: NOW, limit: 'days', note: 'Please raise the days too.', state: 'open',
    }
    expect(res).toEqual({ ok: true, value: expected, writes: new Map([[KEY, expected]]) })
    // Each account keeps its own request.
    const other = askForMore(s.data, OTHER, { limit: 'drafts', note: NOTE }, NOW + 1_000)
    const own = writesOf(other)
    expect([...own.keys()]).toEqual([moreReqKey(OTHER)])
    expect(own.get(moreReqKey(OTHER))).toEqual({ v: 1, askedMs: NOW + 1_000, limit: 'drafts', note: NOTE, state: 'open' })
  })

  it('the same request again at 9999 ms writes nothing; at 10000 ms and 10001 ms it writes, askedMs always kept', () => {
    const cases: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [9_999, 0], [10_000, 1], [10_001, 1]]
    for (const [elapsed, changed] of cases) {
      const s = store({ [KEY]: good() })
      const before = s.snapshot()
      const res = askForMore(s.data, ACC, { limit: 'drafts', note: NOTE }, NOW + elapsed)
      const expected: MoreReqRecord = { v: 1, askedMs: NOW, limit: 'drafts', note: NOTE, state: 'open' }
      expect(res.ok).toBe(true)
      if (!res.ok) continue
      expect(res.value).toEqual(expected)
      expect(res.writes.size).toBe(changed)
      if (changed === 0) expect(s.snapshot()).toBe(before)
      else expect([...res.writes.keys()]).toEqual([KEY])
    }
  })

  it('the same request is compared after cleaning', () => {
    const s = store({ [KEY]: good() })
    const same = askForMore(s.data, ACC, { limit: 'drafts', note: `  ${NOTE}\u202A  ` }, NOW + 9_999)
    expect(writesOf(same).size).toBe(0)
    const later = askForMore(s.data, ACC, { limit: 'drafts', note: `${NOTE}\n` }, NOW + 10_000)
    const writes = writesOf(later)
    expect(writes.size).toBe(1)
    expect(writes.get(KEY)).toEqual({ v: 1, askedMs: NOW, limit: 'drafts', note: NOTE, state: 'open' })
  })

  it('a different note or a different limit replaces at once, keeping askedMs', () => {
    const s = store({ [KEY]: good() })
    const noteChange = askForMore(s.data, ACC, { limit: 'drafts', note: 'Another note.' }, NOW + 1)
    expect(writesOf(noteChange).get(KEY)).toEqual(
      { v: 1, askedMs: NOW, limit: 'drafts', note: 'Another note.', state: 'open' })
    s.apply(writesOf(noteChange))
    const limitChange = askForMore(s.data, ACC, { limit: 'days', note: 'Another note.' }, NOW + 2)
    expect(writesOf(limitChange).get(KEY)).toEqual(
      { v: 1, askedMs: NOW, limit: 'days', note: 'Another note.', state: 'open' })
  })

  it('a request after a closed one opens a new one, with its own askedMs', () => {
    const s = store({ [KEY]: good({ state: 'done' }) })
    const res = askForMore(s.data, ACC, { limit: 'drafts', note: NOTE }, NOW + 500)
    const expected: MoreReqRecord = { v: 1, askedMs: NOW + 500, limit: 'drafts', note: NOTE, state: 'open' }
    expect(writesOf(res).get(KEY)).toEqual(expected)
    // The new request has its own ten second window from its own askedMs.
    const values = new Map<string, unknown>([[KEY, expected]])
    expect(writesOf(askForMore(values, ACC, { limit: 'drafts', note: NOTE }, NOW + 500 + 9_999)).size).toBe(0)
    expect(writesOf(askForMore(values, ACC, { limit: 'drafts', note: NOTE }, NOW + 500 + 10_000)).size).toBe(1)
  })

  it('a damaged stored value throws with the key only, never the note, and writes nothing', () => {
    const damaged: unknown[] = [
      good({ v: 2 }), good({ extra: 1 }), good({ askedMs: -1 }), good({ askedMs: NaN }),
      good({ askedMs: Infinity }), good({ state: 'closed' }), good({ note: 'one\ntwo' }),
      { askedMs: NOW, limit: null, note: NOTE, state: 'open' }, 'text', 42,
    ]
    for (const bad of damaged) {
      const values = new Map<string, unknown>([[KEY, bad]])
      let caught: unknown = null
      try {
        askForMore(values, ACC, { limit: 'drafts', note: 'Fresh note' }, NOW)
      } catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(Error)
      const message = (caught as Error).message
      expect(message).toBe(`usage ledger storage is unreadable: ${KEY}`)
      expect(message).not.toContain(NOTE)
      expect(message).not.toContain('Fresh note')
      expect(values.size).toBe(1)
      expect(readMoreReq(values, ACC)).toBeNull()
    }
  })

  it('a bad account, time or request is bad_request and nothing is written', () => {
    const s = store({ [KEY]: good() })
    const before = s.snapshot()
    const badAccounts: unknown[] = ['', 'a:b', 42, null, undefined, {}, [ACC]]
    for (const account of badAccounts) {
      expect(askForMore(s.data, account as string, { limit: 'drafts', note: 'ok' }, NOW))
        .toEqual({ ok: false, reason: 'bad_request' })
    }
    const badTimes: unknown[] = [-1, -0.5, 1.5, NaN, Infinity, -Infinity, '10', null, undefined]
    for (const nowMs of badTimes) {
      expect(askForMore(s.data, ACC, { limit: 'drafts', note: 'ok' }, nowMs as number))
        .toEqual({ ok: false, reason: 'bad_request' })
    }
    const badAsks: unknown[] = [
      null, 42, 'text', [],
      { limit: 5, note: 'ok' }, { limit: {}, note: 'ok' }, { limit: true, note: 'ok' }, { note: 'ok' },
      { limit: 'drafts', note: 5 }, { limit: 'drafts', note: null }, { limit: 'drafts', note: {} },
      { limit: 'drafts' }, { limit: 'drafts', note: EMOJI.repeat(201) }, { limit: 'drafts', note: 'a'.repeat(201) },
    ]
    for (const req of badAsks) {
      expect(askForMore(s.data, ACC, req as MoreReqAsk, NOW)).toEqual({ ok: false, reason: 'bad_request' })
    }
    expect(s.snapshot()).toBe(before)
    expect(readMoreReq(s.data, ACC)).toEqual(good())
    // The longest note passes: 200 emoji code points, kept whole.
    const at200 = askForMore(new Map(), ACC, { limit: null, note: EMOJI.repeat(200) }, NOW)
    expect(writesOf(at200).get(KEY)).toEqual(
      { v: 1, askedMs: NOW, limit: null, note: EMOJI.repeat(200), state: 'open' })
  })
})

describe('closeRequest', () => {
  it('open becomes done, keeping askedMs, limit and note', () => {
    const s = store({ [KEY]: good() })
    const expected: MoreReqRecord = { v: 1, askedMs: NOW, limit: 'drafts', note: NOTE, state: 'done' }
    const res = closeRequest(s.data, ACC)
    expect(res).toEqual({ ok: true, value: expected, writes: new Map([[KEY, expected]]) })
    s.apply(writesOf(res))
    expect(s.data.get(KEY)).toEqual(expected)
    expect(readMoreReq(s.data, ACC)).toEqual(expected)
  })

  it('a repeat writes nothing and answers the done record', () => {
    const s = store({ [KEY]: good({ state: 'done' }) })
    const before = s.snapshot()
    const res = closeRequest(s.data, ACC)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.writes.size).toBe(0)
      expect(res.value).toEqual({ v: 1, askedMs: NOW, limit: 'drafts', note: NOTE, state: 'done' })
    }
    expect(s.snapshot()).toBe(before)
  })

  it('no request writes nothing and answers null', () => {
    expect(closeRequest(new Map(), ACC)).toEqual({ ok: true, value: null, writes: new Map() })
    const other = new Map<string, unknown>([[moreReqKey(OTHER), good()]])
    const res = closeRequest(other, ACC)
    expect(writesOf(res).size).toBe(0)
    expect(res.ok && res.value).toBeNull()
  })

  it('a request after a closed one opens a new one', () => {
    const values = new Map<string, unknown>([[KEY, good()]])
    const closed = closeRequest(values, ACC)
    values.set(KEY, closed.ok ? closed.value : null)
    expect(readMoreReq(values, ACC)).toEqual(good({ state: 'done' }))
    const res = askForMore(values, ACC, { limit: 'drafts', note: NOTE }, NOW + 2_000)
    const expected: MoreReqRecord = { v: 1, askedMs: NOW + 2_000, limit: 'drafts', note: NOTE, state: 'open' }
    expect(writesOf(res).get(KEY)).toEqual(expected)
    values.set(KEY, res.ok ? res.value : null)
    expect(readMoreReq(values, ACC)).toEqual(expected)
  })

  it('a bad account is bad_request', () => {
    for (const account of ['', 'a:b', 42, null, undefined, {}]) {
      expect(closeRequest(new Map([[KEY, good()]]), account as string)).toEqual({ ok: false, reason: 'bad_request' })
    }
  })

  it('a damaged stored value throws with the key only, never the note', () => {
    const values = new Map<string, unknown>([[KEY, good({ v: 2 })]])
    let caught: unknown = null
    try {
      closeRequest(values, ACC)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    expect((caught as Error).message).toBe(`usage ledger storage is unreadable: ${KEY}`)
    expect((caught as Error).message).not.toContain(NOTE)
    expect(values.get(KEY)).toEqual(good({ v: 2 }))
  })

  it('closing one account leaves another account open', () => {
    const values = new Map<string, unknown>([[KEY, good()], [moreReqKey(OTHER), good()]])
    const res = closeRequest(values, ACC)
    expect(writesOf(res).size).toBe(1)
    expect(readMoreReq(values, OTHER)?.state).toBe('open')
  })
})

describe('openRequests', () => {
  it('returns nothing for no entries', () => {
    expect(openRequests([])).toEqual([])
  })

  it('returns only readable open requests, oldest first, damaged and other entries skipped', () => {
    const entries: [string, unknown][] = [
      [moreReqKey('sub-1003'), good({ askedMs: NOW + 3_000, limit: null, note: 'Third' })],
      [moreReqKey('sub-1002'), good({ askedMs: NOW + 2_000, note: 'Second' })],
      [moreReqKey('sub-1001'), good({ state: 'done' })],
      [moreReqKey('sub-1004'), good({ askedMs: NOW + 1_000, note: 'Fourth' })],
      // Damaged values.
      [moreReqKey('sub-1005'), good({ v: 2, askedMs: NOW - 5_000 })],
      [moreReqKey('sub-1006'), good({ askedMs: -1 })],
      [moreReqKey('sub-1007'), good({ askedMs: NaN })],
      [moreReqKey('sub-1008'), good({ askedMs: Infinity })],
      [moreReqKey('sub-1009'), good({ extra: 1 })],
      [moreReqKey('sub-1010'), { askedMs: NOW, limit: null, note: 'No v', state: 'open' }],
      [moreReqKey('sub-1011'), good({ note: 'one\ntwo' })],
      [moreReqKey('sub-1012'), 'text'],
      [moreReqKey('sub-1013'), good({ state: 'closed' })],
      // Keys that are not one account's request.
      [moreReqKey(''), good()],
      [moreReqKey('sub:1014'), good()],
      ['period:sub-1015', good()],
      ['xmoreReq:sub-1016', good()],
      [42 as unknown as string, good()],
    ]
    const order = entries.map(([key]) => key)
    expect(openRequests(entries)).toEqual([
      { account: 'sub-1004', askedMs: NOW + 1_000, limit: 'drafts', note: 'Fourth' },
      { account: 'sub-1002', askedMs: NOW + 2_000, limit: 'drafts', note: 'Second' },
      { account: 'sub-1003', askedMs: NOW + 3_000, limit: null, note: 'Third' },
    ])
    // The list passed in is left in its own order.
    expect(entries.map(([key]) => key)).toEqual(order)
  })

  it('ties on askedMs go by account', () => {
    const entries: [string, unknown][] = [
      [moreReqKey('sub-1002'), good({ askedMs: NOW })],
      [moreReqKey('sub-1001'), good({ askedMs: NOW, note: 'Tie' })],
    ]
    expect(openRequests(entries).map((one) => one.account)).toEqual(['sub-1001', 'sub-1002'])
  })
})

describe('no thrown error and no refusal carries the note', () => {
  it('a damaged stored value never leaks its note through an error', () => {
    const secret = 'Draft for the party in the connected matter'
    const damaged: unknown[] = [
      { v: 2, askedMs: NOW, limit: null, note: secret, state: 'open' },
      { v: 1, askedMs: NOW, limit: null, note: secret, state: 'open', extra: 1 },
      { v: 1, askedMs: -1, limit: null, note: secret, state: 'open' },
      { v: 1, askedMs: Infinity, limit: null, note: secret, state: 'open' },
      { v: 1, askedMs: NOW, limit: 5, note: secret, state: 'open' },
      { v: 1, askedMs: NOW, limit: null, note: secret, state: 'other' },
      { v: 1, askedMs: NOW, limit: null, note: secret, state: 'open', askedAt: NOW },
    ]
    for (const bad of damaged) {
      const values = new Map<string, unknown>([[KEY, bad]])
      const calls = [
        () => askForMore(values, ACC, { limit: 'drafts', note: 'A second note' }, NOW),
        () => closeRequest(values, ACC),
      ]
      for (const call of calls) {
        let caught: unknown = null
        try {
          call()
        } catch (error) {
          caught = error
        }
        expect(caught).toBeInstanceOf(Error)
        const message = (caught as Error).message
        expect(message).toBe(`usage ledger storage is unreadable: ${KEY}`)
        expect(message).not.toContain(secret)
        expect(message).not.toContain('A second note')
      }
    }
  })

  it('a note that is refused is returned as bad_request with no text in it', () => {
    const secret = 'Draft for the party in the connected matter'
    const tooLong = secret + ' ' + 'x'.repeat(MORE_REQ_NOTE_MAX_CHARS)
    const res = askForMore(new Map(), ACC, { limit: null, note: tooLong }, NOW)
    expect(res).toEqual({ ok: false, reason: 'bad_request' })
    expect(JSON.stringify(res)).not.toContain(secret)
    expect(JSON.stringify(closeRequest(new Map(), ''))).not.toContain(secret)
  })
})
