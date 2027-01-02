// The general Myers diff used by the comparison. It reports where two key strings match and stops
// once the edit distance would pass the caller's limit, so a very large block never costs more than its cap.

export interface DiffOp {
  type: 'equal' | 'delete' | 'insert'
  /** Index in the first list for equal and delete. */
  ai?: number
  /** Index in the second list for equal and insert. */
  bi?: number
}

export type DiffResult =
  | { ok: true; ops: DiffOp[] }
  | { ok: false }

const backtrack = (
  trace: readonly Int32Array[],
  lastD: number,
  a: readonly string[],
  b: readonly string[],
  n: number,
  m: number,
): DiffOp[] => {
  let x = n
  let y = m
  const reversed: DiffOp[] = []
  for (let dd = lastD; dd >= 0; dd -= 1) {
    const snap = trace[dd]
    if (snap === undefined) continue
    const at = (k: number): number => snap[k + dd + 1] ?? 0
    const k = x - y
    let prevK: number
    if (k === -dd || (k !== dd && at(k - 1) < at(k + 1))) prevK = k + 1
    else prevK = k - 1
    const prevX = at(prevK)
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      x -= 1
      y -= 1
      reversed.push({ type: 'equal', ai: x, bi: y })
    }
    if (dd > 0) {
      if (x === prevX) {
        y -= 1
        reversed.push({ type: 'insert', bi: y })
      } else {
        x -= 1
        reversed.push({ type: 'delete', ai: x })
      }
    }
  }
  reversed.reverse()
  return reversed
}

const core = (a: readonly string[], b: readonly string[], maxD: number): DiffResult => {
  const n = a.length
  const m = b.length
  if (n === 0 && m === 0) return { ok: true, ops: [] }
  if (Math.abs(n - m) > maxD) return { ok: false }
  if (n === 0) {
    if (m > maxD) return { ok: false }
    const ops: DiffOp[] = []
    for (let i = 0; i < m; i += 1) ops.push({ type: 'insert', bi: i })
    return { ok: true, ops }
  }
  if (m === 0) {
    if (n > maxD) return { ok: false }
    const ops: DiffOp[] = []
    for (let i = 0; i < n; i += 1) ops.push({ type: 'delete', ai: i })
    return { ok: true, ops }
  }
  const limit = maxD
  const width = 2 * limit + 5
  const offset = limit + 2
  const v = new Int32Array(width)
  // V[1] starts at zero, as the plain forward search needs.
  v[offset + 1] = 0
  const trace: Int32Array[] = []
  for (let d = 0; d <= limit; d += 1) {
    const snap = new Int32Array(2 * d + 3)
    for (let k = -d - 1; k <= d + 1; k += 1) snap[k + d + 1] = v[offset + k] ?? 0
    trace.push(snap)
    for (let k = -d; k <= d; k += 2) {
      let x: number
      if (k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0))) {
        x = v[offset + k + 1] ?? 0
      } else {
        x = (v[offset + k - 1] ?? 0) + 1
      }
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) {
        x += 1
        y += 1
      }
      v[offset + k] = x
      if (x >= n && y >= m) {
        const ops = backtrack(trace, d, a, b, n, m)
        return { ok: true, ops }
      }
    }
  }
  return { ok: false }
}

/** Returns the edit script in forward order, or ok false when the distance passes maxD. */
export const myersDiff = (a: readonly string[], b: readonly string[], maxD: number): DiffResult => {
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1
  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) suffix += 1
  const midA = a.slice(prefix, a.length - suffix)
  const midB = b.slice(prefix, b.length - suffix)
  const middle = core(midA, midB, maxD)
  if (!middle.ok) return middle
  const ops: DiffOp[] = []
  for (let i = 0; i < prefix; i += 1) ops.push({ type: 'equal', ai: i, bi: i })
  for (const op of middle.ops) {
    const next: DiffOp = { type: op.type }
    if (op.ai !== undefined) next.ai = op.ai + prefix
    if (op.bi !== undefined) next.bi = op.bi + prefix
    ops.push(next)
  }
  const aBase = a.length - suffix
  const bBase = b.length - suffix
  for (let i = 0; i < suffix; i += 1) ops.push({ type: 'equal', ai: aBase + i, bi: bBase + i })
  return { ok: true, ops }
}
