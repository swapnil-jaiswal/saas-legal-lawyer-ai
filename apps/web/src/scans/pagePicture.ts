import { applyEdits, toBlackWhite } from '@arzi/core/scans/pixels'
import type { PagePicture } from './contractScans'
import { planeCanvas } from './planeCanvas'

/** A small picture of the page, so the advocate sees the edits before the PDF is made. */
export const pagePicture: PagePicture = async (page, edits, colour) => {
  const edited = applyEdits(await page.render(480), edits)
  const plane = colour === 'black_white' ? toBlackWhite(edited) : edited
  const canvas = planeCanvas(plane)
  try {
    return canvas.toDataURL('image/png')
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
