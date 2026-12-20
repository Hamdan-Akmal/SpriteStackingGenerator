import type { GeneratedSlice } from '../types/project'

export interface SheetOptions {
  columns: number
  rows: number
  tileWidth: number
  tileHeight: number
  padding: number
  nearestNeighbor: boolean
}

export interface SheetResult {
  canvas: HTMLCanvasElement
  url: string
  blob: Blob
  columns: number
  rows: number
  width: number
  height: number
}

export class SpriteSheetGenerator {
  generate(slices: GeneratedSlice[], options: SheetOptions, maxTextureSize = 16384): SheetResult {
    if (!slices.length) throw new Error('Generate slices before creating a spritesheet')
    if (options.tileWidth < 1 || options.tileHeight < 1) throw new Error('Tile dimensions must be positive')
    const columns = options.columns > 0 ? options.columns : Math.ceil(Math.sqrt(slices.length))
    const rows = options.rows > 0 ? options.rows : Math.ceil(slices.length / columns)
    if (columns * rows < slices.length) throw new Error('The configured grid is too small for the generated slices')

    const width = columns * options.tileWidth + Math.max(0, columns - 1) * options.padding
    const height = rows * options.tileHeight + Math.max(0, rows - 1) * options.padding
    if (width > maxTextureSize || height > maxTextureSize || width * height > 67108864) {
      throw new Error(`Spritesheet dimensions exceed this device's safe limit (${maxTextureSize} px per side / 64 megapixels)`)
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context unavailable')
    context.clearRect(0, 0, width, height)
    context.imageSmoothingEnabled = !options.nearestNeighbor
    if (context.imageSmoothingEnabled) context.imageSmoothingQuality = 'high'

    slices.forEach((slice, index) => {
      const column = index % columns
      const row = Math.floor(index / columns)
      const x = column * (options.tileWidth + options.padding)
      const y = row * (options.tileHeight + options.padding)
      const scale = Math.min(options.tileWidth / slice.canvas.width, options.tileHeight / slice.canvas.height)
      const drawWidth = slice.canvas.width * scale
      const drawHeight = slice.canvas.height * scale
      const offsetX = x + (options.tileWidth - drawWidth) / 2
      const offsetY = y + (options.tileHeight - drawHeight) / 2
      context.drawImage(slice.canvas, offsetX, offsetY, drawWidth, drawHeight)
    })

    let url = ''
    let blob: Blob
    const dataUrl = canvas.toDataURL('image/png')
    url = dataUrl
    const binary = atob(dataUrl.split(',')[1])
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    blob = new Blob([bytes], { type: 'image/png' })
    return { canvas, url, blob, columns, rows, width, height }
  }

  async generateGrouped(
    groups: GeneratedSlice[][],
    options: SheetOptions,
    groupColumns: number,
    maxTextureSize = 16384,
  ): Promise<SheetResult> {
    if (!groups.length || groups.some((group) => group.length === 0)) {
      throw new Error('Every directional group must contain at least one slice')
    }
    if (options.tileWidth < 1 || options.tileHeight < 1) throw new Error('Tile dimensions must be positive')
    const columnsPerGroup = options.columns > 0 ? options.columns : Math.ceil(Math.sqrt(Math.max(...groups.map((group) => group.length))))
    const rowsPerGroup = options.rows > 0
      ? options.rows
      : Math.ceil(Math.max(...groups.map((group) => group.length)) / columnsPerGroup)
    if (groups.some((group) => group.length > columnsPerGroup * rowsPerGroup)) {
      throw new Error('The configured directional grid is too small for its slices')
    }
    const safeGroupColumns = Math.max(1, Math.min(groups.length, Math.floor(groupColumns)))
    const groupRows = Math.ceil(groups.length / safeGroupColumns)
    const columns = columnsPerGroup * safeGroupColumns
    const rows = rowsPerGroup * groupRows
    const width = columns * options.tileWidth + Math.max(0, columns - 1) * options.padding
    const height = rows * options.tileHeight + Math.max(0, rows - 1) * options.padding
    if (width > maxTextureSize || height > maxTextureSize || width * height > 67108864) {
      throw new Error(`Combined spritesheet dimensions exceed this device's safe limit (${maxTextureSize} px per side / 64 megapixels)`)
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context unavailable')
    context.clearRect(0, 0, width, height)
    context.imageSmoothingEnabled = !options.nearestNeighbor
    if (context.imageSmoothingEnabled) context.imageSmoothingQuality = 'high'

    groups.forEach((group, groupIndex) => {
      const groupColumn = groupIndex % safeGroupColumns
      const groupRow = Math.floor(groupIndex / safeGroupColumns)
      group.forEach((slice, sliceIndex) => {
        const column = groupColumn * columnsPerGroup + sliceIndex % columnsPerGroup
        const row = groupRow * rowsPerGroup + Math.floor(sliceIndex / columnsPerGroup)
        const x = column * (options.tileWidth + options.padding)
        const y = row * (options.tileHeight + options.padding)
        const scale = Math.min(options.tileWidth / slice.canvas.width, options.tileHeight / slice.canvas.height)
        const drawWidth = slice.canvas.width * scale
        const drawHeight = slice.canvas.height * scale
        context.drawImage(
          slice.canvas,
          x + (options.tileWidth - drawWidth) / 2,
          y + (options.tileHeight - drawHeight) / 2,
          drawWidth,
          drawHeight,
        )
      })
    })

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result)
        else reject(new Error('Could not encode the directional spritesheet as PNG'))
      }, 'image/png')
    })
    return {
      canvas,
      url: URL.createObjectURL(blob),
      blob,
      columns,
      rows,
      width,
      height,
    }
  }
}
