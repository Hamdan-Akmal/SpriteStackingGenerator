import { PixelProcessor } from './PixelProcessor'
import { SpriteSheetGenerator, type SheetOptions, type SheetResult } from './SpriteSheetGenerator'
import type {
  DirectionalOutput,
  GeneratedSlice,
  ModelForwardAxis,
  ProjectSettings,
  SpriteDirection,
} from '../types/project'

export const DIRECTION_DEFINITIONS: ReadonlyArray<{
  id: SpriteDirection
  label: string
  ordinal: number
}> = [
  { id: 'north', label: 'North', ordinal: 0 },
  { id: 'north_east', label: 'North-East', ordinal: 1 },
  { id: 'east', label: 'East', ordinal: 2 },
  { id: 'south_east', label: 'South-East', ordinal: 3 },
  { id: 'south', label: 'South', ordinal: 4 },
  { id: 'south_west', label: 'South-West', ordinal: 5 },
  { id: 'west', label: 'West', ordinal: 6 },
  { id: 'north_west', label: 'North-West', ordinal: 7 },
]

const forwardAxisAzimuth: Record<ModelForwardAxis, number> = {
  '+Z': 0,
  '-Z': 180,
  '+X': 90,
  '-X': 270,
}

export interface DirectionPlanItem {
  direction: SpriteDirection
  label: string
  azimuth: number
}

export interface DirectionRenderResult {
  slices: GeneratedSlice[]
  comparisonPreview: HTMLCanvasElement
}

export class DirectionalGenerationEngine {
  private active = true
  private readonly pixelProcessor = new PixelProcessor()
  private readonly sheetGenerator = new SpriteSheetGenerator()

  cancel() { this.active = false }
  isActive() { return this.active }

  createPlan(
    startingDirection: SpriteDirection,
    modelForwardAxis: ModelForwardAxis,
    selectedDirection?: SpriteDirection,
  ): DirectionPlanItem[] {
    const startOrdinal = DIRECTION_DEFINITIONS.find((item) => item.id === startingDirection)?.ordinal ?? 0
    const definition = selectedDirection
      ? DIRECTION_DEFINITIONS.filter((item) => item.id === selectedDirection)
      : DIRECTION_DEFINITIONS.map((_, index) => DIRECTION_DEFINITIONS[(startOrdinal + index) % DIRECTION_DEFINITIONS.length])
    return definition.map((item) => ({
      direction: item.id,
      label: item.label,
      azimuth: (forwardAxisAzimuth[modelForwardAxis] + item.ordinal * 45) % 360,
    }))
  }

  async generate(
    settings: ProjectSettings,
    plan: DirectionPlanItem[],
    sharedFrameExtent: number,
    maxTextureSize: number,
    renderDirection: (
      direction: DirectionPlanItem,
      frameExtent: number,
      onProgress: (percent: number, label: string) => void,
    ) => Promise<DirectionRenderResult>,
    onProgress: (percent: number, label: string) => void,
    onDirectionComplete: (output: DirectionalOutput) => void,
    isCancelled: () => boolean,
  ): Promise<{ outputs: DirectionalOutput[]; cancelled: boolean }> {
    this.active = true
    if (!plan.length) throw new Error('Select at least one direction to generate')
    const outputs: DirectionalOutput[] = []
    const sheetOptions: SheetOptions = {
      columns: settings.columns,
      rows: settings.rows,
      tileWidth: settings.tileWidth,
      tileHeight: settings.tileHeight,
      padding: settings.padding,
      nearestNeighbor: settings.nearestNeighbor,
    }

    for (let directionIndex = 0; directionIndex < plan.length; directionIndex++) {
      if (!this.active || isCancelled()) break
      const direction = plan[directionIndex]
      const raw = await renderDirection(direction, sharedFrameExtent, (percent, label) => {
        const progress = (directionIndex + Math.max(0, Math.min(percent, 50)) / 100) / plan.length
        onProgress(Math.floor(progress * 95), `Generating: ${direction.label} · Direction ${directionIndex + 1}/${plan.length} · ${label}`)
      })
      if (!this.active || isCancelled() || raw.slices.length !== settings.sliceCount) {
        raw.slices.forEach((slice) => this.releaseCanvas(slice.canvas))
        break
      }

      const slices: GeneratedSlice[] = []
      try {
        for (let sliceIndex = 0; sliceIndex < raw.slices.length; sliceIndex++) {
          if (!this.active || isCancelled()) break
          const source = raw.slices[sliceIndex]
          const processed = await this.pixelProcessor.process(source.canvas, settings)
          const tile = this.createTileCanvas(processed, settings)
          if (processed !== source.canvas) this.releaseCanvas(processed)
          this.releaseCanvas(source.canvas)
          slices.push({ ...source, canvas: tile })
          const localProgress = 0.5 + ((sliceIndex + 1) / raw.slices.length) * 0.5
          const overall = (directionIndex + localProgress) / plan.length
          onProgress(
            Math.floor(overall * 95),
            `Processing: ${direction.label} · Direction ${directionIndex + 1}/${plan.length} · Slice ${sliceIndex + 1}/${raw.slices.length}`,
          )
          if (sliceIndex < raw.slices.length - 1) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
          }
        }

        if (!this.active || isCancelled() || slices.length !== settings.sliceCount) {
          slices.forEach((slice) => this.releaseCanvas(slice.canvas))
          break
        }

        const sheet = await this.sheetGenerator.generateGrouped([slices], sheetOptions, 1, maxTextureSize)
        this.releaseCanvas(sheet.canvas)
        if (!this.active || isCancelled()) {
          URL.revokeObjectURL(sheet.url)
          slices.forEach((slice) => this.releaseCanvas(slice.canvas))
          break
        }

        const output: DirectionalOutput = {
          direction: direction.direction,
          label: direction.label,
          azimuth: direction.azimuth,
          slices,
          sheet: this.toAsset(sheet),
          comparisonPreview: raw.comparisonPreview,
        }
        outputs.push(output)
        onDirectionComplete(output)
        onProgress(
          Math.floor(((directionIndex + 1) / plan.length) * 95),
          `Complete: ${direction.label} · Direction ${directionIndex + 1}/${plan.length} · ${slices.length}/${settings.sliceCount} slices`,
        )
      } catch (error) {
        slices.forEach((slice) => this.releaseCanvas(slice.canvas))
        throw error
      } finally {
        raw.slices.forEach((slice) => this.releaseCanvas(slice.canvas))
      }
    }

    return { outputs, cancelled: !this.active || isCancelled() }
  }

  async generateCombinedSheet(
    outputs: DirectionalOutput[],
    settings: ProjectSettings,
    maxTextureSize: number,
  ): Promise<SheetResult> {
    const ordered = DIRECTION_DEFINITIONS.map((definition) => outputs.find((output) => output.direction === definition.id))
    if (ordered.some((output) => !output)) throw new Error('Generate all eight directions before building the combined spritesheet')
    return this.sheetGenerator.generateGrouped(
      ordered.map((output) => output!.slices),
      {
        columns: settings.columns,
        rows: settings.rows,
        tileWidth: settings.tileWidth,
        tileHeight: settings.tileHeight,
        padding: settings.padding,
        nearestNeighbor: settings.nearestNeighbor,
      },
      settings.directionGroupColumns,
      maxTextureSize,
    )
  }

  private createTileCanvas(source: HTMLCanvasElement, settings: ProjectSettings) {
    const canvas = document.createElement('canvas')
    canvas.width = settings.tileWidth
    canvas.height = settings.tileHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context unavailable')
    context.imageSmoothingEnabled = !settings.nearestNeighbor
    if (context.imageSmoothingEnabled) context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    return canvas
  }

  private toAsset(sheet: SheetResult) {
    return {
      url: sheet.url,
      blob: sheet.blob,
      columns: sheet.columns,
      rows: sheet.rows,
      width: sheet.width,
      height: sheet.height,
    }
  }

  private releaseCanvas(canvas: HTMLCanvasElement) {
    canvas.width = 0
    canvas.height = 0
  }
}
