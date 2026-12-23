import { describe, expect, it } from 'vitest'
import { leftoverPlaceholders, resolveExportRefs, scrubExportText } from './exportRefs'
import { BLANK_DETAIL } from './parts'
import type { AuthorityEntry } from './citations'

const NOW = '2030-01-10T10:00:00.000Z'
const auth = (id: string, citation: string, passages: string[]): AuthorityEntry => ({
  authority: { id, ikDocId: `ik-${id}`, title: `Invented title ${id}`, citation, court: 'Invented Court', date: null, fetchedAt: NOW },
  source: 'search', addedAt: NOW, identity: 'found',
  passages: passages.map((p, i) => ({ id: p, start: i * 10, end: i * 10 + 5, sha256: 'ab'.repeat(32) })),
})
const AUTH = [auth('a1', 'Invented Citation One', ['p1', 'p2']), auth('a2', 'Invented Citation Two', ['q1'])]
const LABELS = new Map([['f1', 'Z-4'], ['g2', 'Q.']])

describe('resolveExportRefs', () => {
  it('leaves text without markers unchanged', () => {
    expect(resolveExportRefs('Plain invented text.', LABELS, AUTH)).toEqual({ text: 'Plain invented text.', missingRefs: [], citations: [], damaged: [] })
  })

  it('replaces a paragraph reference with its label from the map', () => {
    const r = resolveExportRefs('As stated in para {{para:f1}} above.', LABELS, AUTH)
    expect(r.text).toBe('As stated in para Z-4 above.')
    expect(r.missingRefs).toEqual([])
  })

  it('replaces every paragraph reference, repeated ones too', () => {
    const r = resolveExportRefs('{{para:f1}}, {{para:g2}} and {{para:f1}}', LABELS, AUTH)
    expect(r.text).toBe('Z-4, Q. and Z-4')
    expect(r.text).not.toContain('{{')
  })

  it('turns an unknown paragraph id into a blank to fill in, and lists the id', () => {
    const r = resolveExportRefs('See para {{para:zz9}} and {{para:f1}}.', LABELS, AUTH)
    expect(r.text).toBe(`See para ${BLANK_DETAIL} and Z-4.`)
    expect(r.text).not.toContain('[?]')
    expect(r.missingRefs).toEqual(['zz9'])
  })

  it('replaces a citation marker with the authority citation text from the list', () => {
    const r = resolveExportRefs('Relied on {{cite:a2#q1}}.', LABELS, AUTH)
    expect(r.text).toBe('Relied on Invented Citation Two.')
    expect(r.citations).toEqual([{ authorityId: 'a2', passageId: 'q1', unresolved: false }])
  })

  it('reports citations in the order they appear', () => {
    const r = resolveExportRefs('{{cite:a2#q1}} then {{cite:a1#p2}}', LABELS, AUTH)
    expect(r.citations.map((c) => `${c.authorityId}#${c.passageId}`)).toEqual(['a2#q1', 'a1#p2'])
    expect(r.text).toBe('Invented Citation Two then Invented Citation One')
  })

  it('prints a blank for a citation whose authority is not on the list, never an empty gap or a token', () => {
    const r = resolveExportRefs('Relied on {{cite:zz#p1}} here.', LABELS, AUTH)
    expect(r.citations).toEqual([{ authorityId: 'zz', passageId: 'p1', unresolved: true }])
    expect(r.text).toBe(`Relied on ${BLANK_DETAIL} here.`)
    expect(r.text).not.toContain('{{')
    expect(r.text).not.toContain('cite:')
  })

  it('unwraps a typed pair of double brackets, keeping the words inside, and reports it', () => {
    const r = resolveExportRefs('The extract [[note]] follows and [[another note]] too.', LABELS, AUTH)
    expect(r.text).toBe('The extract note follows and another note too.')
    expect(r.damaged.length).toBe(2)
  })

  it('removes a half token and a lone bracket from the text, keeping the words around them', () => {
    const half = resolveExportRefs('The passage reads {{cite:a1#p1 and the rest follows.', LABELS, AUTH)
    expect(half.text).not.toMatch(/\{\{|\}\}/)
    expect(half.text).toContain('The passage reads')
    expect(half.text).toContain('and the rest follows.')
    expect(half.damaged.length).toBeGreaterThan(0)
    const alone = resolveExportRefs('A close ]] and an open [[ here.', LABELS, AUTH)
    expect(alone.text).toBe('A close  and an open  here.')
    expect(alone.damaged.length).toBeGreaterThan(0)
  })

  it('leaves no brace or bracket delimiter in any shape of broken token', () => {
    const shapes = [
      'a {{para:zz9}} b', 'a {{cite:a1#p1', 'a [[open', 'a close]] b', 'a ]] b', 'a [[ b',
      'a {{', 'a }} b', 'a {{ {{deep}} }} b', 'a [[one [[two]] three]] b', '{{}}]', '[[{{para:f1}}]]',
      '{{cite:a1#p1}}{{para:}}', '[[note]]{{unknown}}]]',
    ]
    for (const shape of shapes) {
      const r = resolveExportRefs(shape, LABELS, AUTH)
      expect(r.text, shape).not.toMatch(/\{\{|\}\}|\[\[|\]\]/)
      expect(r.text, shape).not.toContain('?]')
    }
  })

  it('keeps the words inside a nested or long bracket run, so nothing typed is lost', () => {
    const r = resolveExportRefs('one [[two [[three]] four]] five', LABELS, AUTH)
    expect(r.text).toBe('one two three four five')
  })

  it('turns a half paragraph marker into one blank with no brace left', () => {
    const half = resolveExportRefs('The order was passed. {{para:a}', new Map(), [])
    expect(half.text).toBe(`The order was passed. ${BLANK_DETAIL}`)
    expect(half.text).not.toMatch(/[{}]/)
    expect(half.damaged).toEqual(['{{\u2026}}'])
  })

  it('resolves a paragraph marker inside extra braces and reports the extra braces', () => {
    const nested = resolveExportRefs('The order was passed. {{{para:a}}}', new Map([['a', '12']]), [])
    expect(nested.text).toBe('The order was passed. 12')
    expect(nested.damaged.length).toBeGreaterThan(0)
  })

  it('resolves a marker with two extra closing braces and reports the damage', () => {
    const r = resolveExportRefs('A {{para:a}}}} B', new Map([['a', '12']]), [])
    expect(r.text).toBe('A 12 B')
    expect(r.damaged).toEqual(['{{\u2026}}'])
  })

  it('leaves no brace when two or more extra braces wrap a marker', () => {
    for (const input of ['A {{{{para:a}}}} B', 'A {{{{para:a}} B']) {
      const r = resolveExportRefs(input, new Map([['a', '12']]), [])
      expect(r.text, input).not.toMatch(/[{}]/)
      expect([`A ${BLANK_DETAIL} B`, 'A 12 B'], input).toContain(r.text)
      expect(r.damaged.length, input).toBeGreaterThan(0)
    }
  })

  it('damaged text next to a good reference still gets its blank and its report', () => {
    const r = resolveExportRefs('Para {{para:f1}} and {{para: and [[note]]', LABELS, AUTH)
    expect(r.text).toContain('Para Z-4')
    expect(r.text).toContain('note')
    expect(r.text).not.toMatch(/\{\{|\}\}|\[\[|\]\]/)
    expect(r.damaged.length).toBeGreaterThan(0)
  })

  it('reports leftover brace and bracket fragments as damaged', () => {
    for (const bad of ['broken {{para:f1 tail', 'stray }} here', 'open [[ link', 'close ]] link']) {
      const r = resolveExportRefs(bad, LABELS, AUTH)
      expect(r.damaged.length, bad).toBeGreaterThan(0)
    }
  })

  it('reports a damaged fragment next to a good reference without losing the good one', () => {
    const r = resolveExportRefs('Para {{para:f1}} and {{para:', LABELS, AUTH)
    expect(r.text).toContain('Para Z-4')
    expect(r.damaged.length).toBeGreaterThan(0)
  })

  it('leaves model-typed numbers as typed', () => {
    const t = '1. The invented petitioner says (a) this and 2. that, as in para 3.'
    expect(resolveExportRefs(t, LABELS, AUTH).text).toBe(t)
  })

  it('leaves no {{ when nothing is missing or damaged', () => {
    const r = resolveExportRefs('{{para:g2}} {{cite:a1#p1}} {{para:f1}}', LABELS, AUTH)
    expect(r.missingRefs).toEqual([])
    expect(r.damaged).toEqual([])
    expect(r.text).not.toMatch(/\{\{|\}\}/)
  })

  it('resolves a paragraph id that contains a hyphen', () => {
    const r = resolveExportRefs('See {{para:f-1}}.', new Map([['f-1', '12']]), AUTH)
    expect(r.text).toBe('See 12.')
    expect(r.missingRefs).toEqual([])
  })

  it('prints a paragraph label exactly as the map gives it, whatever its letter case', () => {
    const r = resolveExportRefs('See {{para:q-2}}.', new Map([['q-2', 'para 3(b)']]), AUTH)
    expect(r.text).toBe('See para 3(b).')
  })

  it('prints one whole placeholder longer than twelve characters as one blank with no brace left', () => {
    const r = resolveExportRefs('Dated {{a_very_long_unknown_placeholder_name}} here.', LABELS, AUTH)
    expect(r.text).toBe(`Dated ${BLANK_DETAIL} here.`)
    expect(r.damaged).toEqual(['{{\u2026}}'])
  })

  it('lists a missing paragraph id once when it is referenced twice', () => {
    const r = resolveExportRefs('{{para:zz}} and {{para:zz}}', LABELS, AUTH)
    expect(r.missingRefs).toEqual(['zz'])
  })

  it('does not mutate the labels or the authority list', () => {
    const labels = new Map(LABELS); const list = structuredClone(AUTH)
    resolveExportRefs('{{para:f1}} {{para:zz}} {{cite:a1#p1}} {{cite:zz#q}}', labels, list)
    expect([...labels]).toEqual([...LABELS])
    expect(list).toEqual(AUTH)
  })
})

describe('scrubExportText', () => {
  it('leaves plain text exactly as typed', () => {
    for (const t of ['', 'Plain invented text.', 'a [ b ] c { d } e', 'Mirel & Zorvan \u0928\u092e\u0938\u094d\u0924\u0947']) {
      expect(scrubExportText(t)).toEqual({ text: t, removed: [] })
    }
  })

  it('turns a whole placeholder into the blank an advocate fills in', () => {
    const r = scrubExportText('Dated this {{date}} at {{place}}.')
    expect(r.text).toBe(`Dated this ${BLANK_DETAIL} at ${BLANK_DETAIL}.`)
    expect(r.removed.length).toBe(2)
  })

  it('turns a half token into one blank, not into a fragment of a token', () => {
    const r = scrubExportText('Relied on {{cite:a1#p1 and closed.')
    expect(r.text).toBe(`Relied on ${BLANK_DETAIL} and closed.`)
    expect(r.removed.length).toBe(1)
  })

  it('removes a bracket pair as brackets only, keeping the words inside', () => {
    expect(scrubExportText('a [[two words]] b').text).toBe('a two words b')
    expect(scrubExportText('[[note]]').text).toBe('note')
  })

  it('removes every delimiter shape, including nested and unbalanced ones', () => {
    const shapes = ['{{a}}', '{{a', 'a}}', '[[a', 'a]]', '[[a]]', '{{a}}}', '[[a]]]', '{{ {{a}} }}', '[[ [[a]] ]]', 'x{{a}}y[[b]]z'];
    for (const s of shapes) {
      const r = scrubExportText(s)
      expect(r.text, s).not.toMatch(/\{\{|\}\}|\[\[|\]\]/)
      expect(r.removed.length, s).toBeGreaterThan(0)
    }
  })

  it('is idempotent even when removing one delimiter brings two others together', () => {
    for (const s of ['{[]][\\? x', '{{[[a]]}}', 'a[[b]]]]c', '[[{{', ']]{{', '[[[[', ']]]]', '{{}}{{']) {
      const once = scrubExportText(s)
      expect(once.text, s).not.toMatch(/\{\{|\}\}|\[\[|\]\]/)
      expect(scrubExportText(once.text), s).toEqual({ text: once.text, removed: [] })
    }
  })

  it('is idempotent: scrubbing a scrubbed text changes nothing more', () => {
    for (const s of ['{{a}}', '{{a', 'a}}', '[[a]]', 'a [[b]] {{c}} d']) {
      const once = scrubExportText(s)
      expect(scrubExportText(once.text)).toEqual({ text: once.text, removed: [] })
    }
  })
})

// ---- what would print as a placeholder, read before any text is written ---------------------------------------
describe('leftoverPlaceholders', () => {
  it('names the words the app itself writes where it took a citation out', () => {
    expect(leftoverPlaceholders(['The court doubted [citation', 'removed] here.'].join(' '))).toEqual(['citation_removed'])
    expect(leftoverPlaceholders('[ Citation   Removed ]')).toEqual(['citation_removed'])
  })

  it('names a marker the export cannot settle, whole or half', () => {
    expect(leftoverPlaceholders('See {{the marker}} here.')).toEqual(['marker'])
    expect(leftoverPlaceholders('See {{cite:a1#p here.')).toEqual(['marker'])
    expect(leftoverPlaceholders('See {{para:}} and {{}} here.')).toEqual(['marker'])
  })

  it('leaves a marker that resolves, a blank line to fill in by hand, and plain words alone', () => {
    expect(leftoverPlaceholders('See {{para:g-1}} and {{cite:a1#p1}} here.')).toEqual([])
    expect(leftoverPlaceholders('Dated this __________ at __________.')).toEqual([])
    expect(leftoverPlaceholders('Plain invented words, and a comma.')).toEqual([])
    expect(leftoverPlaceholders('')).toEqual([])
  })
})
