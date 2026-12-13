// Release check contract chosen for this test (scripts/release-check.mjs):
//   export async function runReleaseCheck({ build, template, samples, expected, update }): Promise<Report>
//     build:    path of an ES module exporting buildParts(matter, template) → Record<partName, xml> | Map, or
//               { parts, blocked } where blocked names the reasons the export gate refused a document kind, sync or
//               async. The real build functions plug in here through scripts/release-build.mjs.
//     template: path of a template JSON file, passed to buildParts as parsed JSON.
//     samples:  directory of sample matters (*.json). expected: directory of the stored XML for each sample, one file
//               per part under <expected>/<sample>/<part>.xml, pretty-printed one element per line.
//     update:   true stores the current XML as expected and reports ok. A sample the gate blocks stores no file.
//   Report: { ok: boolean; samples: { name: string; deterministic: boolean; missing: boolean; blocked?: string[];
//     changes: { part: string; element: string; attribute: string | null }[];
//     diffs?: { part: string; modified: { sign: '-' | '+'; text: string }[]; omitted: number }[] }[];
//     problems?: string[] }[]
//     name is the sample file name without .json; every sample is built twice and must give identical XML;
//     missing: no stored XML for a sample that does build (never a pass); a change names the part, the element (tag
//     name) and the attribute that differs, or attribute null when text or structure differs. blocked: the gate's
//     reasons, reported and not a failure by itself; stored XML the sample no longer produces is a change. invalid:
//     the sample's own data does not hold together (a stored confirmation that no longer matches the draft, or a
//     passage that is not marked), which always fails. problems: the sample set itself is wrong (a sample listed as
//     required is missing, an input is not in the list, or stored XML belongs to no input), which always fails.
//   CLI: node scripts/release-check.mjs --build <module> --template <file> --samples <dir> --expected <dir> [--update]
//     exit 0 when ok, 1 otherwise; a failing sample prints the sample, the part and at most twenty differing lines;
//     a passing run prints "release-check: ok".
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

interface Change { part: string; element: string; attribute: string | null }
interface DiffRow { sign: '-' | '+'; text: string }
interface SampleReport { name: string; deterministic: boolean; missing: boolean; blocked?: string[]; invalid?: string[]
  changes: Change[]; diffs?: { part: string; modified: DiffRow[]; omitted: number }[] }
interface Report { ok: boolean; samples: SampleReport[]; problems?: string[] }
interface Opts { build: string; template: string; samples: string; expected: string; update?: boolean }

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const scriptPath = join(root, 'scripts/release-check.mjs')
const realBuild = join(root, 'scripts/release-build.mjs')
const realTemplate = join(root, 'packages/core/src/templateData/court-default.v1.json')
const realSamples = join(root, 'samples/matters')
const realExpected = join(root, 'samples/matters/expected')
const moduleSpecifier: string = './release-check.mjs'
let runReleaseCheck: (o: Opts) => Promise<Report>
let diffXml: (before: string, after: string) => Change[]
let changedLines: (before: string, after: string, limit?: number) => { rows: DiffRow[]; omitted: number }
let prettyXml: (xml: string) => string
beforeAll(async () => {
  const mod = (await import(moduleSpecifier)) as unknown as {
    runReleaseCheck: typeof runReleaseCheck
    diffXml: typeof diffXml
    changedLines: typeof changedLines
    prettyXml: typeof prettyXml
  }
  runReleaseCheck = mod.runReleaseCheck
  diffXml = mod.diffXml
  changedLines = mod.changedLines
  prettyXml = mod.prettyXml
})

// A fake build module: one attribute per template value, the matter's paragraphs as text under one heading.
const FAKE_BUILD = `
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
export function buildParts(matter, template) {
  const paragraphs = matter.paragraphs.map((p) => '<w:p><w:r><w:t>' + esc(p) + '</w:t></w:r></w:p>').join('')
  return {
    '[Content_Types].xml': '<Types><Default Extension="xml"/></Types>',
    'word/document.xml': '<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading"/></w:pPr>'
      + '<w:r><w:t>' + esc(matter.heading) + '</w:t></w:r></w:p>' + paragraphs
      + '<w:sectPr><w:pgMar w:top="' + template.margins.topMm * 57 + '" w:left="' + template.margins.leftMm * 57 + '"/>'
      + '<w:pgSz w:w="' + template.paperW + '"/></w:sectPr></w:body></w:document>',
  }
}`
const RANDOM_BUILD = `let n = 0
export async function buildParts() { n += 1; return { 'word/document.xml': '<w:document w:rsid="' + n + '"/>' } }`
// A module that reports the gate's refusal, the way the real build module does.
const BLOCKED_BUILD = `export function buildParts() { return { parts: {}, blocked: ['stay: sections_missing'] } }`
const BROKEN_TEMPLATE_BUILD = `export function buildParts() { return { parts: {}, blocked: ['petition: template_invalid'] } }`

let dir: string
let opts: Opts
const template = { margins: { topMm: 21, leftMm: 23 }, paperW: 11906 }
const sample = { kind: 'matter', version: 1, heading: 'INDEX', paragraphs: ['Zorvan Quillfeather sells made-up seeds.'] }
const write = (p: string, s: string) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, s) }
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'arzi-release-'))
  write(join(dir, 'build.mjs'), FAKE_BUILD)
  write(join(dir, 'random.mjs'), RANDOM_BUILD)
  write(join(dir, 'blocked.mjs'), BLOCKED_BUILD)
  write(join(dir, 'brokentemplate.mjs'), BROKEN_TEMPLATE_BUILD)
  write(join(dir, 'template.json'), JSON.stringify(template))
  write(join(dir, 'samples/one.json'), JSON.stringify(sample))
  opts = { build: join(dir, 'build.mjs'), template: join(dir, 'template.json'), samples: join(dir, 'samples'), expected: join(dir, 'expected') }
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const cli = (args: string[]) => spawnSync(process.execPath, [scriptPath, ...args], { cwd: root, encoding: 'utf8' })
const cliArgs = (o: Opts) => ['--build', o.build, '--template', o.template, '--samples', o.samples, '--expected', o.expected]

describe('runReleaseCheck', () => {
  it('passes after the expected XML is stored and the build is unchanged', async () => {
    expect((await runReleaseCheck({ ...opts, update: true })).ok).toBe(true)
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(true)
    expect(r.samples).toEqual([{ name: 'one', deterministic: true, missing: false, changes: [] }])
    // Stored one element per line, so a pull request shows one changed line per element.
    const stored = readFileSync(join(opts.expected, 'one', 'word', 'document.xml'), 'utf8')
    expect(stored.split('\n')[0]).toBe('<w:document>')
    expect(stored.split('\n')[1]).toBe('  <w:body>')
  })

  it('a sample with no stored XML fails, never passes silently', async () => {
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.missing).toBe(true)
  })

  it('a build that differs between two runs fails as not deterministic', async () => {
    const o = { ...opts, build: join(dir, 'random.mjs') }
    await runReleaseCheck({ ...o, update: true })
    const r = await runReleaseCheck(o)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.deterministic).toBe(false)
  })

  it('a changed template value changes only the expected attribute', async () => {
    await runReleaseCheck({ ...opts, update: true })
    write(opts.template, JSON.stringify({ ...template, margins: { ...template.margins, topMm: 22 } }))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.changes).toEqual([{ part: 'word/document.xml', element: 'w:pgMar', attribute: 'w:top' }])
  })

  it('changed text is reported with no attribute', async () => {
    await runReleaseCheck({ ...opts, update: true })
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: ['Mirel Tandakar sells made-up seeds.'] }))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.changes).toEqual([{ part: 'word/document.xml', element: 'w:t', attribute: null }])
  })

  it('a part that appears or disappears is a change', async () => {
    await runReleaseCheck({ ...opts, update: true })
    write(opts.build, FAKE_BUILD.replace("'[Content_Types].xml'", "'docProps/app.xml'"))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.changes.map((c) => c.part).sort()).toEqual(['[Content_Types].xml', 'docProps/app.xml'])
  })
})

describe('the three changes a release has to catch', () => {
  // Point 4: a changed margin, a changed heading and a lost paragraph are each found, and each names its element.
  it('finds a changed margin and shows the line that moved', async () => {
    await runReleaseCheck({ ...opts, update: true })
    write(opts.template, JSON.stringify({ ...template, margins: { ...template.margins, leftMm: 25 } }))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.changes).toContainEqual({ part: 'word/document.xml', element: 'w:pgMar', attribute: 'w:left' })
    const rows = r.samples[0]?.diffs?.flatMap((d) => d.modified) ?? []
    expect(rows.some((row) => row.sign === '-' && row.text.includes('w:left="1311"'))).toBe(true)
    expect(rows.some((row) => row.sign === '+' && row.text.includes('w:left="1425"'))).toBe(true)
    expect(r.samples[0]?.diffs?.[0]?.omitted).toBe(0)
  })

  it('finds a changed heading', async () => {
    await runReleaseCheck({ ...opts, update: true })
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, heading: 'GROUNDS' }))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.changes).toContainEqual({ part: 'word/document.xml', element: 'w:t', attribute: null })
    const rows = r.samples[0]?.diffs?.flatMap((d) => d.modified) ?? []
    expect(rows).toContainEqual({ sign: '-', text: '          INDEX' })
    expect(rows.some((row) => row.sign === '+' && row.text.includes('GROUNDS'))).toBe(true)
  })

  it('finds a lost paragraph', async () => {
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: ['First made-up paragraph.', 'Second made-up paragraph.'] }))
    await runReleaseCheck({ ...opts, update: true })
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: ['First made-up paragraph.'] }))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.changes.length).toBeGreaterThan(0)
    const rows = r.samples[0]?.diffs?.flatMap((d) => d.modified) ?? []
    expect(rows.some((row) => row.sign === '-' && row.text.includes('Second made-up paragraph.'))).toBe(true)
  })
})

describe('a sample the gate blocks', () => {
  it('reports the reasons and stores no file', async () => {
    write(join(opts.samples, 'one.json'), JSON.stringify(sample))
    const o = { ...opts, build: join(dir, 'blocked.mjs') }
    const stored = await runReleaseCheck({ ...o, update: true })
    expect(stored.ok).toBe(true)
    expect(stored.samples[0]?.blocked).toEqual(['stay: sections_missing'])
    expect(existsSync(join(opts.expected, 'one'))).toBe(false)
    const r = await runReleaseCheck(o)
    expect(r.ok).toBe(true)
    expect(r.samples[0]?.missing).toBe(false)
    expect(r.samples[0]?.blocked).toEqual(['stay: sections_missing'])
  })

  it('fails when stored XML exists that the blocked sample no longer produces', async () => {
    await runReleaseCheck({ ...opts, update: true })
    const r = await runReleaseCheck({ ...opts, build: join(dir, 'blocked.mjs') })
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.blocked).toEqual(['stay: sections_missing'])
    expect(r.samples[0]?.changes.length).toBeGreaterThan(0)
  })

  it('a template the app cannot read is a failure, never a quiet pass', async () => {
    const r = await runReleaseCheck({ ...opts, build: join(dir, 'brokentemplate.mjs') })
    expect(r.samples[0]?.blocked).toEqual(['petition: template_invalid'])
    expect(r.ok).toBe(false)
  })
})

describe('release-check CLI', () => {
  it('exits 0 when nothing changed and 1 when it did, without printing the stored sample text', async () => {
    expect(cli([...cliArgs(opts), '--update']).status).toBe(0)
    const clean = cli(cliArgs(opts))
    expect(clean.status).toBe(0)
    expect(clean.stdout).toContain('release-check: ok')
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: ['Mirel Tandakar sells made-up seeds.'] }))
    const dirty = cli(cliArgs(opts))
    expect(dirty.status).toBe(1)
    expect(dirty.stdout).not.toContain('release-check: ok')
    // The failing run names the sample and the first differing lines, and never the sample that passed.
    expect(dirty.stdout).toContain('one: word/document.xml')
    expect(dirty.stdout).toContain('Mirel Tandakar')
    expect(clean.stdout).not.toContain('Quillfeather')
  }, 30_000)

  it('prints at most twenty differing lines for a sample', async () => {
    const many = Array.from({ length: 40 }, (_, i) => `Made-up paragraph number ${i + 1}.`)
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: many }))
    expect(cli([...cliArgs(opts), '--update']).status).toBe(0)
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: many.map((p) => `${p} Changed.`) }))
    const dirty = cli(cliArgs(opts))
    expect(dirty.status).toBe(1)
    const lines = dirty.stdout.split('\n').filter((line) => line.startsWith('  - ') || line.startsWith('  + '))
    expect(lines).toHaveLength(20)
    expect(dirty.stdout).toMatch(/more differing lines/)
  }, 30_000)

  it('exits non-zero without a build module', () => {
    expect(cli(['--template', opts.template, '--samples', opts.samples, '--expected', opts.expected]).status).not.toBe(0)
  }, 30_000)

  it('runs the smallest repository sample through the real export code', async () => {
    // The full comparison of every sample belongs to `npm run release-check`; one sample keeps the unit run quick.
    // The stored XML of that one sample is copied beside it, because the check refuses stored XML that belongs to no
    // sample in the folder: the samples and their goldens are counted together.
    const only = join(dir, 'smallest')
    mkdirSync(only, { recursive: true })
    writeFileSync(join(only, 'clean.json'), readFileSync(join(root, 'samples/matters/clean.json')))
    const goldens = join(dir, 'smallest-expected')
    cpSync(join(root, 'samples/matters/expected/clean'), join(goldens, 'clean'), { recursive: true })
    const r = await runReleaseCheck({
      build: realBuild,
      template: join(root, 'packages/core/src/templateData/court-default.v1.json'),
      samples: only,
      expected: goldens,
    })
    expect(r.ok).toBe(true)
    expect(r.samples.map((s) => s.name)).toEqual(['clean'])
    expect(r.samples[0]?.changes).toEqual([])
    expect(r.samples[0]?.deterministic).toBe(true)
  }, 120_000)
})

describe('the release check sees changed output and reduced coverage', () => {
  const realOpts = (samples: string, template = realTemplate): Opts =>
    ({ build: realBuild, template, samples, expected: realExpected })
  const copySamples = (name: string): string => {
    const copy = join(dir, name)
    cpSync(realSamples, copy, { recursive: true })
    return copy
  }
  // The parts of a sample matter these tests move: its stored confirmations and the passages its judgments mark.
  interface SampleMatter {
    authorities: { passages: { id: string }[] }[]
    confirmations: { paragraphHash: string; passageHash: string }[]
  }
  const edit = (file: string, change: (matter: SampleMatter) => void): void => {
    const matter = JSON.parse(readFileSync(file, 'utf8')) as SampleMatter
    change(matter)
    writeFileSync(file, JSON.stringify(matter, null, 2))
  }

  // The reviewer's first mutation: one preserved space added inside a generated w:t. Trimming the text before it is
  // compared hides it, so the run said ok over a changed file.
  it('a paragraph whose text gains a leading space fails', async () => {
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: [' Leading space.'] }))
    expect((await runReleaseCheck({ ...opts, update: true })).ok).toBe(true)
    write(join(opts.samples, 'one.json'), JSON.stringify({ ...sample, paragraphs: ['  Leading space.'] }))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect(r.samples[0]?.changes).toContainEqual({ part: 'word/document.xml', element: 'w:t', attribute: null })
  })

  it('compares a text run character by character, with its spaces and its xml:space', () => {
    const before = '<w:document><w:body><w:p><w:r><w:t xml:space="preserve"> </w:t></w:r></w:p></w:body></w:document>'
    const after = before.replace('preserve"> </w:t>', 'preserve">  </w:t>')
    expect(diffXml(before, after)).toEqual([{ element: 'w:t', attribute: null }])
    expect(changedLines(prettyXml(before), prettyXml(after)).rows.length).toBeGreaterThan(0)
    expect(diffXml(before, before)).toEqual([])
  })

  it('keeps one space apart from two, and ignores the indentation between child elements', () => {
    // A run of one space and a run of two are two different files.
    expect(prettyXml('<w:t xml:space="preserve"> </w:t>'))
      .not.toBe(prettyXml('<w:t xml:space="preserve">  </w:t>'))
    expect(prettyXml('<w:t xml:space="preserve"> </w:t>')).toContain('·')
    // Indentation an element holds beside its child elements is not printed by Word, so it is not a change.
    expect(prettyXml('<Types>\n  <Default Extension="xml"/>\n</Types>'))
      .toBe(prettyXml('<Types>\n      <Default Extension="xml"/>\n</Types>'))
  })

  // The reviewer's second mutation: a template font, which only reaches word/styles.xml.
  it('fails when the template font changes and names the styles part', async () => {
    const template = JSON.parse(readFileSync(realTemplate, 'utf8'))
    template.body.fontFamily = 'Made-up Serif'
    const file = join(dir, 'changed-font.json')
    writeFileSync(file, JSON.stringify(template))
    const r = await runReleaseCheck(realOpts(realSamples, file))
    expect(r.ok).toBe(false)
    const clean = r.samples.find((s) => s.name === 'clean')
    expect(clean?.changes.some((change) => change.part === 'petition/word/styles.xml')).toBe(true)
  }, 60_000)

  it('compares every part of the document, not only word/document.xml', async () => {
    expect((await runReleaseCheck(realOpts(realSamples))).samples[0]?.changes).toEqual([])
    const stored = readdirSync(join(realExpected, 'clean', 'petition'))
    expect(stored.sort()).toEqual(['[Content_Types].xml', '_rels', 'word'])
    const parts = readdirSync(join(realExpected, 'clean', 'petition', 'word')).sort()
    expect(parts).toEqual(['_rels', 'document.xml', 'footer1.xml', 'settings.xml', 'styles.xml'])
  }, 60_000)

  it('passes twice on the unchanged samples through the real build', async () => {
    const first = await runReleaseCheck(realOpts(realSamples))
    const second = await runReleaseCheck(realOpts(realSamples))
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
  }, 120_000)

  // The reviewer's third mutation: three sample inputs removed, their stored XML left behind.
  it('fails when a sample input is gone and its stored XML is left behind', async () => {
    write(join(opts.samples, 'one.json'), JSON.stringify(sample))
    write(join(opts.samples, 'two.json'), JSON.stringify({ ...sample, heading: 'GROUNDS' }))
    expect((await runReleaseCheck({ ...opts, update: true })).ok).toBe(true)
    rmSync(join(opts.samples, 'two.json'))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect((r.problems ?? []).join('\n')).toContain('two')
  })

  it('fails when a sample named in the required list is missing', async () => {
    write(join(opts.samples, 'one.json'), JSON.stringify(sample))
    write(join(opts.samples, 'two.json'), JSON.stringify({ ...sample, heading: 'GROUNDS' }))
    write(join(opts.samples, 'required-samples.txt'), 'one\ntwo\n')
    expect((await runReleaseCheck({ ...opts, update: true })).ok).toBe(true)
    rmSync(join(opts.samples, 'two.json'))
    const r = await runReleaseCheck(opts)
    expect(r.ok).toBe(false)
    expect((r.problems ?? []).join('\n')).toContain('two')
  })

  it('fails when a sample carries a confirmation whose fingerprint does not match the draft', async () => {
    const samples = copySamples('wrong-fingerprint')
    edit(join(samples, 'full.json'), (matter) => {
      matter.confirmations[0]!.paragraphHash = 'ff'.repeat(32)
    })
    const r = await runReleaseCheck(realOpts(samples))
    expect(r.ok).toBe(false)
    expect((r.samples.find((s) => s.name === 'full')?.invalid ?? []).join('\n')).toContain('gp8:au1#ps1:0')
  }, 60_000)

  it('fails when a confirmation points at a passage that is not marked in the judgment', async () => {
    const samples = copySamples('unmarked-passage')
    edit(join(samples, 'full.json'), (matter) => {
      matter.authorities[0]!.passages = []
    })
    const r = await runReleaseCheck(realOpts(samples))
    expect(r.ok).toBe(false)
    expect((r.samples.find((s) => s.name === 'full')?.invalid ?? []).join('\n')).toContain('au1#ps1')
  }, 60_000)

  it('fails when a confirmation stores the wrong passage digest', async () => {
    const samples = copySamples('wrong-passage')
    edit(join(samples, 'full.json'), (matter) => {
      matter.confirmations[0]!.passageHash = 'ee'.repeat(32)
    })
    const r = await runReleaseCheck(realOpts(samples))
    expect(r.ok).toBe(false)
    expect((r.samples.find((s) => s.name === 'full')?.invalid ?? []).join('\n')).toContain('gp8:au1#ps1:0')
  }, 60_000)
})

describe('sample matters and release steps', () => {
  const dirPath = join(root, 'samples/matters')
  const load = (n: string) => JSON.parse(readFileSync(join(dirPath, `${n}.json`), 'utf8'))
  const names = ['Zorvan Quillfeather', 'Mirel Tandakar', 'Rovan Selk']
  const cases = ['clean', 'full', 'missing-annexure', 'unknown-template']

  it('every sample is an invented matter using only the three made-up names', () => {
    expect(readdirSync(dirPath).filter((f) => f.endsWith('.json')).sort()).toEqual(cases.map((n) => `${n}.json`).sort())
    for (const n of cases) {
      const m = load(n)
      expect(m.kind).toBe('matter')
      expect(m.version).toBe(1)
      for (const p of m.parties) expect(names).toContain(p.name)
      expect(JSON.stringify(m)).not.toMatch(/\b(AIR|SCC|SCR|ADJ|AWC|UPLBEC|LCD|Cri ?LJ|MANU\/)\b|:AHC/)
      if (n !== 'full') expect(m.authorities).toEqual([])
    }
  })

  it('each sample shows what its name says', () => {
    expect(load('clean').annexures.every((a: { attached: boolean }) => a.attached)).toBe(true)
    expect(load('missing-annexure').annexures.some((a: { attached: boolean }) => !a.attached)).toBe(true)
    const unknown = load('unknown-template').templateId
    expect(typeof unknown).toBe('string')
    expect(unknown).not.toBe('default')
  })

  it('full.json is a complete service-dismissal writ with a stay application', () => {
    const m = load('full')
    expect(m.parties.filter((p: { role: string }) => p.role === 'petitioner')).toHaveLength(2)
    expect(m.parties.filter((p: { role: string }) => p.role === 'respondent')).toHaveLength(3)
    expect(m.facts).toHaveLength(12)
    expect(m.chronology).toHaveLength(12)
    expect(m.annexures).toHaveLength(4)
    expect(m.stay.sought).toBe(true)
    const grounds = m.sections.grounds.revisions[0].paragraphs
    expect(grounds).toHaveLength(8)
    for (const paragraph of grounds) expect(paragraph.text).toMatch(/\{\{para:[a-z]{2}-?\d+\}\}/)
    // The verification swears to every basis the contract has.
    const verification = m.sections.verification.revisions[0].paragraphs
    expect([...new Set(verification.map((p: { basis: string }) => p.basis))].sort())
      .toEqual(['legal_advice', 'personal_knowledge', 'records'])
    // One confirmed made-up citation, built from parts so it never reads as a real report.
    const citation = [['(', '2031', ')'].join(''), ['4', 'ZQX', '912'].join(' ')].join(' ')
    expect(m.authorities).toHaveLength(1)
    expect(m.authorities[0].authority.citation).toBe(citation)
    expect(m.confirmations).toHaveLength(1)
    expect(grounds[7].text).toContain('{{cite:au1#ps1}}')
  })

  it('the stored XML of every sample is committed and the check passes on it', async () => {
    const stored = join(dirPath, 'expected')
    expect(existsSync(stored)).toBe(true)
    for (const n of cases) {
      expect(existsSync(join(stored, n, 'petition', 'word', 'document.xml'))).toBe(true)
      expect(existsSync(join(stored, n, 'stay', 'word', 'document.xml'))).toBe(true)
    }
  })

  it('RELEASES.md covers version, changelog, samples, the release check, one Word open, rollback, keeping drafts', () => {
    const p = join(root, 'docs/RELEASES.md')
    expect(existsSync(p)).toBe(true)
    const t = readFileSync(p, 'utf8')
    for (const re of [/version/i, /changelog/i, /release-check/, /sample/i, /\bWord\b/, /roll ?back/i, /previous.*deployment/i,
      /\bPages\b/, /draft/i]) expect(t).toMatch(re)
    expect(t).toMatch(/(never|not)[^.]*(delete|discard|touch|change)[^.]*Drive|Drive[^.]*(never|not)[^.]*(delete|discard|touch|change)/i)
    expect(t).not.toMatch(/(delete|remove|clear)[^.]*\bdrafts?\b[^.]*\bbefore\b/i)
  })
})
