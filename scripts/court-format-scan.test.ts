// Stage-4 rule: court-format values live only in template data. This scan fails when a value from the default
// template data appears as a literal in a stage-4 contract, stub or implementation file.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const data = JSON.parse(readFileSync(join(root, 'packages/core/src/templateData/court-default.v1.json'), 'utf8'))
const CORE = ['courtFormat', 'document', 'export', 'signatures45', 'template', 'templateData', 'courtTemplate', 'defects', 'exportGate',
  'exportRefs', 'parts', 'indexPlan', 'buildDocument', 'annexures', 'importText', 'messages'].map((f) => `packages/core/src/${f}.ts`)
const WEB = ['contract45', 'export/zip', 'export/docxXml', 'export/docxPackage', 'export/download', 'export/readImportFile',
  'export/runExport', 'features/export/ExportPanel', 'features/export/AnnexureCheckPanel', 'features/matter/ImportPanel']
  .flatMap((f) => [`apps/web/src/${f}.ts`, `apps/web/src/${f}.tsx`])

describe('court-format values stay in template data', () => {
  it('no value from the default template appears in stage-4 code', () => {
    const values: string[] = [data.body.fontFamily, data.annexures.labelPattern.replace('{n}', '').trim(),
      ...data.paper.options.flatMap((o: { widthMm: number; heightMm: number }) => [String(o.widthMm), String(o.heightMm)]),
      ...Object.values(data.margins as Record<string, number>).map(String)]
    const files = [...CORE, ...WEB].filter((f) => existsSync(join(root, f)))
    expect(files.length).toBeGreaterThanOrEqual(CORE.length)
    for (const f of files) {
      const src = readFileSync(join(root, f), 'utf8')
      for (const v of values) {
        const re = new RegExp(`(^|[^0-9A-Za-z.])${v.replace(/[.]/g, '\\.')}($|[^0-9A-Za-z])`)
        expect(re.test(src), `${f} holds a template value`).toBe(false)
      }
    }
  })
})
