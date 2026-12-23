import { describe, expect, it } from 'vitest'
import { NO_EDITS } from './contract'
import type { GreyPlane } from './contract'
import { applyEdits, countLostInk, cropPlane, greyFromRgba, straightenPlane, toBlackWhite, turnPlane } from './pixels'

const plane = (width: number, data: number[]): GreyPlane => ({ width, height: data.length / width, data: Uint8Array.from(data) })
const rows = (p: GreyPlane): number[][] => Array.from({ length: p.height }, (_, y) => [...p.data.slice(y * p.width, (y + 1) * p.width)])
const made = (width: number, height: number, at: (x: number, y: number) => number): GreyPlane => {
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data[y * width + x] = Math.max(0, Math.min(255, Math.round(at(x, y))))
  }
  return { width, height, data }
}
/** The share of the pixels inside a shape that became black. */
const blackInside = (p: GreyPlane, inside: (x: number, y: number) => boolean): number => {
  let all = 0
  let black = 0
  for (let y = 0; y < p.height; y += 1) {
    for (let x = 0; x < p.width; x += 1) {
      if (!inside(x, y)) continue
      all += 1
      if (p.data[y * p.width + x] === 0) black += 1
    }
  }
  return black / all
}
const blackTotal = (p: GreyPlane): number => p.data.filter((v) => v === 0).length / p.data.length
const greyOf = (r: number, g: number, b: number): number => greyFromRgba(Uint8ClampedArray.from([r, g, b, 255]), 1, 1).data[0]!

describe('grey from a canvas', () => {
  it('keeps black and white, weighs green most and shows clear parts as white', () => {
    const grey = greyFromRgba(Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]), 5, 1)
    expect([grey.width, grey.height]).toEqual([5, 1])
    expect(grey.data[0]).toBe(0)
    expect(grey.data[1]).toBe(255)
    expect(grey.data[2]!).toBeGreaterThan(grey.data[3]!)
    expect(grey.data[4]).toBe(255)
  })
})

describe('quarter turns, clockwise', () => {
  const p = plane(3, [1, 2, 3, 4, 5, 6])
  it('turns by 90, 180 and 270 degrees', () => {
    expect(rows(turnPlane(p, 90))).toEqual([[4, 1], [5, 2], [6, 3]])
    expect(rows(turnPlane(p, 180))).toEqual([[6, 5, 4], [3, 2, 1]])
    expect(rows(turnPlane(p, 270))).toEqual([[3, 6], [2, 5], [1, 4]])
    expect(rows(turnPlane(p, 0))).toEqual([[1, 2, 3], [4, 5, 6]])
  })
  it('leaves the picture it was given as it was', () => {
    turnPlane(p, 90)
    expect([...p.data]).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('straighten', () => {
  const size = 101
  const line: GreyPlane = { width: size, height: size, data: new Uint8Array(size * size).fill(255) }
  for (let x = 0; x < size; x += 1) line.data[50 * size + x] = 0
  const darkRow = (p: GreyPlane, x: number): number => {
    let best = 0
    for (let y = 1; y < p.height; y += 1) if (p.data[y * p.width + x]! < p.data[best * p.width + x]!) best = y
    return best
  }
  it('turns clockwise about the middle, so a level line falls to the right', () => {
    const out = straightenPlane(line, 5)
    expect([out.width, out.height]).toEqual([size, size])
    expect(darkRow(out, 50)).toBe(50)
    expect(darkRow(out, 90)).toBeGreaterThanOrEqual(53)
    expect(darkRow(out, 10)).toBeLessThanOrEqual(47)
  })
  it('fills the corners it uncovers with white', () => {
    const out = straightenPlane({ width: size, height: size, data: new Uint8Array(size * size) }, 8)
    expect(out.data[0]).toBe(255)
    expect(out.data[50 * size + 50]).toBe(0)
  })
  it('changes nothing at 0 degrees', () => { expect([...straightenPlane(line, 0).data]).toEqual([...line.data]) })
})

describe('crop', () => {
  it('cuts each edge by its own part', () => {
    const p = plane(4, Array.from({ length: 16 }, (_, i) => i))
    expect(rows(cropPlane(p, { top: 0.25, right: 0.25, bottom: 0, left: 0 }))).toEqual([[4, 5, 6], [8, 9, 10], [12, 13, 14]])
  })
  it('always leaves at least one pixel', () => {
    const out = cropPlane(plane(1, [7]), { top: 0.45, right: 0.45, bottom: 0.45, left: 0.45 })
    expect([out.width, out.height, out.data.length]).toEqual([1, 1, 1])
  })
})

describe('all edits together', () => {
  it('turns first and crops the turned page', () => {
    const out = applyEdits(plane(3, [1, 2, 3, 4, 5, 6]), { turn: 90, tilt: 0, crop: { ...NO_EDITS.crop, left: 0.45 } })
    expect(rows(out)).toEqual([[1], [2], [3]])
  })
})

describe('black and white', () => {
  it('gives only black and white', () => {
    const out = toBlackWhite(plane(4, [0, 90, 160, 255, 10, 100, 150, 250]))
    expect([...out.data].every((v) => v === 0 || v === 255)).toBe(true)
  })
  it('keeps writing readable under a shadow that falls across the page', () => {
    // Paper goes from 240 on the left to 90 on the right, darker than the ink on the left would need to be. Ink is 60 below.
    const width = 400
    const height = 200
    const paper = (x: number): number => Math.round(240 - (150 * x) / width)
    const isInk = (x: number, y: number): boolean => x % 20 < 3 && y % 40 < 24
    const p: GreyPlane = { width, height, data: new Uint8Array(width * height) }
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) p.data[y * width + x] = paper(x) - (isInk(x, y) ? 60 : 0)
    const out = toBlackWhite(p)
    let wrong = 0
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if ((out.data[y * width + x] === 0) !== isInk(x, y)) wrong += 1
    expect(wrong / (width * height)).toBeLessThan(0.02)
  })
  it('leaves blank paper with a little grain white', () => {
    const p: GreyPlane = { width: 200, height: 200, data: Uint8Array.from({ length: 40000 }, (_, i) => 215 + ((i * 7919) % 13)) }
    const black = toBlackWhite(p).data.filter((v) => v === 0).length
    expect(black / 40000).toBeLessThan(0.001)
  })
  it('keeps a solid black block, such as a seal or a thumb mark, black inside', () => {
    const p: GreyPlane = { width: 300, height: 300, data: new Uint8Array(90000).fill(230) }
    for (let y = 100; y < 200; y += 1) for (let x = 100; x < 200; x += 1) p.data[y * 300 + x] = 20
    const out = toBlackWhite(p)
    expect(out.data[150 * 300 + 150]).toBe(0)
    expect(out.data[110 * 300 + 110]).toBe(0)
    expect(out.data[50 * 300 + 50]).toBe(255)
  })
  it('works through a full legal page at 300 dpi in a few seconds', () => {
    const p: GreyPlane = { width: 2550, height: 4200, data: new Uint8Array(2550 * 4200).fill(220) }
    const start = performance.now()
    toBlackWhite(p)
    expect(performance.now() - start).toBeLessThan(5000)
  })

  it('keeps the inside of a solid mark larger than a window black', () => {
    const p = made(600, 840, (x, y) => (Math.hypot(x - 300, y - 420) <= 80 ? 82 : 250))
    const out = toBlackWhite(p)
    expect(out.data[420 * 600 + 300]).toBe(0)
    expect(blackInside(out, (x, y) => Math.hypot(x - 300, y - 420) <= 79)).toBeGreaterThan(0.99)
    expect(out.data[0]).toBe(255)
  })

  it('keeps light ink of 185 when dense dark print fills a sixth of the page', () => {
    const p = made(600, 840, (x, y) => (x % 40 < 6 ? 0 : y % 20 < 2 ? 185 : 235))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => x % 40 >= 6 && y % 20 < 2)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, _y) => x % 40 < 6)).toBeGreaterThan(0.98)
    expect(blackInside(out, (x, y) => x % 40 >= 6 && y % 20 >= 2)).toBeLessThan(0.005)
  })

  it('keeps faint ink of 232 on paper of 250 white paper beside it', () => {
    const p = made(600, 840, (x, y) => (y % 24 < 3 ? 232 : 250))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => y % 24 < 3)).toBeGreaterThan(0.9)
    expect(blackInside(out, (x, y) => y % 24 >= 3)).toBeLessThan(0.002)
  })

  it('counts ink-like strokes too faint to keep, and none on kept ink or blank paper', () => {
    const tooFaint = made(600, 840, (x, y) => (y % 24 < 3 ? 242 : 250))
    const tooFaintOut = toBlackWhite(tooFaint)
    expect(blackInside(tooFaintOut, (x, y) => y % 24 < 3)).toBeLessThan(0.1)
    expect(countLostInk(tooFaint, tooFaintOut)).toBeGreaterThan(1000)
    const kept = made(600, 840, (x, y) => (y % 24 < 3 ? 232 : 250))
    expect(countLostInk(kept, toBlackWhite(kept))).toBe(0)
    const blank: GreyPlane = { width: 200, height: 200, data: Uint8Array.from({ length: 40000 }, (_, i) => 215 + ((i * 7919) % 13)) }
    expect(countLostInk(blank, toBlackWhite(blank))).toBe(0)
  })
})

describe('black and white on real papers and marks', () => {
  it.each([150, 200, 300])('keeps a solid seal in blue, red and purple whole at %i dpi', (dpi) => {
    const width = Math.round((210 / 25.4) * dpi)
    const height = Math.round((297 / 25.4) * dpi)
    const radius = Math.round((20 / 25.4) * dpi)
    const cx = width >> 1
    const cy = height >> 1
    const inside = (x: number, y: number): boolean => Math.hypot(x - cx, y - cy) <= radius
    for (const rgb of [
      [30, 90, 180],
      [200, 40, 40],
      [120, 40, 150],
    ] as const) {
      const ink = greyOf(rgb[0], rgb[1], rgb[2])
      const out = toBlackWhite(made(width, height, (x, y) => (inside(x, y) ? ink : 248)))
      expect(out.data[cy * width + cx]).toBe(0)
      expect(blackInside(out, inside)).toBeGreaterThan(0.99)
      expect(out.data[0]).toBe(255)
    }
  })

  it('keeps the ridges of a thumb impression black and its valleys white', () => {
    const width = 620
    const height = 860
    const cx = 300
    const cy = 420
    const rx = 90
    const ry = 130
    const inThumb = (x: number, y: number): boolean => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
    const ridge = (x: number, y: number): boolean => inThumb(x, y) && Math.sin((x + 0.3 * y) * 0.55) > 0.2
    const out = toBlackWhite(made(width, height, (x, y) => (inThumb(x, y) ? (ridge(x, y) ? 110 : 238) : 240)))
    expect(blackInside(out, ridge)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => inThumb(x, y) && !ridge(x, y))).toBeLessThan(0.02)
  })

  it('keeps dark stamp ink and leaves tinted uneven stamp paper with its guilloche pattern white', () => {
    const width = 600
    const height = 840
    const at = (x: number, y: number): number => {
      if (Math.hypot(x - 300, y - 420) <= 70) return 95
      let base = 215 + Math.round(8 * Math.sin(x / 90) + 5 * Math.sin(y / 130))
      if (Math.sin((x + 6 * Math.sin(y / 14)) / 4.5) > 0.3) base -= 10
      return base
    }
    const out = toBlackWhite(made(width, height, at))
    expect(blackInside(out, (x, y) => Math.hypot(x - 300, y - 420) <= 60)).toBeGreaterThan(0.98)
    expect(blackInside(out, (x, y) => Math.hypot(x - 300, y - 420) > 90)).toBeLessThan(0.02)
  })

  it('keeps writing readable under an uneven shadow from a phone photo', () => {
    const width = 320
    const height = 240
    const isInk = (x: number, y: number): boolean => x % 16 < 3 && y % 32 < 20
    const at = (x: number, y: number): number => {
      const paper = 225 - (110 * x) / width - (20 * y) / height + 8 * Math.sin(x / 40)
      const grain = ((x * 7919 + y * 104729) % 7) - 3
      return paper - (isInk(x, y) ? 60 : 0) + grain
    }
    const p = made(width, height, at)
    const out = toBlackWhite(p)
    let wrong = 0
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) if ((out.data[y * width + x] === 0) !== isInk(x, y)) wrong += 1
    }
    expect(wrong / (width * height)).toBeLessThan(0.03)
  })

  it('keeps faint pencil strokes', () => {
    const width = 600
    const height = 840
    const stroke = (x: number, y: number): boolean => (y > 100 && y < 760 && x > 60 && x < 540 && (y % 33) < 2)
    const p = made(width, height, (x, y) => (stroke(x, y) ? 230 : 248 - ((x * 13 + y * 7) % 5)))
    const out = toBlackWhite(p)
    expect(blackInside(out, stroke)).toBeGreaterThan(0.9)
    expect(blackInside(out, (x, y) => !stroke(x, y))).toBeLessThan(0.005)
  })

  it('keeps dense Hindi print black and its paper white', () => {
    const width = 620
    const height = 860
    const isInk = (x: number, y: number): boolean => {
      const lx = x % 18
      const ly = y % 28
      return (ly < 18 && lx < 4) || (ly < 12 && lx > 8) || (Math.abs(ly - 20) < 2 && lx < 12 && lx > 3)
    }
    const p = made(width, height, (x, y) => (isInk(x, y) ? 45 : 232))
    const out = toBlackWhite(p)
    expect(blackInside(out, isInk)).toBeGreaterThan(0.97)
    expect(blackInside(out, (x, y) => !isInk(x, y))).toBeLessThan(0.005)
  })

  it('leaves a blank page white, with no speckle', () => {
    const p = made(600, 840, (x, y) => 240 + (((x * 7919 + y * 104729) % 9) - 4))
    expect(blackTotal(toBlackWhite(p))).toBeLessThan(0.0005)
  })

  it('turns an all-dark page all black', () => {
    const p = made(300, 300, (x, y) => 35 + (((x * 7 + y * 13) % 5) - 2))
    expect(blackTotal(toBlackWhite(p))).toBe(1)
  })

  it.each([
    ['orange highlighter', [255, 180, 80]],
    ['green highlighter', [140, 230, 140]],
    ['pink highlighter', [255, 182, 193]],
    ['yellow highlighter', [255, 245, 160]],
  ] as const)('keeps only the words black in a 40 px band of %s', (_name, rgb) => {
    const width = 1275
    const height = 2100
    const tint = greyOf(rgb[0], rgb[1], rgb[2])
    const band = (y: number): boolean => y >= 1000 && y < 1040
    const text = (x: number, y: number): boolean => band(y) && y >= 1010 && y < 1030 && x % 30 < 6
    const p = made(width, height, (x, y) => (text(x, y) ? 40 : band(y) ? tint : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => band(y) && !text(x, y))).toBeLessThan(0.005)
    expect(blackInside(out, text)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !band(y) && !text(x, y))).toBeLessThan(0.002)
    expect(countLostInk(p, out)).toBe(0)
  })

  it.each([
    ['20% grey', 204],
    ['40% grey', 153],
  ])('keeps only the words black in %s table shading', (_name, shade) => {
    const width = 1275
    const height = 2100
    const inTable = (x: number, y: number): boolean => x >= 100 && x < 1175 && y >= 400 && y < 900
    const text = (x: number, y: number): boolean => inTable(x, y) && y % 30 < 4 && x % 24 < 5
    const p = made(width, height, (x, y) => (text(x, y) ? 40 : inTable(x, y) ? shade : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => inTable(x, y) && !text(x, y))).toBeLessThan(0.005)
    expect(blackInside(out, text)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !inTable(x, y))).toBeLessThan(0.002)
    expect(countLostInk(p, out)).toBe(0)
  })

  it('keeps only the words black over a pale stamp and reports the stamp', () => {
    const width = 1275
    const height = 2100
    const stamp = (x: number, y: number): boolean => Math.hypot((x - 640) / 220, (y - 1050) / 160) <= 1
    const text = (x: number, y: number): boolean => stamp(x, y) && y % 26 < 4 && x % 22 < 4
    const p = made(width, height, (x, y) => (text(x, y) ? 40 : stamp(x, y) ? greyOf(205, 190, 225) : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => stamp(x, y) && !text(x, y))).toBeLessThan(0.005)
    expect(blackInside(out, text)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !stamp(x, y))).toBeLessThan(0.002)
    expect(countLostInk(p, out)).toBeGreaterThan(0)
  })

  // In grey a flat pale seal is the same as a highlighter band, so it goes white; the loss is reported.
  it('leaves a flat pale seal white, keeps dark words on it and reports the seal', () => {
    const width = 1275
    const height = 2100
    const seal = (x: number, y: number): boolean => Math.hypot(x - 640, y - 1050) <= 120
    const word = (x: number, y: number): boolean => Math.abs(x - 640) < 70 && Math.abs(y - 1050) < 12 && x % 40 < 6
    for (const [tone, ink] of [[223, 40], [200, 245]] as const) {
      const p = made(width, height, (x, y) => (word(x, y) ? ink : seal(x, y) ? tone : 245))
      const out = toBlackWhite(p)
      expect(blackInside(out, (x, y) => !word(x, y))).toBeLessThan(0.001)
      if (ink === 40) expect(blackInside(out, word)).toBeGreaterThan(0.98)
      expect(countLostInk(p, out)).toBeGreaterThan(0)
    }
  })

  it('reports a solid seal over words and a photo whose ground goes white, but no shadow from an edge', () => {
    const width = 1275
    const height = 2100
    const word = (x: number, y: number): boolean => y % 50 < 24 && x % 22 < 4 && x > 80 && x < width - 80 && y > 80 && y < height - 80
    const lost = (at: (x: number, y: number) => number): number => {
      const p = made(width, height, at)
      const out = toBlackWhite(p)
      expect(blackInside(out, word)).toBeGreaterThan(0.95)
      return countLostInk(p, out)
    }
    expect(lost((x, y) => (word(x, y) ? 40 : 246))).toBe(0)
    expect(lost((x, y) => (word(x, y) ? 40 : Math.hypot(x - 640, y - 1000) < 130 ? 95 : 246))).toBeGreaterThan(10000)
    expect(lost((x, y) => (word(x, y) ? 40 : 246) * (Math.hypot(x - width, y - 900) < 300 ? 0.5 : 1))).toBe(0)
    const photo = made(width, height, (x, y) => (x >= 150 && x < 1100 && y >= 600 && y < 1500 ? 40 + 25 * Math.sin(x / 60) * Math.cos(y / 90) : 246))
    expect(countLostInk(photo, toBlackWhite(photo))).toBeGreaterThan(10000)
  })

  it('never turns the edge of a shadow into a black band over the words', () => {
    const width = 1240
    const height = 1750
    const word = (x: number, y: number): boolean => y % 50 < 24 && x % 22 < 4
    // Four shadows: a ramp from the middle, a sharp half, a narrow dark band and a hand at the edge.
    const shades: ((x: number, y: number) => number)[] = [
      (x, y) => (x + y / 6 < 700 ? 1 : 1 - 0.45 * Math.min(1, (x + y / 6 - 700) / 700)),
      (x) => (x < 620 ? 1 : 0.55),
      (x) => (x > 500 && x < 700 ? 0.5 : 1),
      (x, y) => (Math.hypot(x - 1240, y - 900) < 300 ? 0.5 : 1),
    ]
    for (const shade of shades) {
      const out = toBlackWhite(made(width, height, (x, y) => (word(x, y) ? 40 : 243) * shade(x, y)))
      expect(blackInside(out, (x, y) => !word(x, y))).toBeLessThan(0.01)
      expect(blackInside(out, word)).toBeGreaterThan(0.95)
    }
  })

  it('gives a photo in uneven light no black band down its dark edge, with writing or without', () => {
    const [w, h] = [1275, 2100]
    const seal = (x: number, y: number): boolean => Math.hypot(x - 1130, y - 300) < 60
    const bar = (x: number, y: number): boolean => x >= 120 && x < 1155 && y >= 420 && y < 700
    const stroke = (x: number, y: number): boolean => y >= 900 && y < 1700 && (y - 900) % 90 < 30 && x >= 120 && x < 1150 && x % 17 < 5
    for (const end of [70, 100, 118, 140]) {
      const light = (x: number): number => 238 + ((end - 238) * x) / w
      const blank = toBlackWhite(made(w, h, (x) => light(x)))
      expect(blackTotal(blank), `blank paper down to ${end}`).toBe(0)
      const page = toBlackWhite(made(w, h, (x, y) => (seal(x, y) || bar(x, y) ? 25 : stroke(x, y) ? light(x) * 0.45 : light(x))))
      expect(blackInside(page, (x, y) => x > 1200 || y < 200), `the edges down to ${end}`).toBe(0)
      expect(blackInside(page, seal), `the seal in the shadow down to ${end}`).toBeGreaterThan(0.97)
      expect(blackInside(page, bar), `the bar down to ${end}`).toBeGreaterThan(0.99)
      expect(blackInside(page, stroke), `the writing down to ${end}`).toBeGreaterThan(0.95)
    }
  })
  // Camera grain with a normal spread, the same at every run.
  const grain = (spread: number): (() => number) => {
    let seed = 7
    const next = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    return () => spread * Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next())
  }
  it.each([[0], [4], [7]])('keeps the dark side of a photo white with camera grain of %s levels', (spread) => {
    for (const [w, h] of [[1275, 2100], [2550, 4200]] as const) {
      for (const end of [70, 100, 118]) {
        const noise = grain(spread)
        const page = toBlackWhite(made(w, h, (x) => 238 + ((end - 238) * x) / w + noise()))
        expect(blackInside(page, (x) => x > w * 0.6), `${w} wide, down to ${end}`).toBeLessThan(0.02)
      }
    }
  }, 60_000)
  it.each([[235, 110, 80], [235, 60, 150], [235, 90, 300]])('keeps a steep shadow from %s to %s over %s px white, with its writing', (from, to, over) => {
    for (const [w, h] of [[1275, 2100], [2550, 4200]] as const) {
      for (const spread of [0, 5]) {
        for (const slant of [0, 0.3]) {
          const noise = grain(spread)
          const light = (x: number, y: number): number => from + (to - from) * Math.max(0, Math.min(1, (x - w * 0.65 - slant * (y - h / 2) * 0.3) / over))
          const word = (x: number, y: number): boolean => x > w * 0.1 && x < w * 0.95 && y > h * 0.6 && y < h * 0.8 && y % 50 < 24 && x % 22 < 5
          const seal = (x: number, y: number): boolean => Math.hypot(x - w * 0.88, y - h * 0.25) < w * 0.05
          const page = toBlackWhite(made(w, h, (x, y) => (word(x, y) ? light(x, y) * 0.4 : seal(x, y) ? 25 : light(x, y)) + noise()))
          const name = `${w} wide, grain ${spread}, slant ${slant}`
          expect(blackInside(page, (x, y) => !word(x, y) && Math.hypot(x - w * 0.88, y - h * 0.25) > w * 0.05 + 14 && y < h * 0.55 && x > w * 0.6), `paper, ${name}`).toBeLessThan(0.02)
          expect(blackInside(page, word), `words, ${name}`).toBeGreaterThan(0.95)
          expect(blackInside(page, seal), `seal, ${name}`).toBeGreaterThan(0.95)
        }
      }
    }
  }, 120_000)
  it('keeps an unevenly inked solid seal as before, inside the page and at its edge', () => {
    const [w, h] = [1275, 2100]
    for (const at of [640, 60]) {
      const seal = (x: number, y: number): boolean => Math.hypot(x - at, y - 1000) < 110
      const page = toBlackWhite(made(w, h, (x, y) => (seal(x, y) ? 145 + 20 * Math.sin(x / 23) * Math.cos(y / 31) : 245)))
      expect(blackInside(page, seal), `centre at ${at}`).toBeGreaterThan(0.6)
    }
  })
  it.each([[15], [40], [60]])('keeps a solid seal of ink %s black when the photo has camera grain, and a shadow over writing a shadow', (ink) => {
    const [w, h] = [1275, 2100]
    for (const spread of [2, 5, 7]) {
      const noise = grain(spread)
      const seal = (x: number, y: number): boolean => Math.hypot(x - 900, y - 1600) < 90
      const word = (x: number, y: number): boolean => y > 200 && y < 900 && y % 50 < 24 && x % 22 < 4 && x > 80 && x < w - 80
      const shade = (x: number, y: number): boolean => x > 700 && x < 1100 && y > 300 && y < 800
      const p = made(w, h, (x, y) => (seal(x, y) ? ink : word(x, y) ? 40 : shade(x, y) ? 120 : 240) + noise())
      const page = toBlackWhite(p)
      expect(blackInside(page, seal), `the seal, grain ${spread}`).toBeGreaterThan(0.97)
      // Grain still prints specks in the shadow, but it is no solid patch and its words can be read.
      expect(blackInside(page, (x, y) => shade(x, y) && !word(x, y)), `the shadow, grain ${spread}`).toBeLessThan(0.45)
      expect(blackInside(page, word), `the words, grain ${spread}`).toBeGreaterThan(0.95)
      expect(countLostInk(p, page), `the ground of the shadow is reported, grain ${spread}`).toBeGreaterThan(10_000)
    }
  })
  it.each([[3], [5], [7]])('keeps faint pencil in a shadow with camera grain of %s levels, and counts what is too faint', (spread) => {
    const [w, h] = [1275, 2100]
    const line = (x: number, y: number): boolean => x > 700 && x < 1200 && y > 200 && y < 1800 && y % 40 < 3
    const photo = (share: number): GreyPlane => {
      const noise = grain(spread)
      return made(w, h, (x, y) => (238 - (148 * x) / w) * (line(x, y) ? share : 1) + noise())
    }
    const page = toBlackWhite(photo(0.85))
    expect(blackInside(page, line)).toBeGreaterThan(0.95)
    expect(blackInside(page, (x, y) => x > 700 && !line(x, y))).toBeLessThan(0.05)
    const shares = [0.955, 0.93, 0.915].map((share) => {
      const faint = photo(share)
      const out = toBlackWhite(faint)
      return { share, kept: blackInside(out, line), lost: countLostInk(faint, out) }
    })
    expect(shares[0]!.kept, 'the faintest strokes do go white').toBeLessThan(0.5)
    expect(shares.filter((one) => one.kept < 0.5 && one.lost === 0)).toEqual([])
    const blank = photo(1)
    expect(countLostInk(blank, toBlackWhite(blank)), 'blank paper').toBe(0)
  })
  it.each([[4], [5], [6], [7]])('reports words a little darker than a very dark seal with camera grain of %s levels', (spread) => {
    const [w, h] = [1275, 2100]
    const seal = (x: number, y: number): boolean => Math.hypot(x - 640, y - 1000) < 200
    const lost = (words: number): number => {
      const noise = grain(spread)
      const p = made(w, h, (x, y) => (seal(x, y) ? (y % 50 < 24 && x % 22 < 4 ? words : 40) : 242) + noise())
      return countLostInk(p, toBlackWhite(p))
    }
    expect(lost(30) - lost(40)).toBeGreaterThan(2_000)
    expect(lost(40), 'a seal without words').toBeLessThan(1_000)
  })
  it('reports a dark photo with a fine regular texture that goes white', () => {
    const [w, h] = [1275, 2100]
    const inside = (x: number, y: number): boolean => x >= 300 && x < 700 && y >= 600 && y < 1000
    for (const texture of [(x: number, y: number): number => (((x >> 1) + (y >> 1)) % 2) * 16, (x: number, y: number): number => (x * 5 + y * 3) % 17]) {
      const p = made(w, h, (x, y) => (inside(x, y) ? texture(x, y) : 242))
      expect(countLostInk(p, toBlackWhite(p))).toBeGreaterThan(10_000)
    }
  })
  it('keeps a solid seal with a soft photo edge black, on light paper and at the edge of a shadow', () => {
    const [w, h] = [1275, 2100]
    for (const soft of [0, 6, 12]) {
      for (const shade of [0, 1]) {
        const light = (x: number): number => (shade === 0 ? 235 : 238 - (130 * x) / w)
        const page = toBlackWhite(made(w, h, (x, y) => {
          const away = Math.hypot(x - 900, y - 1000) - 90
          const ink = soft === 0 ? (away < 0 ? 1 : 0) : Math.max(0, Math.min(1, 0.5 - away / (2 * soft)))
          return light(x) * (1 - ink) + 55 * ink
        }))
        expect(blackInside(page, (x, y) => Math.hypot(x - 900, y - 1000) < 70), `soft ${soft}, shade ${shade}`).toBeGreaterThan(0.99)
      }
    }
  })
  it('keeps grey strokes of 165 beside a dark table edge, within 36 px of it and beyond', () => {
    const width = 1275
    const height = 2100
    const stroke = (x: number, y: number): boolean => x >= 64 && x % 20 < 3 && y % 40 < 24
    const p = made(width, height, (x, y) => (x < 60 ? 30 : stroke(x, y) ? 165 : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => stroke(x, y) && x < 100)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => stroke(x, y) && x >= 100)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, _y) => x < 60)).toBeGreaterThan(0.98)
    expect(blackInside(out, (x, y) => x >= 64 && !stroke(x, y))).toBeLessThan(0.01)
  })

  it('stays quiet for paper grain, shadows, a highlighter band and patterned stamp paper', () => {
    const shadowWidth = 320
    const shadowHeight = 240
    const isInk = (x: number, y: number): boolean => x % 16 < 3 && y % 32 < 20
    const shadow = made(shadowWidth, shadowHeight, (x, y) => {
      const paper = 225 - (110 * x) / shadowWidth - (20 * y) / shadowHeight + 8 * Math.sin(x / 40)
      const grain = ((x * 7919 + y * 104729) % 7) - 3
      return paper - (isInk(x, y) ? 60 : 0) + grain
    })
    expect(countLostInk(shadow, toBlackWhite(shadow))).toBe(0)
    const ramp = made(400, 200, (x, y) => Math.round(240 - (150 * x) / 400) - (x % 20 < 3 && y % 40 < 24 ? 60 : 0))
    expect(countLostInk(ramp, toBlackWhite(ramp))).toBe(0)
    const band = made(1275, 2100, (x, y) => (y >= 1000 && y < 1040 ? greyOf(255, 180, 80) : 245))
    expect(countLostInk(band, toBlackWhite(band))).toBe(0)
    const stamp = made(600, 840, (x, y) => {
      if (Math.hypot(x - 300, y - 420) <= 70) return 95
      let base = 215 + Math.round(8 * Math.sin(x / 90) + 5 * Math.sin(y / 130))
      if (Math.sin((x + 6 * Math.sin(y / 14)) / 4.5) > 0.3) base -= 10
      return base
    })
    expect(countLostInk(stamp, toBlackWhite(stamp))).toBe(0)
  })

  it('runs an A4 page at 300 dpi within 1.5 times of the earlier window method', () => {
    const width = 2480
    const height = 3508
    const p = made(width, height, (x, y) => {
      const paper = 235 - Math.round((40 * x) / width)
      const ink = x % 25 < 3 && y % 60 < 40
      return paper - (ink ? 60 : 0) + (((x * 7919 + y * 13) % 7) - 3)
    })
    // The method as it was, kept only to measure the new one against it.
    const earlier = (src: GreyPlane): GreyPlane => {
      const { width: w, height: h, data } = src
      const side = Math.max(15, Math.round(Math.max(w, h) / 16))
      const r = Math.floor(side / 2)
      const stride = w + 1
      const sums = new Uint32Array(stride * (h + 1))
      for (let y = 0; y < h; y += 1) {
        let row = 0
        for (let x = 0; x < w; x += 1) {
          row += data[y * w + x]!
          sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row
        }
      }
      const out = new Uint8Array(w * h)
      for (let y = 0; y < h; y += 1) {
        const y0 = Math.max(0, y - r)
        const y1 = Math.min(h, y + r + 1)
        for (let x = 0; x < w; x += 1) {
          const x0 = Math.max(0, x - r)
          const x1 = Math.min(w, x + r + 1)
          const total = sums[y1 * stride + x1]! - sums[y0 * stride + x1]! - sums[y1 * stride + x0]! + sums[y0 * stride + x0]!
          const mean = total / ((x1 - x0) * (y1 - y0))
          const v = data[y * w + x]!
          out[y * w + x] = v <= 50 || v < 0.9 * mean ? 0 : 255
        }
      }
      return { width: w, height: h, data: out }
    }
    let before = Infinity
    let now = Infinity
    for (let run = 0; run < 3; run += 1) {
      let start = performance.now()
      earlier(p)
      before = Math.min(before, performance.now() - start)
      start = performance.now()
      toBlackWhite(p)
      now = Math.min(now, performance.now() - start)
    }
    expect(now).toBeLessThanOrEqual(before * 1.5)
  })
})
