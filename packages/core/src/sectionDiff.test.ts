// Piece N3: the word by word comparison of one section against another text. A word is the unit, the marks say
// added or removed, and a Hindi section reads by its own words. The last cases prove the comparison stays fast on a
// section of 60,000 characters, which is the length a long list of dates and grounds reaches.
import { describe, expect, it } from 'vitest'
import { compareSections, diffWords, wordCount } from './sectionDiff'
import type { DiffRun } from './sectionDiff'

/** Every run as "mark:text", the way a person reads the marks off the screen. */
const marks = (runs: readonly DiffRun[]): string[] =>
  runs.filter((run) => run.text.trim() !== '').map((run) => `${run.change}:${run.text.trim()}`)

/** The words of a text, in order, as a reader hears them. */
const wordList = (text: string): string[] => text.match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu) ?? []

/** The words a side holds, in order: the runs that side keeps, read one run at a time. */
const wordsOf = (runs: readonly DiffRun[], side: 'before' | 'after'): string[] =>
  runs
    .filter((run) => (side === 'before' ? run.change !== 'added' : run.change !== 'removed'))
    .flatMap((run) => wordList(run.text))

describe('diffWords', () => {
  it('says the same text is unchanged, in one run', () => {
    const diff = diffWords('The order was not complied with.', 'The order was not complied with.')
    expect(diff.runs).toEqual([{ change: 'same', text: 'The order was not complied with.' }])
    expect(diff.addedWords).toBe(0)
    expect(diff.removedWords).toBe(0)
    expect(diff.unchanged).toBe(true)
  })

  it('marks a replaced word as removed and added, never as a colour alone', () => {
    const diff = diffWords('The quick order was passed.', 'The slow order was passed.')
    expect(marks(diff.runs)).toEqual(['same:The', 'removed:quick', 'added:slow', 'same:order was passed.'])
    expect(diff.addedWords).toBe(1)
    expect(diff.removedWords).toBe(1)
    expect(diff.unchanged).toBe(false)
  })

  it('marks a word added in the middle and a word added at the end', () => {
    const middle = diffWords('The order was passed.', 'The order was later passed.')
    // One shortest script: "later" is taken in before "passed", which is a place the reader can follow.
    expect(marks(middle.runs)).toEqual(['same:The order was', 'added:later', 'same:passed.'])
    const end = diffWords('The order was passed.', 'The order was passed today.')
    expect(marks(end.runs)).toEqual(['same:The order was passed', 'added:today', 'same:.'])
  })

  it('marks removed words, also when the whole text is new', () => {
    const gone = diffWords('One two three four.', 'One four.')
    expect(marks(gone.runs)).toEqual(['same:One', 'removed:two three', 'same:four.'])
    expect(diffWords('', 'Fresh words here.')).toMatchObject({ addedWords: 3, removedWords: 0, unchanged: false })
    expect(diffWords('Old words here.', '')).toMatchObject({ addedWords: 0, removedWords: 3 })
    expect(diffWords('', '')).toMatchObject({ addedWords: 0, removedWords: 0, unchanged: true })
  })

  it('reads Hindi words as words, with the danda kept on its own side of the mark', () => {
    const diff = diffWords('आदेश का पालन नहीं हुआ।', 'आदेश का पालन अब तक नहीं हुआ।')
    expect(marks(diff.runs)).toEqual(['same:आदेश का पालन', 'added:अब तक', 'same:नहीं हुआ।'])
    expect(diff.addedWords).toBe(2)
    const replaced = diffWords('याचिका स्वीकार की गई।', 'याचिका खारिज की गई।')
    expect(marks(replaced.runs)).toEqual(['same:याचिका', 'removed:स्वीकार', 'added:खारिज', 'same:की गई।'])
  })

  it('holds every word of each side, in order, when the runs are read by side', () => {
    const before = 'एक आदेश दो बार पारित हुआ और उसे चुनौती दी गई।'
    const after = 'एक ही आदेश दो बार पारित हुआ, और उस आदेश को चुनौती दी गई।'
    const diff = diffWords(before, after)
    expect(diff.addedWords + diff.removedWords).toBeGreaterThan(0)
    expect(wordsOf(diff.runs, 'before')).toEqual(wordList(before))
    expect(wordsOf(diff.runs, 'after')).toEqual(wordList(after))
  })

  it('treats a change of spacing alone as unchanged', () => {
    const diff = diffWords('The  order was\npassed.', 'The order was passed.')
    expect(diff.unchanged).toBe(true)
    expect(diff.addedWords).toBe(0)
    expect(diff.removedWords).toBe(0)
  })

  it('keeps the punctuation of the new text where a word is unchanged', () => {
    const diff = diffWords('Order passed.', 'Order passed.')
    expect(diff.runs.map((run) => run.text).join('').trim()).toBe('Order passed.')
  })

  it('marks a comma added as a change, though it adds no word', () => {
    const diff = diffWords('Order passed by the court.', 'Order, passed by the court.')
    expect(diff.unchanged).toBe(false)
    expect(diff.addedWords).toBe(0)
    expect(diff.removedWords).toBe(0)
    expect(marks(diff.runs)).toEqual(['same:Order', 'added:,', 'same:passed by the court.'])
  })

  it('keeps one copy of a repeated word and strikes the other', () => {
    const diff = diffWords('The order was was passed.', 'The order was passed.')
    expect(marks(diff.runs)).toEqual(['same:The order was', 'removed:was', 'same:passed.'])
    expect(diff.removedWords).toBe(1)
  })

  it('counts an amount with an inner comma and a citation with inner dots each as one word', () => {
    const amount = diffWords('The fee was Rs. 500.', 'The fee was Rs. 1,000.')
    expect(amount.addedWords).toBe(1)
    expect(amount.removedWords).toBe(1)
    const citation = diffWords('The order was passed.', 'The order was passed. See A.I.R.')
    expect(citation.addedWords).toBe(2)
    expect(citation.removedWords).toBe(0)
  })

  it('counts the words of a text the way the comparison does', () => {
    expect(wordCount('The order was passed.')).toBe(4)
    expect(wordCount('आदेश का पालन नहीं हुआ।')).toBe(5)
    expect(wordCount('')).toBe(0)
  })
})

describe('compareSections', () => {
  const p = (id: string, text: string): { id: string; text: string } => ({ id, text })

  it('compares a paragraph both sides hold by its own id, word by word', () => {
    const diff = compareSections([p('a', 'One.'), p('b', 'Two words.')], [p('a', 'One changed.'), p('b', 'Two words.')])
    expect(diff.paragraphs.map((paragraph) => `${paragraph.id}:${paragraph.change}`)).toEqual(['a:changed', 'b:same'])
    expect(marks(diff.paragraphs[0]?.words ?? [])).toEqual(['same:One', 'added:changed', 'same:.'])
    expect(diff.unchanged).toBe(false)
  })

  it('pairs a paragraph whose id was renewed by its place, so its words are still compared', () => {
    const diff = compareSections([p('old-1', 'The notice was served.')], [p('new-1', 'The notice was served twice.')])
    expect(diff.paragraphs).toHaveLength(1)
    expect(diff.paragraphs[0]).toMatchObject({ change: 'changed', before: 'The notice was served.',
      after: 'The notice was served twice.' })
    expect(marks(diff.paragraphs[0]?.words ?? [])).toEqual(['same:The notice was served', 'added:twice', 'same:.'])
  })

  it('takes the order of the new text first, then the paragraphs only the old text holds', () => {
    const diff = compareSections([p('a', 'One.'), p('b', 'Two.'), p('c', 'Three.')], [p('c', 'Three.'), p('a', 'One.')])
    expect(diff.paragraphs.map((paragraph) => `${paragraph.id}:${paragraph.change}`)).toEqual(['c:same', 'a:same', 'b:removed'])
    expect(diff.removedWords).toBe(1)
  })

  it('finds nothing to say about two sections with the same paragraphs', () => {
    const diff = compareSections([p('a', 'One.'), p('b', 'Two.')], [p('a', 'One.'), p('b', 'Two.')])
    expect(diff).toMatchObject({ addedWords: 0, removedWords: 0, unchanged: true })
    expect(diff.paragraphs.every((paragraph) => paragraph.change === 'same')).toBe(true)
  })

  it('shows a paragraph only one side holds as added or removed, whole', () => {
    const added = compareSections([p('a', 'One.')], [p('a', 'One.'), p('b', 'Two words.')])
    expect(added.paragraphs[1]).toMatchObject({ id: 'b', before: null, after: 'Two words.', change: 'added' })
    expect(marks(added.paragraphs[1]?.words ?? [])).toEqual(['added:Two words.'])
    expect(added.addedWords).toBe(2)
    const removed = compareSections([p('a', 'One.'), p('b', 'Two words.')], [p('a', 'One.')])
    expect(removed.paragraphs[1]).toMatchObject({ id: 'b', before: 'Two words.', after: null, change: 'removed' })
    expect(marks(removed.paragraphs[1]?.words ?? [])).toEqual(['removed:Two words.'])
    expect(removed.removedWords).toBe(2)
  })
})

describe('a section of 60,000 characters', () => {
  const sentence = (n: number): string =>
    `The order dated the ${n} day of the month was passed without notice and without a reason. `
  const long = (extra: string): string => {
    let text = ''
    for (let n = 0; text.length < 60_000; n += 1) text += sentence(n)
    return text + extra
  }

  it('compares a long section in well under a second', () => {
    const before = long('')
    const after = long('A further line was added by the copyist today.')
    const started = performance.now()
    const diff = diffWords(before, after)
    const took = performance.now() - started
    expect(diff.unchanged).toBe(false)
    expect(took).toBeLessThan(1000)
    expect(before.length).toBeGreaterThanOrEqual(60_000)
  })

  it('stays fast when the two texts have nothing in common', () => {
    const before = long('')
    let after = ''
    for (let n = 0; after.length < 60_000; n += 1) after += `A wholly different sentence number ${n} stands here. `
    const started = performance.now()
    const diff = diffWords(before, after)
    const took = performance.now() - started
    expect(took).toBeLessThan(1500)
    // Every word of each side is still accounted for, whichever way the marks fall.
    expect(wordsOf(diff.runs, 'before')).toEqual(wordList(before))
    expect(wordsOf(diff.runs, 'after')).toEqual(wordList(after))
    expect(diff.addedWords + diff.removedWords).toBeGreaterThan(0)
  })
})
