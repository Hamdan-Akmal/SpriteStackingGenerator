import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Box, Grid3X3, Rotate3D, Upload, Waypoints } from 'lucide-react'
import * as THREE from 'three'
import { ModelLoader, type LoadedModel } from '../engine/ModelLoader'
import { SceneManager } from '../engine/SceneManager'
import { SliceEngine } from '../engine/SliceEngine'
import { CameraManager } from '../engine/CameraManager'
import { getEffectiveRenderResolution } from '../engine/RenderQuality'
import type { GeneratedSlice, ModelInfo, OrbitCameraState, ProjectSettings, SliceDiagnosticReport } from '../types/project'

interface Props {
  settings: ProjectSettings
  onModelLoaded: (info: ModelInfo) => void
  onError: (message: string | null) => void
  onCameraChange: (state: OrbitCameraState) => void
}

export interface ModelViewerHandle {
  loadFiles: (files: File[]) => Promise<void>
  generateDiagnostic: (settings: ProjectSettings, onProgress: (percent: number, label: string) => void) => Promise<SliceDiagnosticReport>
  generateSlices: (settings: ProjectSettings, onProgress: (percent: number, label: string) => void) => Promise<GeneratedSlice[]>
  cancelGeneration: () => void
  isGenerationActive: () => boolean
  getMaxTextureSize: () => number
  getWorldBounds: () => { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } | null
  getDirectionalFrameExtent: (settings: ProjectSettings, azimuths: number[]) => number
  generateSlicesForDirection: (
    settings: ProjectSettings,
    azimuth: number,
    frameExtent: number,
    onProgress: (percent: number, label: string) => void,
  ) => Promise<{ slices: GeneratedSlice[]; comparisonPreview: HTMLCanvasElement }>
  resetModel: () => void
  fitModel: () => void
}

const ModelViewer = forwardRef<ModelViewerHandle, Props>(({ settings, onModelLoaded, onError, onCameraChange }, ref) => {
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<SceneManager | null>(null)
  const loadedRef = useRef<LoadedModel | null>(null)
  const filesRef = useRef<File[]>([])
  const sliceEngineRef = useRef(new SliceEngine())
  const cameraManagerRef = useRef(new CameraManager())
  const loaderRef = useRef(new ModelLoader())
  const onCameraChangeRef = useRef(onCameraChange)
  const viewportCameraChangeRef = useRef(false)
  const previousCameraTransformRef = useRef<string | null>(null)
  const [gridVisible, setGridVisible] = useState(true)
  const [axesVisible, setAxesVisible] = useState(true)
  const [wireframe, setWireframe] = useState(false)
  const [loading, setLoading] = useState(false)
  const [hasModel, setHasModel] = useState(false)
  const [rendererError, setRendererError] = useState<string | null>(null)

  useEffect(() => {
    onCameraChangeRef.current = onCameraChange
  }, [onCameraChange])

  useEffect(() => {
    if (!hostRef.current) return
    let scene: SceneManager
    try {
      scene = new SceneManager(hostRef.current)
    } catch (reason) {
      const details = reason instanceof Error ? ` Details: ${reason.message}` : ''
      onError(`StackForge needs WebGL to render 3D models. Enable hardware acceleration or try a browser with WebGL support.${details}`)
      return
    }
    scene.onRendererError = setRendererError
    scene.onCameraChange = (state) => {
      if (!loadedRef.current) return
      viewportCameraChangeRef.current = true
      onCameraChangeRef.current(state)
    }
    const loader = loaderRef.current
    sceneRef.current = scene
    const observer = new ResizeObserver(() => scene.resize())
    observer.observe(hostRef.current)
    return () => {
      observer.disconnect()
      scene.dispose()
      loader.disposeAll()
    }
  }, [onError])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    scene.setGridVisible(gridVisible)
  }, [gridVisible])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    scene.setAxesVisible(axesVisible)
  }, [axesVisible])

  useEffect(() => {
    sceneRef.current?.setWireframe(wireframe)
  }, [wireframe])

  useEffect(() => {
    sceneRef.current?.setLighting(settings.ambientIntensity, settings.lightingIntensity)
  }, [settings.ambientIntensity, settings.lightingIntensity])

  useEffect(() => {
    sceneRef.current?.setExposure(settings.exposure)
  }, [settings.exposure])

  useEffect(() => {
    const loaded = loadedRef.current
    if (!loaded) return
    loaded.object.position.set(settings.modelPosition.x, settings.modelPosition.y, settings.modelPosition.z)
    const baseScale = loaded.object.userData.baseScale as number | undefined
    loaded.object.scale.setScalar((baseScale ?? 1) * settings.modelScale)
  }, [settings.modelPosition, settings.modelScale])

  useEffect(() => {
    const scene = sceneRef.current
    const loaded = loadedRef.current
    if (!scene || !loaded || !hasModel) return
    const transformKey = JSON.stringify([settings.modelPosition, settings.modelScale])
    const preserveTarget = previousCameraTransformRef.current === transformKey
    previousCameraTransformRef.current = transformKey
    if (viewportCameraChangeRef.current) {
      viewportCameraChangeRef.current = false
      return
    }
    loaded.object.updateWorldMatrix(true, true)
    loaded.object.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(loaded.object)
    const camera = cameraManagerRef.current.createForSettings(bounds, {
      projectionMode: settings.projectionMode,
      cameraAngle: settings.cameraAngle,
      cameraAzimuth: settings.cameraAzimuth,
      cameraElevation: settings.cameraElevation,
      framingMargin: settings.framingMargin,
      cameraZoom: settings.cameraZoom,
    })
    scene.previewFromCamera(camera, bounds, settings.cameraZoom, settings.cameraAngle, preserveTarget)
  }, [
    hasModel,
    settings.cameraAngle,
    settings.cameraAzimuth,
    settings.cameraElevation,
    settings.cameraZoom,
    settings.framingMargin,
    settings.modelPosition,
    settings.modelScale,
    settings.projectionMode,
  ])

  const loadFiles = useCallback(async (files: File[]) => {
    setLoading(true)
    onError(null)
    try {
      const loaded = await loaderRef.current.load(files, settings.upAxis)
      loaded.object.userData.loadedUpAxis = settings.upAxis
      loaded.object.userData.baseScale = loaded.object.scale.x
      const previous = loadedRef.current
      loadedRef.current = loaded
      filesRef.current = files
      setHasModel(true)
      sceneRef.current?.setModel(loaded.object)
      sceneRef.current?.fit()
      if (previous) loaderRef.current.dispose(previous.object)
      onModelLoaded(loaded.info)
    } finally {
      setLoading(false)
    }
  }, [onError, onModelLoaded, settings.upAxis])

  useEffect(() => {
    if (!filesRef.current.length) return
    const previousAxis = loadedRef.current?.object.userData.loadedUpAxis as string | undefined
    if (previousAxis === settings.upAxis) return
    void loadFiles(filesRef.current)
  }, [loadFiles, settings.upAxis])

  const getCurrentBounds = () => {
    const loaded = loadedRef.current
    if (!loaded) throw new Error('Import a model before generating slices')
    loaded.object.updateWorldMatrix(true, true)
    loaded.object.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(loaded.object)
    if (bounds.isEmpty()) throw new Error('The imported model contains no renderable geometry')
    return { loaded, bounds }
  }

  const renderSlices = async (
    generationSettings: ProjectSettings,
    camera: THREE.OrthographicCamera,
    onProgress: (percent: number, label: string) => void,
  ) => {
    const scene = sceneRef.current
    if (!scene) throw new Error('The rendering scene is unavailable')
    const { loaded, bounds } = getCurrentBounds()
    const indices = Array.from({ length: generationSettings.sliceCount }, (_, index) => index)
    if (generationSettings.order === 'top_to_bottom') indices.reverse()
    const resumeRendering = scene.suspendRendering()
    try {
      return await sliceEngineRef.current.generate(
        loaded.object,
        bounds,
        generationSettings,
        scene.renderer,
        scene.scene,
        onProgress,
        indices,
        camera,
      )
    } finally {
      resumeRendering()
    }
  }

  const fitPreview = () => {
    const scene = sceneRef.current
    if (!scene) return
    const { bounds } = getCurrentBounds()
    const camera = cameraManagerRef.current.createForSettings(bounds, settings)
    scene.previewFromCamera(camera, bounds, settings.cameraZoom, settings.cameraAngle, false)
  }

  useImperativeHandle(ref, () => ({
    loadFiles,
    generateDiagnostic: async (generationSettings, onProgress) => {
      const scene = sceneRef.current
      const loaded = loadedRef.current
      if (!scene || !loaded) throw new Error('Import a model before generating slices')
      loaded.object.updateWorldMatrix(true, true)
      loaded.object.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(loaded.object)
      const count = generationSettings.sliceCount
      const indices = [...new Set([
        0,
        Math.floor((count - 1) * 0.25),
        Math.floor((count - 1) * 0.5),
        Math.floor((count - 1) * 0.75),
        count - 1,
      ])]
      const resumeRendering = scene.suspendRendering()
      try {
        const sliceCamera = cameraManagerRef.current.createForSettings(bounds, generationSettings)
        const sideCamera = cameraManagerRef.current.createSideDiagnosticCamera(bounds)
        const modelPreview = scene.captureModelPreview()
        const topPreview = scene.captureModelPreview(sliceCamera)
        const sidePreview = scene.captureModelPreview(sideCamera)
        const slices = await sliceEngineRef.current.generate(
          loaded.object,
          bounds,
          generationSettings,
          scene.renderer,
          scene.scene,
          onProgress,
          indices,
          sliceCamera,
        )
        const direction = new THREE.Vector3()
        sliceCamera.getWorldDirection(direction)
        const warnings: string[] = []
        loaded.object.traverse((node) => {
          if (node instanceof THREE.SkinnedMesh) {
            warnings.push('Skinned mesh detected: the current pose is rendered; GLTF animation clips are not played during slicing.')
          }
        })
        if (slices.some((slice) => slice.alphaCoverage === 0)) {
          warnings.push('At least one diagnostic slice is fully transparent. Full generation is blocked; check model bounds, up axis, offset, or clipping.')
        }
        if (slices.some((slice) => slice.alphaCoverage < 1 / 100)) {
          warnings.push('One or more diagnostic slices contain less than 1% opaque pixels. Small end slices can be expected, but inspect their enlarged previews and framing before continuing.')
        }
        const signatures = slices.map((slice) => {
          const context = slice.canvas.getContext('2d')
          if (!context) return ''
          const data = context.getImageData(0, 0, slice.width, slice.height).data
          let hash = 2166136261
          for (let i = 0; i < data.length; i += 4) {
            hash ^= data[i] + (data[i + 1] << 8) + (data[i + 2] << 16) + (data[i + 3] << 24)
            hash = Math.imul(hash, 16777619)
          }
          return String(hash >>> 0)
        })
        if (signatures.length > 1 && signatures.every((signature) => signature === signatures[0])) {
          warnings.push('The first, middle, and last slice renders are pixel-identical. Full generation is blocked because clipping may not be affecting the model.')
        }
        if (slices.length !== indices.length) {
          warnings.push('Diagnostic rendering was cancelled or incomplete.')
        }
        return {
          modelPreview,
          topPreview,
          sidePreview,
          slices,
          bounds: {
            min: { x: bounds.min.x, y: bounds.min.y, z: bounds.min.z },
            max: { x: bounds.max.x, y: bounds.max.y, z: bounds.max.z },
          },
          dimensions: {
            width: bounds.max.x - bounds.min.x,
            height: bounds.max.y - bounds.min.y,
            depth: bounds.max.z - bounds.min.z,
            center: {
              x: (bounds.min.x + bounds.max.x) / 2,
              y: (bounds.min.y + bounds.max.y) / 2,
              z: (bounds.min.z + bounds.max.z) / 2,
            },
          },
          camera: {
            projectionMode: generationSettings.projectionMode,
            azimuthDegrees: generationSettings.projectionMode === 'top-down'
              ? generationSettings.cameraAngle
              : generationSettings.cameraAzimuth,
            elevationDegrees: generationSettings.projectionMode === 'top-down'
              ? 90
              : generationSettings.cameraElevation,
            position: { x: sliceCamera.position.x, y: sliceCamera.position.y, z: sliceCamera.position.z },
            up: { x: sliceCamera.up.x, y: sliceCamera.up.y, z: sliceCamera.up.z },
            direction: { x: direction.x, y: direction.y, z: direction.z },
            orthographicBounds: sliceCamera.userData.stackForgeFraming.bounds as SliceDiagnosticReport['camera']['orthographicBounds'],
            horizontalWidth: sliceCamera.userData.stackForgeFraming.horizontalWidth as number,
            horizontalDepth: sliceCamera.userData.stackForgeFraming.horizontalDepth as number,
            margin: sliceCamera.userData.stackForgeFraming.margin as number,
            zoom: sliceCamera.userData.stackForgeFraming.zoom as number,
            renderTarget: {
              width: slices[0]?.renderTargetWidth ?? getEffectiveRenderResolution(generationSettings),
              height: slices[0]?.renderTargetHeight ?? getEffectiveRenderResolution(generationSettings),
              pixelRatio: slices[0]?.pixelRatio ?? 1,
              drawingBufferWidth: slices[0]?.drawingBufferWidth ?? getEffectiveRenderResolution(generationSettings),
              drawingBufferHeight: slices[0]?.drawingBufferHeight ?? getEffectiveRenderResolution(generationSettings),
              canvasWidth: slices[0]?.canvas.width ?? getEffectiveRenderResolution(generationSettings),
              canvasHeight: slices[0]?.canvas.height ?? getEffectiveRenderResolution(generationSettings),
            },
          },
          warnings,
          canContinue: slices.length === indices.length &&
            slices.every((slice) => slice.alphaCoverage > 0) &&
            slices.some((slice) => slice.alphaCoverage >= 0.05 / 100) &&
            !(signatures.length > 1 && signatures.every((signature) => signature === signatures[0])),
        }
      } finally {
        resumeRendering()
      }
    },
    generateSlices: async (generationSettings, onProgress) => {
      const { bounds } = getCurrentBounds()
      const camera = cameraManagerRef.current.createForSettings(bounds, generationSettings)
      return renderSlices(generationSettings, camera, onProgress)
    },
    getDirectionalFrameExtent: (generationSettings, azimuths) => {
      const { bounds } = getCurrentBounds()
      return cameraManagerRef.current.getObliqueFrameExtent(
        bounds,
        azimuths,
        generationSettings.cameraElevation,
        generationSettings.framingMargin,
        generationSettings.cameraZoom,
        generationSettings.projectionMode === 'custom' ? 'custom' : 'isometric',
      )
    },
    generateSlicesForDirection: async (generationSettings, azimuth, frameExtent, onProgress) => {
      const scene = sceneRef.current
      if (!scene) throw new Error('The rendering scene is unavailable')
      const { bounds } = getCurrentBounds()
      const camera = cameraManagerRef.current.createObliqueCamera(
        bounds,
        azimuth,
        generationSettings.cameraElevation,
        generationSettings.framingMargin,
        generationSettings.cameraZoom,
        generationSettings.projectionMode === 'custom' ? 'custom' : 'isometric',
        frameExtent,
      )
      const comparisonPreview = scene.captureModelPreview(camera)
      const slices = await renderSlices(
        { ...generationSettings, cameraAzimuth: azimuth },
        camera,
        onProgress,
      )
      return { slices, comparisonPreview }
    },
    cancelGeneration: () => sliceEngineRef.current.cancel(),
    isGenerationActive: () => sliceEngineRef.current.isActive(),
    getMaxTextureSize: () => sceneRef.current?.renderer.capabilities.maxTextureSize ?? 16384,
    getWorldBounds: () => {
      const loaded = loadedRef.current
      if (!loaded) return null
      loaded.object.updateWorldMatrix(true, true)
      loaded.object.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(loaded.object)
      if (bounds.isEmpty()) return null
      return {
        min: { x: bounds.min.x, y: bounds.min.y, z: bounds.min.z },
        max: { x: bounds.max.x, y: bounds.max.y, z: bounds.max.z },
      }
    },
    resetModel: () => {
      const loaded = loadedRef.current
      if (!loaded) return
      loaded.object.position.set(0, 0, 0)
      loaded.object.scale.setScalar((loaded.object.userData.baseScale as number | undefined) ?? 1)
      fitPreview()
    },
    fitModel: fitPreview,
  }))

  return (
    <div className="model-viewer" ref={hostRef}>
      <div className="camera-mode-badge">
        {settings.projectionMode === 'top-down' ? 'Top-Down' : settings.projectionMode === 'isometric' ? 'Isometric' : 'Custom Angle'}
      </div>
      <div className="viewport-toolbar">
        <button className={gridVisible ? 'active' : ''} title="Toggle grid" onClick={() => setGridVisible((value) => !value)}><Grid3X3 size={15} /></button>
        <button className={axesVisible ? 'active' : ''} title="Toggle axis indicator" onClick={() => setAxesVisible((value) => !value)}><Waypoints size={15} /></button>
        <button className={wireframe ? 'active' : ''} title="Toggle wireframe" onClick={() => setWireframe((value) => !value)}><Box size={15} /></button>
        <button title="Fit model" onClick={fitPreview}><Rotate3D size={15} /></button>
      </div>
      {rendererError && (
        <div className="empty-state">
          <div className="empty-card renderer-error" role="alert">
            <strong>WebGL unavailable</strong>
            <span>{rendererError}</span>
          </div>
        </div>
      )}
      {!rendererError && !hasModel && !loading && (
        <div className="empty-state">
          <div className="empty-card">
            <Upload size={26} />
            <strong>Import a 3D model</strong>
            <span>GLB, GLTF, OBJ or FBX</span>
          </div>
        </div>
      )}
      {loading && <div className="empty-state"><div className="empty-card"><strong>Loading model...</strong></div></div>}
    </div>
  )
})

export default ModelViewer
