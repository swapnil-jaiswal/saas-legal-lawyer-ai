import type { GreyPlane } from '@arzi/core/scans/contract'

/** A canvas showing the grey plane, one pixel a byte, so that a JPEG or a PNG can be made of it. The caller frees it. */
export const planeCanvas = (plane: GreyPlane): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = plane.width
  canvas.height = plane.height
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('no canvas')
  const image = context.createImageData(plane.width, plane.height)
  // Red, green and blue take the same grey, and the alpha is full, so the paper is never see-through.
  for (let i = 0; i < plane.data.length; i += 1) {
    const grey = plane.data[i]!
    image.data[i * 4] = grey
    image.data[i * 4 + 1] = grey
    image.data[i * 4 + 2] = grey
    image.data[i * 4 + 3] = 255
  }
  context.putImageData(image, 0, 0)
  return canvas
}
