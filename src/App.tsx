import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import Header from './components/Header'
import ModelViewer, { type ModelViewerHandle } from './components/ModelViewer'
import ModelSettings from './components/ModelSettings'
import GenerationSettings from './components/GenerationSettings'
import DirectionalGenerationPanel from './components/DirectionalGenerationPanel'
import SlicePreview from './components/SlicePreview'
import ExportPanel from './components/ExportPanel'
import ProgressIndicator from './components/ProgressIndicator'
import DiagnosticDialog from './components/DiagnosticDialog'
import type { DirectionalOutput, GeneratedSlice, ModelInfo, ProjectSettings, SheetAsset, SliceDiagnosticReport, SpriteDirection } from './types/project'
import { PixelProcessor } from './engine/PixelProcessor'
import { SpriteSheetGenerator } from './engine/SpriteSheetGenerator'
import { DIRECTION_DEFINITIONS, DirectionalGenerationEngine } from './engine/DirectionalGenerationEngine'
import { getEffectiveRenderResolution } from './engine/RenderQuality'
import { downloadBlob, downloadJson, downloadPng } from './utils/downloadUtils'
import './styles.css'

const defaultSettings: ProjectSettings = {
  upAxis: 'Y',
  sliceCount: 64,
  sliceThickness: 0,
  sliceOverlap: 1.05,
  verticalOffset: 0,
  order: 'bottom_to_top',
  renderResolution: 64,
  supersampling: 2,
  pixelSnapping: true,
  reconstructionSmoothing: false,
  layerAlignmentCorrection: true,
  projectionMode: 'top-down',
  generationMode: 'single',
  cameraAngle: 0,
  cameraAzimuth: 45,
  cameraElevation: 35.264,
  framingMargin: 1.2,
  cameraZoom: 1,
  startingDirection: 'north',
  modelForwardAxis: '+Z',
  directionGroupColumns: 4,
  orthographic: true,
  lightingIntensity: 2,
  ambientIntensity: 1,
  exposure: 1,
  shadows: true,
  transparentBackground: true,
  backgroundColor: '#17191d',
  pixelResolution: 128,
  pixelationEnabled: true,
  paletteMode: 'original',
  paletteSize: 16,
  dithering: false,
  nearestNeighbor: true,
  pixelSharpness: 1,
  columns: 0,
  rows: 0,
  padding: 0,
  tileWidth: 128,
  tileHeight: 128,
  modelPosition: { x: 0, y: 0, z: 0 },
  modelScale: 1,
}

function App() {
  const viewerRef = useRef<ModelViewerHandle>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const directionalEngineRef = useRef(new DirectionalGenerationEngine())
  const cameraChangeTimerRef = useRef<number | null>(null)
  const directionalUrlsRef = useRef(new Set<string>())
  const cancelRequestedRef = useRef(false)
  const [settings, setSettings] = useState<ProjectSettings>(defaultSettings)
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null)
  const [slices, setSlices] = useState<GeneratedSlice[]>([])
  const [sheetUrl, setSheetUrl] = useState<string | null>(null)
  const [sheetBlob, setSheetBlob] = useState<Blob | null>(null)
  const [progress, setProgress] = useState<{ percent: number; label: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [diagnostic, setDiagnostic] = useState<SliceDiagnosticReport | null>(null)
  const [comparisonPreview, setComparisonPreview] = useState<HTMLCanvasElement | null>(null)
  const [directionalOutputs, setDirectionalOutputs] = useState<DirectionalOutput[]>([])
  const [selectedDirection, setSelectedDirection] = useState<SpriteDirection>('north')
  const [combinedSheet, setCombinedSheet] = useState<SheetAsset | null>(null)
  const [bottomPanelHeight, setBottomPanelHeight] = useState(280)
  const resizeStart = useRef<{ y: number; height: number } | null>(null)

  useEffect(() => {
    const activeUrls = new Set([
      ...directionalOutputs.map((output) => output.sheet.url),
      ...(combinedSheet ? [combinedSheet.url] : []),
    ])
    for (const url of directionalUrlsRef.current) {
      if (!activeUrls.has(url)) {
        URL.revokeObjectURL(url)
        directionalUrlsRef.current.delete(url)
      }
    }
    for (const url of activeUrls) {
      if (url.startsWith('blob:')) directionalUrlsRef.current.add(url)
    }
  }, [combinedSheet, directionalOutputs])

  useEffect(() => () => {
    directionalUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    if (cameraChangeTimerRef.current !== null) window.clearTimeout(cameraChangeTimerRef.current)
  }, [])

  useEffect(() => {
    const fitPanelToViewport = () => {
      const maxHeight = Math.max(180, window.innerHeight - 52 - 6 - 220)
      setBottomPanelHeight((height) => Math.min(height, maxHeight))
    }
    window.addEventListener('resize', fitPanelToViewport)
    fitPanelToViewport()
    return () => window.removeEventListener('resize', fitPanelToViewport)
  }, [])

  const clampBottomPanelHeight = (height: number) => {
    const minHeight = 180
    const maxHeight = Math.max(minHeight, window.innerHeight - 52 - 6 - 220)
    return Math.max(minHeight, Math.min(maxHeight, height))
  }

  const handleResizePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    resizeStart.current = { y: event.clientY, height: bottomPanelHeight }
  }

  const handleResizePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!resizeStart.current) return
    const delta = resizeStart.current.y - event.clientY
    setBottomPanelHeight(clampBottomPanelHeight(resizeStart.current.height + delta))
  }

  const handleResizePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    resizeStart.current = null
  }

  const handleResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      setBottomPanelHeight((height) => clampBottomPanelHeight(height + (event.key === 'ArrowUp' ? 20 : -20)))
    }
  }

  const openImport = () => inputRef.current?.click()

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setError(null)
    setProgress({ percent: 5, label: 'Loading model...' })
    try {
      await viewerRef.current?.loadFiles(Array.from(files))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load model')
    } finally {
      setProgress(null)
    }
  }

  const handleModelLoaded = useCallback((info: ModelInfo) => {
    setModelInfo(info)
    setDiagnostic(null)
    setComparisonPreview(null)
    setSlices([])
    setSheetUrl(null)
    setSheetBlob(null)
    setDirectionalOutputs([])
    setCombinedSheet(null)
  }, [])

  const clearGeneratedOutput = () => {
    setDiagnostic(null)
    setComparisonPreview(null)
    setSlices([])
    setSheetUrl(null)
    setSheetBlob(null)
    setDirectionalOutputs([])
    setCombinedSheet(null)
  }

  const updateSettings = (patch: Partial<ProjectSettings>) => {
    clearGeneratedOutput()
    setSettings((current) => ({ ...current, ...patch }))
  }

  const handleViewportCameraChange = (camera: { azimuth: number; elevation: number; zoom: number }) => {
    const azimuth = (camera.azimuth % 360 + 360) % 360
    const zoom = Math.max(0.5, Math.min(2, camera.zoom))
    if (settings.projectionMode === 'top-down' && camera.elevation >= 88.9) {
      setSettings((current) => ({ ...current, cameraAngle: (360 - azimuth) % 360, cameraZoom: zoom }))
    } else {
      setSettings((current) => ({
        ...current,
        ...(current.projectionMode === 'top-down' ? { projectionMode: 'custom' as const } : {}),
        cameraAzimuth: azimuth,
        cameraElevation: Math.max(1, Math.min(89, camera.elevation)),
        cameraZoom: zoom,
      }))
    }
    if (cameraChangeTimerRef.current !== null) window.clearTimeout(cameraChangeTimerRef.current)
    cameraChangeTimerRef.current = window.setTimeout(clearGeneratedOutput, 350)
  }

  const resetCamera = () => {
    if (settings.projectionMode === 'top-down') {
      updateSettings({ cameraAngle: 0, cameraZoom: 1, framingMargin: 1.2 })
      return
    }
    updateSettings({ cameraAzimuth: 45, cameraElevation: 35.264, cameraZoom: 1, framingMargin: 1.2 })
  }

  const reset = () => {
    viewerRef.current?.resetModel()
    clearGeneratedOutput()
    setError(null)
  }

  const generateDirectional = async (selected?: SpriteDirection) => {
    const viewer = viewerRef.current
    if (!modelInfo || !viewer) return
    if (settings.projectionMode === 'top-down') {
      setError('Choose Isometric or Custom Angle projection for 8-direction generation.')
      return
    }

    cancelRequestedRef.current = false
    directionalEngineRef.current = new DirectionalGenerationEngine()
    setGenerating(true)
    setError(null)
    try {
      if (!diagnostic) {
        const report = await viewer.generateDiagnostic(settings, (percent, label) => {
          setProgress({ percent, label: `Camera check · ${label}` })
        })
        if (cancelRequestedRef.current) return
        if (!report.canContinue) {
          setDiagnostic(report)
          setComparisonPreview(report.topPreview)
          setError(report.warnings.join(' ') || 'Inspect the diagnostic renders before generating directions.')
          return
        }
      } else if (!diagnostic.canContinue) {
        setError(diagnostic.warnings.join(' ') || 'Fix the diagnostic render before generating directions.')
        return
      }

      const allDirections = directionalEngineRef.current.createPlan('north', settings.modelForwardAxis)
      const plan = directionalEngineRef.current.createPlan(settings.startingDirection, settings.modelForwardAxis, selected)
      const frameExtent = viewer.getDirectionalFrameExtent(settings, allDirections.map((direction) => direction.azimuth))
      const maxTextureSize = viewer.getMaxTextureSize()
      const completed = new Map(directionalOutputs.map((output) => [output.direction, output]))
      const result = await directionalEngineRef.current.generate(
        settings,
        plan,
        frameExtent,
        maxTextureSize,
        async (direction, sharedExtent, onSliceProgress) => viewer.generateSlicesForDirection(
          { ...settings, cameraAzimuth: direction.azimuth },
          direction.azimuth,
          sharedExtent,
          onSliceProgress,
        ),
        (percent, label) => setProgress({ percent, label }),
        (output) => {
          completed.set(output.direction, output)
          setCombinedSheet(null)
          setDirectionalOutputs([...completed.values()])
          if (selected || completed.size === 1) setSelectedDirection(output.direction)
        },
        () => cancelRequestedRef.current,
      )

      const outputs = [...completed.values()]
      if (result.cancelled) {
        setError(`Generation cancelled after ${result.outputs.length} direction(s) completed; previous outputs were retained.`)
        return
      }
      if (DIRECTION_DEFINITIONS.every((direction) => completed.has(direction.id))) {
        const combined = await directionalEngineRef.current.generateCombinedSheet(
          outputs,
          settings,
          maxTextureSize,
        )
        if (cancelRequestedRef.current) {
          URL.revokeObjectURL(combined.url)
          combined.canvas.width = 0
          combined.canvas.height = 0
          setError('Generation cancelled before the combined spritesheet was finalized.')
          return
        }
        setCombinedSheet({
          url: combined.url,
          blob: combined.blob,
          columns: combined.columns,
          rows: combined.rows,
          width: combined.width,
          height: combined.height,
        })
        combined.canvas.width = 0
        combined.canvas.height = 0
      }
      setProgress({ percent: 100, label: selected ? 'Direction complete' : 'All eight directions complete' })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Directional generation failed')
    } finally {
      setGenerating(false)
      window.setTimeout(() => setProgress(null), 800)
    }
  }

  const generate = async () => {
    if (!modelInfo || !viewerRef.current) return
    if (settings.generationMode === 'eight-directions') {
      await generateDirectional()
      return
    }
    cancelRequestedRef.current = false
    setGenerating(true)
    setError(null)
    try {
      if (!diagnostic) {
        const report = await viewerRef.current.generateDiagnostic(settings, (percent, label) => {
          setProgress({ percent, label })
        })
        setDiagnostic(report)
        setComparisonPreview(report.topPreview)
        if (!report.canContinue) setError(report.warnings.join(' '))
        return
      }
      if (!diagnostic.canContinue) return
      setDiagnostic(null)
      setSheetUrl(null)
      setSheetBlob(null)
      const rawSlices = await viewerRef.current.generateSlices(settings, (percent, label) => {
        setProgress({ percent, label })
      })
      if (rawSlices.length !== settings.sliceCount || !viewerRef.current.isGenerationActive()) {
        setSlices([])
        setError('Generation was cancelled before all slices were rendered.')
        return
      }
      const pixel = new PixelProcessor()
      const processed: GeneratedSlice[] = []
      for (let i = 0; i < rawSlices.length; i++) {
        if (!viewerRef.current?.isGenerationActive()) break
        const canvas = await pixel.process(rawSlices[i].canvas, settings)
        processed.push({ ...rawSlices[i], canvas })
        setProgress({ percent: 55 + Math.round(((i + 1) / rawSlices.length) * 35), label: `Pixel processing ${i + 1}/${rawSlices.length}` })
      }
      if (processed.length !== rawSlices.length) {
        setSlices([])
        setError('Generation was cancelled before all slices were processed.')
        return
      }
      setSlices(processed)

      const sheet = new SpriteSheetGenerator()
      const tileWidth = settings.tileWidth
      const tileHeight = settings.tileHeight
      const result = sheet.generate(processed, {
        columns: settings.columns,
        rows: settings.rows,
        tileWidth,
        tileHeight,
        padding: settings.padding,
        nearestNeighbor: settings.nearestNeighbor,
      }, viewerRef.current.getMaxTextureSize())
      setSheetUrl(result.url)
      setSheetBlob(result.blob)
      setProgress({ percent: 100, label: 'Spritesheet complete' })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Generation failed')
    } finally {
      setGenerating(false)
      window.setTimeout(() => setProgress(null), 500)
    }
  }

  const cancelGeneration = () => {
    cancelRequestedRef.current = true
    directionalEngineRef.current.cancel()
    viewerRef.current?.cancelGeneration()
  }

  const metadata = () => {
    if (!modelInfo) return null
    const bounds = viewerRef.current?.getWorldBounds()
    const columns = settings.columns || Math.ceil(Math.sqrt(slices.length || 1))
    const modelDimensions = bounds
      ? {
          width: bounds.max.x - bounds.min.x,
          height: bounds.max.y - bounds.min.y,
          depth: bounds.max.z - bounds.min.z,
        }
      : { width: modelInfo.width, height: modelInfo.height, depth: modelInfo.depth }
    const topDown = settings.projectionMode === 'top-down'
    const angle = (topDown ? settings.cameraAngle : settings.cameraAzimuth) * Math.PI / 180
    const elevation = topDown ? Math.PI / 2 : settings.cameraElevation * Math.PI / 180
    const cameraQuaternion = slices[0]?.cameraQuaternion
    const cameraDirection = topDown
      ? { x: 0, y: -1, z: 0 }
      : {
          x: -Math.sin(angle) * Math.cos(elevation),
          y: -Math.sin(elevation),
          z: -Math.cos(angle) * Math.cos(elevation),
        }
    const cameraUp = topDown
      ? { x: Math.sin(angle), y: 0, z: -Math.cos(angle) }
      : {
          x: -Math.sin(angle) * Math.sin(elevation),
          y: Math.cos(elevation),
          z: -Math.cos(angle) * Math.sin(elevation),
        }
    const frameWidth = slices[0]?.frameWidth ?? 0
    const frameHeight = slices[0]?.frameHeight ?? 0
    return {
      name: modelInfo.filename.replace(/\.[^.]+$/, ''),
      format: 'stackforge',
      version: '1.0',
      axis: settings.upAxis,
      sliceCount: slices.length,
      quality: {
        sliceOverlap: settings.sliceOverlap,
        pixelSnapping: settings.pixelSnapping,
        supersampling: settings.supersampling,
        reconstructionSmoothing: settings.reconstructionSmoothing,
        layerAlignmentCorrection: settings.layerAlignmentCorrection,
        intermediateRenderResolution: getEffectiveRenderResolution(settings),
        finalTileResolution: { width: settings.tileWidth, height: settings.tileHeight },
      },
      tileWidth: settings.tileWidth,
      tileHeight: settings.tileHeight,
      projectionMode: settings.projectionMode,
      columns,
      rows: settings.rows || Math.ceil(slices.length / columns),
      padding: settings.padding,
      sliceThickness: (slices[0]?.top ?? 0) - (slices[0]?.bottom ?? 0) || modelDimensions.height / (settings.sliceCount || 1),
      nominalSliceThickness: modelDimensions.height / Math.max(settings.sliceCount, 1),
      verticalOffset: settings.verticalOffset,
      order: settings.order,
      verticalSliceSpacing: slices.length > 1
        ? Math.abs(slices[1].stackVerticalPosition - slices[0].stackVerticalPosition)
        : modelDimensions.height / Math.max(settings.sliceCount, 1),
      modelDimensions,
      cameraOrientation: {
        mode: settings.projectionMode,
        azimuthDegrees: topDown ? settings.cameraAngle : settings.cameraAzimuth,
        elevationDegrees: topDown ? 90 : settings.cameraElevation,
        projection: 'orthographic',
        framingMargin: settings.framingMargin,
        zoom: settings.cameraZoom,
        direction: cameraDirection,
        up: cameraUp,
        quaternion: cameraQuaternion ?? null,
        framing: {
          width: frameWidth,
          height: frameHeight,
          left: -frameWidth / 2,
          right: frameWidth / 2,
          top: frameHeight / 2,
          bottom: -frameHeight / 2,
          margin: settings.framingMargin,
          zoom: settings.cameraZoom,
        },
      },
      projectedLayerOffsets: slices.map((slice) => ({
        index: slice.index,
        xPixels: slice.projectedLayerOffset.x * settings.tileWidth / Math.max(slice.width, 1),
        yPixels: slice.projectedLayerOffset.y * settings.tileHeight / Math.max(slice.height, 1),
        cameraDepth: slice.cameraDepthOffset,
      })),
      layers: slices.map((slice, sheetIndex) => ({
        index: slice.index,
        sheetIndex,
        column: sheetIndex % columns,
        row: Math.floor(sheetIndex / columns),
        verticalOffset: slice.verticalOffset,
        bottom: slice.bottom,
        top: slice.top,
        nominalBottom: slice.nominalBottom,
        nominalTop: slice.nominalTop,
        overlapFactor: slice.overlapFactor,
        projectedOffset: {
          xPixels: slice.projectedLayerOffset.x * settings.tileWidth / Math.max(slice.width, 1),
          yPixels: slice.projectedLayerOffset.y * settings.tileHeight / Math.max(slice.height, 1),
          cameraDepth: slice.cameraDepthOffset,
        },
      })),
    }
  }

  const directionalMetadata = () => {
    if (!modelInfo) return null
    const bounds = viewerRef.current?.getWorldBounds()
    const modelDimensions = bounds
      ? {
          width: bounds.max.x - bounds.min.x,
          height: bounds.max.y - bounds.min.y,
          depth: bounds.max.z - bounds.min.z,
        }
      : { width: modelInfo.width, height: modelInfo.height, depth: modelInfo.depth }
    const orderedDefinitions = DIRECTION_DEFINITIONS
    const allAzimuths = directionalEngineRef.current.createPlan('north', settings.modelForwardAxis)
    const columnsPerGroup = settings.columns || Math.ceil(Math.sqrt(settings.sliceCount))
    const rowsPerGroup = settings.rows || Math.ceil(settings.sliceCount / columnsPerGroup)
    const groupColumns = Math.max(1, Math.min(8, settings.directionGroupColumns))
    const groupRows = Math.ceil(8 / groupColumns)
    const combinedColumns = columnsPerGroup * groupColumns
    const combinedRows = rowsPerGroup * groupRows
    const combinedDimensions = combinedSheet
      ? { width: combinedSheet.width, height: combinedSheet.height }
      : {
          width: combinedColumns * settings.tileWidth + Math.max(0, combinedColumns - 1) * settings.padding,
          height: combinedRows * settings.tileHeight + Math.max(0, combinedRows - 1) * settings.padding,
        }

    return {
      format: 'stackforge',
      version: '2.0',
      model: {
        name: modelInfo.filename.replace(/\.[^.]+$/, ''),
        dimensions: modelDimensions,
        upAxis: settings.upAxis,
      },
      projection: settings.projectionMode,
      generationMode: 'eight-directions',
      cameraElevation: settings.cameraElevation,
      baseCameraAzimuth: settings.cameraAzimuth,
      cameraFraming: {
        width: directionalOutputs[0]?.slices[0]?.frameWidth ?? 0,
        height: directionalOutputs[0]?.slices[0]?.frameHeight ?? 0,
        left: -(directionalOutputs[0]?.slices[0]?.frameWidth ?? 0) / 2,
        right: (directionalOutputs[0]?.slices[0]?.frameWidth ?? 0) / 2,
        top: (directionalOutputs[0]?.slices[0]?.frameHeight ?? 0) / 2,
        bottom: -(directionalOutputs[0]?.slices[0]?.frameHeight ?? 0) / 2,
        center: directionalOutputs[0]?.slices[0]
          ? {
              x: directionalOutputs[0].slices[0].frameCenterX,
              y: directionalOutputs[0].slices[0].frameCenterY,
              z: directionalOutputs[0].slices[0].frameCenterZ,
            }
          : null,
        margin: settings.framingMargin,
        zoom: settings.cameraZoom,
      },
      directionConvention: {
        modelForwardAxis: settings.modelForwardAxis,
        azimuthIncreasesToward: '+X',
        startingDirection: settings.startingDirection,
        sliceOrder: settings.order,
      },
      sliceCount: settings.sliceCount,
      quality: {
        sliceOverlap: settings.sliceOverlap,
        pixelSnapping: settings.pixelSnapping,
        supersampling: settings.supersampling,
        reconstructionSmoothing: settings.reconstructionSmoothing,
        layerAlignmentCorrection: settings.layerAlignmentCorrection,
        intermediateRenderResolution: getEffectiveRenderResolution(settings),
        finalTileResolution: { width: settings.tileWidth, height: settings.tileHeight },
      },
      directionCount: 8,
      generatedDirectionCount: directionalOutputs.length,
      sliceThickness: directionalOutputs[0]?.slices[0]
        ? directionalOutputs[0].slices[0].top - directionalOutputs[0].slices[0].bottom
        : modelDimensions.height / Math.max(settings.sliceCount, 1),
      verticalSliceSpacing: modelDimensions.height / Math.max(settings.sliceCount, 1),
      tileWidth: settings.tileWidth,
      tileHeight: settings.tileHeight,
      combinedSpritesheet: {
        layout: {
          directionsPerRow: groupColumns,
          slicesPerDirection: { columns: columnsPerGroup, rows: rowsPerGroup },
        },
        dimensions: combinedDimensions,
        columns: combinedColumns,
        rows: combinedRows,
      },
      directions: orderedDefinitions.map((definition) => {
        const output = directionalOutputs.find((entry) => entry.direction === definition.id)
        const cameraPlan = allAzimuths.find((entry) => entry.direction === definition.id)
        const groupIndex = definition.ordinal
        const groupColumn = groupIndex % groupColumns
        const groupRow = Math.floor(groupIndex / groupColumns)
        return {
          name: definition.id,
          label: definition.label,
          azimuth: output?.azimuth ?? cameraPlan?.azimuth ?? 0,
          cameraOrientation: output?.slices[0]
            ? {
                projection: 'orthographic',
                azimuthDegrees: output.azimuth,
                elevationDegrees: settings.cameraElevation,
                direction: {
                  x: -Math.sin((output.azimuth * Math.PI) / 180) * Math.cos((settings.cameraElevation * Math.PI) / 180),
                  y: -Math.sin((settings.cameraElevation * Math.PI) / 180),
                  z: -Math.cos((output.azimuth * Math.PI) / 180) * Math.cos((settings.cameraElevation * Math.PI) / 180),
                },
                up: {
                  x: -Math.sin((output.azimuth * Math.PI) / 180) * Math.sin((settings.cameraElevation * Math.PI) / 180),
                  y: Math.cos((settings.cameraElevation * Math.PI) / 180),
                  z: -Math.cos((output.azimuth * Math.PI) / 180) * Math.sin((settings.cameraElevation * Math.PI) / 180),
                },
                quaternion: output.slices[0].cameraQuaternion,
              }
            : null,
          status: output ? 'complete' : 'not-generated',
          sliceCount: output?.slices.length ?? 0,
          spritesheet: output
            ? {
                dimensions: { width: output.sheet.width, height: output.sheet.height },
                columns: output.sheet.columns,
                rows: output.sheet.rows,
              }
            : null,
          combinedGroup: {
            column: groupColumn,
            row: groupRow,
            x: groupColumn * (columnsPerGroup * settings.tileWidth + columnsPerGroup * settings.padding),
            y: groupRow * (rowsPerGroup * settings.tileHeight + rowsPerGroup * settings.padding),
          },
          slices: (output?.slices ?? []).map((slice, arrayIndex) => {
            const column = arrayIndex % columnsPerGroup
            const row = Math.floor(arrayIndex / columnsPerGroup)
            return {
              index: slice.index,
              orderIndex: arrayIndex,
              verticalOffset: slice.verticalOffset,
              bottom: slice.bottom,
              top: slice.top,
              nominalBottom: slice.nominalBottom,
              nominalTop: slice.nominalTop,
              overlapFactor: slice.overlapFactor,
              individualSheetCell: {
                column,
                row,
                x: column * (settings.tileWidth + settings.padding),
                y: row * (settings.tileHeight + settings.padding),
              },
              combinedSheetCell: {
                column: groupColumn * columnsPerGroup + column,
                row: groupRow * rowsPerGroup + row,
                x: (groupColumn * columnsPerGroup + column) * (settings.tileWidth + settings.padding),
                y: (groupRow * rowsPerGroup + row) * (settings.tileHeight + settings.padding),
              },
              projectedScreenOffset: {
                xPixels: slice.projectedLayerOffset.x * settings.tileWidth / Math.max(slice.width, 1),
                yPixels: slice.projectedLayerOffset.y * settings.tileHeight / Math.max(slice.height, 1),
                cameraDepth: slice.cameraDepthOffset,
              },
            }
          }),
        }
      }),
    }
  }

  const exportPng = () => {
    const name = modelInfo?.filename.replace(/\.[^.]+$/, '') ?? 'stackforge'
    if (settings.generationMode === 'eight-directions') {
      const selected = directionalOutputs.find((output) => output.direction === selectedDirection)
      if (selected) downloadPng(selected.sheet.blob, `${name}-${selected.direction}.png`)
      return
    }
    if (sheetBlob) downloadPng(sheetBlob, `${name}-spritesheet.png`)
  }

  const exportCombinedPng = () => {
    if (!combinedSheet) return
    const name = modelInfo?.filename.replace(/\.[^.]+$/, '') ?? 'stackforge'
    downloadPng(combinedSheet.blob, `${name}-8-directions.png`)
  }

  const exportJson = () => {
    const name = modelInfo?.filename.replace(/\.[^.]+$/, '') ?? 'stackforge'
    const data = settings.generationMode === 'eight-directions' ? directionalMetadata() : metadata()
    if (data) downloadJson(data, `${name}-metadata.json`)
  }

  const exportPngAndJson = () => {
    exportPng()
    exportJson()
  }

  const exportZip = async () => {
    if (!sheetBlob && !directionalOutputs.length) return
    try {
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()
      const name = modelInfo?.filename.replace(/\.[^.]+$/, '') ?? 'stackforge'
      if (settings.generationMode === 'eight-directions') {
        directionalOutputs.forEach((output) => zip.file(`${output.direction}.png`, output.sheet.blob))
        if (combinedSheet) zip.file(`${name}-8-directions.png`, combinedSheet.blob)
      } else if (sheetBlob) {
        zip.file(`${name}-spritesheet.png`, sheetBlob)
      }
      const data = settings.generationMode === 'eight-directions' ? directionalMetadata() : metadata()
      if (data) zip.file(`${name}-metadata.json`, JSON.stringify(data, null, 2))
      const blob = await zip.generateAsync({ type: 'blob' })
      downloadBlob(blob, `${name}.zip`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not package the export ZIP')
    }
  }

  return (
    <div
      className="app-shell"
      style={{ '--bottom-panel-height': `${bottomPanelHeight}px` } as CSSProperties}
    >
      <Header
        onImport={openImport}
        onReset={reset}
        onGenerate={generate}
        onExport={() => (sheetUrl || directionalOutputs.length) ? exportPng() : undefined}
        canGenerate={Boolean(modelInfo) && !generating}
        canExport={Boolean(sheetBlob) || directionalOutputs.length > 0}
        generateLabel={settings.generationMode === 'eight-directions' ? 'Generate 8 Directions' : 'Generate Spritesheet'}
      />
      <input
        ref={inputRef}
        className="file-input"
        type="file"
        accept=".glb,.gltf,.obj,.fbx,.bin,.png,.jpg,.jpeg,.webp"
        multiple
        onChange={(event) => void importFiles(event.target.files)}
      />

      <main className="workspace">
        <aside className="sidebar left-sidebar">
          <ModelSettings
            modelInfo={modelInfo}
            settings={settings}
            onChange={updateSettings}
            onResetTransform={() => viewerRef.current?.resetModel()}
            onImport={openImport}
          />
        </aside>

        <section className="center-workspace">
          <ModelViewer
            ref={viewerRef}
            settings={settings}
            onModelLoaded={handleModelLoaded}
            onError={setError}
            onCameraChange={handleViewportCameraChange}
          />
          {error && <div className="error-toast">{error}</div>}
        </section>

        <aside className="sidebar right-sidebar">
          <GenerationSettings settings={settings} onChange={updateSettings} onResetCamera={resetCamera} />
          <DirectionalGenerationPanel
            settings={settings}
            outputs={directionalOutputs}
            selectedDirection={selectedDirection}
            generationLabel={progress?.label ?? ''}
            canGenerate={Boolean(modelInfo) && !generating}
            busy={generating}
            onChange={updateSettings}
            onSelectDirection={setSelectedDirection}
            onGenerateAll={() => void generateDirectional()}
            onGenerateDirection={(direction) => void generateDirectional(direction)}
          />
        </aside>
      </main>

      <div
        className="bottom-resize-handle"
        role="separator"
        aria-label="Resize preview panel"
        aria-orientation="horizontal"
        aria-valuemin={180}
        aria-valuemax={Math.max(180, window.innerHeight - 52 - 6 - 220)}
        aria-valuenow={bottomPanelHeight}
        tabIndex={0}
        onPointerDown={handleResizePointerDown}
        onPointerMove={handleResizePointerMove}
        onPointerUp={handleResizePointerUp}
        onPointerCancel={handleResizePointerUp}
        onKeyDown={handleResizeKeyDown}
      >
        <span />
      </div>

      <section className="bottom-workspace">
        <SlicePreview
          slices={slices}
          sheetUrl={sheetUrl}
          settings={settings}
          comparisonPreview={comparisonPreview}
          directionalOutputs={directionalOutputs}
          selectedDirection={selectedDirection}
          onSelectDirection={setSelectedDirection}
          combinedSheetUrl={combinedSheet?.url ?? null}
        />
        <ExportPanel
          hasSheet={Boolean(sheetBlob) || directionalOutputs.length > 0}
          sliceCount={settings.generationMode === 'eight-directions'
            ? directionalOutputs.find((output) => output.direction === selectedDirection)?.slices.length ?? 0
            : slices.length}
          settings={settings}
          onChange={updateSettings}
          onPng={exportPng}
          onJson={exportPngAndJson}
          onZip={exportZip}
          directionalOutputs={directionalOutputs}
          selectedDirection={selectedDirection}
          combinedSheet={combinedSheet}
          onCombinedPng={exportCombinedPng}
        />
      </section>

      {progress && (
        <ProgressIndicator
          percent={progress.percent}
          label={progress.label}
          cancelable={generating}
          onCancel={cancelGeneration}
        />
      )}
      {diagnostic && (
        <DiagnosticDialog
          report={diagnostic}
          busy={generating}
          onClose={() => setDiagnostic(null)}
          onContinue={() => void generate()}
        />
      )}
    </div>
  )
}

export default App
