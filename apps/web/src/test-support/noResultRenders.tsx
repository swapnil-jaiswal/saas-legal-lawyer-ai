// T9: one rendered no-result case for every tool, in English and Hindi.
export interface RenderCase {
  id: string
  /** Renders the tool with a no-result input; may await a read or a search. */
  render(t: import('../contractNext').T, lang: 'en' | 'hi'): Promise<void> | void
  /** A message the screen must show for that no-result input. */
  expected(t: import('../contractNext').T): string
}

export const RENDER_CASES: readonly RenderCase[] = []
