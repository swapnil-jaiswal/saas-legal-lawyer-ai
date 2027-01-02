// One picture is decoded at a time: previews and the making of the PDF share one queue, so a phone never draws two.

let chain: Promise<unknown> = Promise.resolve()

/** Runs work after everything asked for before it has finished, whatever its outcome. */
export const oneAtATime = <T>(work: () => Promise<T>): Promise<T> => {
  const run = chain.then(work, work)
  chain = run.then(() => undefined, () => undefined)
  return run
}
