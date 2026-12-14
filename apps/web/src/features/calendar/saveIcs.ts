// The calendar file, saved from the browser (piece N2). One press builds the text and hands it to the browser as a
// download; the object URL is revoked whatever the press does, so a refused download cannot leak it. Nothing here
// calls a calendar service: the file is the whole of what leaves, and it leaves only to the advocate's own disk.
/** The kind of file a calendar app reads. */
export const ICS_MIME = 'text/calendar;charset=utf-8'

/** What the panel calls to save: the name of the file and its whole text. */
export type SaveIcsFn = (fileName: string, text: string) => void

export const saveIcsFile: SaveIcsFn = (fileName, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: ICS_MIME }))
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.rel = 'noopener'
    // In the document for the press: a link outside it is ignored by some browsers.
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}
