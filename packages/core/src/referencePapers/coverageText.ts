// P2-3 WORDS. Contract: ./contract.ts. Every word comes from the i18n catalogue (i18n-areas/reference_papers);
// the only things written here are the pattern and the separator between numbers.
import { translate } from '../i18n'
import type { BlockLineFn, CoverageLinesFn, NumberListFn } from './contract'
import type { UiLang } from '../signaturesNext'

/** A run of three or more numbers in a row becomes one range; shorter runs stay as single numbers. */
const RANGE_MIN = 3

const word = (lang: UiLang, key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate(lang, key, params)

export const numberList: NumberListFn = (lang, numbers) => {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b)
  if (sorted.length === 0) return ''
  const parts: string[] = []
  let at = 0
  while (at < sorted.length) {
    let end = at
    while (end + 1 < sorted.length && sorted[end + 1] === (sorted[end] ?? 0) + 1) end += 1
    const first = String(sorted[at])
    const last = String(sorted[end])
    if (end - at + 1 >= RANGE_MIN) {
      parts.push(word(lang, 'reference_papers.list_range', { first, last }))
    } else {
      parts.push(first)
      if (end > at) parts.push(last)
    }
    at = end + 1
  }
  if (parts.length === 1) return parts[0] ?? ''
  return word(lang, 'reference_papers.list_and', {
    list: parts.slice(0, -1).join(', '),
    last: parts[parts.length - 1] ?? '',
  })
}

export const coverageLines: CoverageLinesFn = (lang, coverage, moment) => {
  const kind = coverage.unitKind === 'page' ? 'page' : 'para'
  const first = word(lang, `reference_papers.${moment}_${kind}`, {
    sent: coverage.sentCount,
    total: coverage.total,
  })
  const lines: string[] = [first]
  const listLine = (key: string, list: readonly number[]): void => {
    if (list.length === 0) return
    lines.push(word(lang, key, { list: numberList(lang, list) }))
  }
  listLine('reference_papers.list_not_read', coverage.notRead)
  listLine('reference_papers.list_typed', coverage.typed)
  listLine('reference_papers.list_not_needed', coverage.notNeeded)
  listLine('reference_papers.list_left_out', coverage.leftOut)
  return lines
}

export const blockLine: BlockLineFn = (lang, block) => {
  switch (block.kind) {
    case 'still_reading':
      return word(lang, 'reference_papers.block_reading')
    case 'held':
      return word(lang, 'reference_papers.block_held', {
        name: block.name ?? word(lang, 'reference_papers.no_name'),
      })
    case 'not_read':
      return word(lang, 'reference_papers.block_not_read', {
        name: block.name,
        list: numberList(lang, block.units),
      })
    case 'set_aside':
      return word(lang, 'reference_papers.block_set_aside', { name: block.name, count: block.count })
    case 'file_needed':
      return word(lang, 'reference_papers.block_file_needed', { name: block.name })
  }
}
