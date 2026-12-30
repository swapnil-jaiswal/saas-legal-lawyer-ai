// The editor sits next to the stay application section on the sections screen and reports the advocate's edited
// lines to the workspace, the same way every other section edit is reported.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { SectionSpec } from '@arzi/core/matter'
import type { SectionsScreenProps } from '../../contract'
import { SectionsScreen } from './SectionsScreen'

const catalogue: SectionSpec[] = [
  { id: 'cause_title', document: 'petition', title: 'Cause title', source: 'code', requiresFacts: false, contextFrom: [] },
  { id: 'stay_application', document: 'stay', title: 'Stay application', source: 'model', requiresFacts: false,
    contextFrom: [] },
]
const defaultLines = ['{{court}}', 'Civil Misc. Stay Application No. {{application_number}}']

function setup(over: Record<string, unknown> = {}) {
  const props: SectionsScreenProps & Record<string, unknown> = {
    catalogue, document: 'stay', onDocument: vi.fn(), sections: {}, labels: new Map(), render: (t: string) => t,
    baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(),
    onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(),
    stayTitleDefault: defaultLines, stayTitleOverride: null, onStayTitleOverride: vi.fn(), ...over,
  }
  render(<SectionsScreen {...(props as SectionsScreenProps)} />)
  return props
}

describe('SectionsScreen stay title editor', () => {
  it('shows the title editor beside the stay application section, not beside other sections', () => {
    setup()
    const region = screen.getByRole('region', { name: 'Stay application' })
    const editor = screen.getByRole('region', { name: 'Title of the stay application' })
    expect(editor).toBeInTheDocument()
    expect(region.contains(editor)).toBe(false)
    expect(screen.getAllByRole('region', { name: 'Title of the stay application' })).toHaveLength(1)
  })

  it('reports the edited lines through onStayTitleOverride', () => {
    const onStayTitleOverride = vi.fn()
    setup({ onStayTitleOverride })
    fireEvent.click(screen.getByRole('button', { name: 'Change title' }))
    fireEvent.change(screen.getByLabelText('Line 1'), { target: { value: 'Invented Court' } })
    expect(onStayTitleOverride).toHaveBeenCalledWith(['Invented Court',
      'Civil Misc. Stay Application No. {{application_number}}'])
  })

  it('shows no title editor when the workspace gives no default lines', () => {
    setup({ stayTitleDefault: undefined, onStayTitleOverride: undefined })
    expect(screen.queryByRole('region', { name: 'Title of the stay application' })).not.toBeInTheDocument()
  })
})
