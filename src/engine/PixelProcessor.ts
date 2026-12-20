import type { ProjectSettings } from '../types/project'

interface PaletteBin {
  key: number
  r: number
  g: number
  b: number
  count: number
}

interface PaletteBox {
  bins: PaletteBin[]
  count: number
}

export class PixelProcessor {
  async process(source: HTMLCanvasElement, settings: ProjectSettings): Promise<HTMLCanvasElement> {
    if (!settings.pixelationEnabled) return source

    const output = document.createElement('canvas')
    output.width = settings.pixelResolution
    output.height = settings.pixelResolution
    const context = output.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Canvas 2D context unavailable')
    context.imageSmoothingEnabled = !settings.nearestNeighbor
    context.clearRect(0, 0, output.width, output.height)
    context.drawImage(source, 0, 0, output.width, output.height)

    if (settings.paletteMode === 'original') return output

    const image = context.getImageData(0, 0, output.width, output.height)
    const paletteLimit = settings.paletteMode === 'custom'
      ? settings.paletteSize
      : Number(settings.paletteMode)
    const palette = this.createPalette(image.data, Math.max(2, Math.min(256, paletteLimit || 16)))
    this.applyPalette(image.data, palette, settings.dithering, output.width)
    context.putImageData(image, 0, 0)
    return output
  }

  private createPalette(data: Uint8ClampedArray, maxColors: number): Array<[number, number, number]> {
    const histogram = new Map<number, PaletteBin>()
    for (let offset = 0; offset < data.length; offset += 4) {
      if (data[offset + 3] === 0) continue
      const r5 = data[offset] >> 3
      const g5 = data[offset + 1] >> 3
      const b5 = data[offset + 2] >> 3
      const key = (r5 << 10) | (g5 << 5) | b5
      const bin = histogram.get(key)
      if (bin) {
        bin.r += data[offset]
        bin.g += data[offset + 1]
        bin.b += data[offset + 2]
        bin.count++
      } else {
        histogram.set(key, { key, r: data[offset], g: data[offset + 1], b: data[offset + 2], count: 1 })
      }
    }

    const bins = [...histogram.values()].map((bin) => ({
      ...bin,
      r: bin.r / bin.count,
      g: bin.g / bin.count,
      b: bin.b / bin.count,
    }))
    if (!bins.length) return [[0, 0, 0]]
    const boxes: PaletteBox[] = [{ bins, count: bins.reduce((total, bin) => total + bin.count, 0) }]

    while (boxes.length < maxColors) {
      let candidateIndex = -1
      let candidateScore = -1
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i]
        if (box.bins.length < 2) continue
        const ranges = this.channelRanges(box.bins)
        const score = Math.max(...ranges) * box.count
        if (score > candidateScore) {
          candidateIndex = i
          candidateScore = score
        }
      }
      if (candidateIndex < 0) break

      const box = boxes[candidateIndex]
      const ranges = this.channelRanges(box.bins)
      const channel = ranges.indexOf(Math.max(...ranges))
      const channelName = (['r', 'g', 'b'] as const)[channel]
      const sorted = [...box.bins].sort((a, b) => a[channelName] - b[channelName])
      const halfCount = box.count / 2
      let splitIndex = 0
      let accumulated = 0
      while (splitIndex < sorted.length - 1 && accumulated < halfCount) {
        accumulated += sorted[splitIndex].count
        splitIndex++
      }
      const left = sorted.slice(0, splitIndex)
      const right = sorted.slice(splitIndex)
      if (!left.length || !right.length) break
      boxes.splice(candidateIndex, 1,
        { bins: left, count: left.reduce((total, bin) => total + bin.count, 0) },
        { bins: right, count: right.reduce((total, bin) => total + bin.count, 0) },
      )
    }

    return boxes.map((box) => {
      const total = box.bins.reduce((sum, bin) => sum + bin.count, 0)
      return [
        Math.round(box.bins.reduce((sum, bin) => sum + bin.r * bin.count, 0) / total),
        Math.round(box.bins.reduce((sum, bin) => sum + bin.g * bin.count, 0) / total),
        Math.round(box.bins.reduce((sum, bin) => sum + bin.b * bin.count, 0) / total),
      ]
    })
  }

  private channelRanges(bins: PaletteBin[]): [number, number, number] {
    const ranges: [number, number, number] = [0, 0, 0]
    for (const channel of ['r', 'g', 'b'] as const) {
      let min = 255
      let max = 0
      for (const bin of bins) {
        min = Math.min(min, bin[channel])
        max = Math.max(max, bin[channel])
      }
      ranges[channel === 'r' ? 0 : channel === 'g' ? 1 : 2] = max - min
    }
    return ranges
  }

  private applyPalette(data: Uint8ClampedArray, palette: Array<[number, number, number]>, dithering: boolean, width: number) {
    const cache = new Map<number, number>()
    for (let offset = 0; offset < data.length; offset += 4) {
      if (data[offset + 3] === 0) continue
      const pixel = offset / 4
      const x = pixel % width
      const y = Math.floor(pixel / width)
      const key = ((data[offset] >> 3) << 10) | ((data[offset + 1] >> 3) << 5) | (data[offset + 2] >> 3)
      let colorIndex = cache.get(key)
      if (colorIndex === undefined || dithering) {
        let closestDistance = Number.POSITIVE_INFINITY
        colorIndex = 0
        for (let i = 0; i < palette.length; i++) {
          const color = palette[i]
          const dr = data[offset] - color[0]
          const dg = data[offset + 1] - color[1]
          const db = data[offset + 2] - color[2]
          const distance = dr * dr + dg * dg + db * db
          if (distance < closestDistance) {
            closestDistance = distance
            colorIndex = i
          }
        }
        cache.set(key, colorIndex)
      }
      const color = palette[colorIndex]
      const error = [
        data[offset] - color[0],
        data[offset + 1] - color[1],
        data[offset + 2] - color[2],
      ]
      data[offset] = color[0]
      data[offset + 1] = color[1]
      data[offset + 2] = color[2]
      if (dithering) {
        if (x + 1 < width) this.spreadError(data, offset + 4, error, 7 / 16)
        if (y + 1 < data.length / (width * 4)) {
          if (x > 0) this.spreadError(data, offset + (width - 1) * 4, error, 3 / 16)
          this.spreadError(data, offset + width * 4, error, 5 / 16)
          if (x + 1 < width) this.spreadError(data, offset + (width + 1) * 4, error, 1 / 16)
        }
      }
    }
  }

  private spreadError(data: Uint8ClampedArray, offset: number, error: number[], weight: number) {
    if (offset >= data.length || data[offset + 3] === 0) return
    for (let channel = 0; channel < 3; channel++) {
      data[offset + channel] += error[channel] * weight
    }
  }
}
