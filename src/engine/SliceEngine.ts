import * as THREE from 'three'
import { CameraManager } from './CameraManager'
import { SliceCapGenerator } from './SliceCapGenerator'
import { getEffectiveRenderResolution } from './RenderQuality'
import type { GeneratedSlice, ProjectSettings } from '../types/project'

export class SliceEngine {
  private active = true
  private readonly cameraManager = new CameraManager()
  private readonly capGenerator = new SliceCapGenerator()

  cancel() { this.active = false }
  isActive() { return this.active }
  reset() { this.active = true }

  async generate(
    object: THREE.Object3D,
    _box: THREE.Box3,
    settings: ProjectSettings,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    onProgress: (percent: number, label: string) => void,
    requestedIndices?: number[],
    cameraOverride?: THREE.OrthographicCamera,
  ): Promise<GeneratedSlice[]> {
    this.reset()
    object.updateWorldMatrix(true, true)
    object.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(object)
    if (bounds.isEmpty()) throw new Error('The imported model contains no renderable geometry')

    const size = bounds.getSize(new THREE.Vector3())
    const modelCenter = bounds.getCenter(new THREE.Vector3())
    if (size.y <= 0 || !Number.isFinite(size.y)) throw new Error('The model has no measurable height on the selected up axis')
    const thickness = size.y / settings.sliceCount
    const resolution = getEffectiveRenderResolution(settings)
    const overlapFactor = THREE.MathUtils.clamp(settings.sliceOverlap, 1, 1.2)
    const camera = cameraOverride ?? this.cameraManager.createForSettings(bounds, settings)
    camera.updateMatrixWorld(true)
    const indices = requestedIndices
      ? [...new Set(requestedIndices)].filter((index) => index >= 0 && index < settings.sliceCount)
      : Array.from({ length: settings.sliceCount }, (_, index) => index)
    if (!indices.length) throw new Error('No valid slice indices were selected for rendering')

    const previousSize = renderer.getSize(new THREE.Vector2())
    const previousPixelRatio = renderer.getPixelRatio()
    const previousLocalClipping = renderer.localClippingEnabled
    const previousShadowEnabled = renderer.shadowMap.enabled
    const previousToneMapping = renderer.toneMapping
    const previousExposure = renderer.toneMappingExposure
    const previousClearColor = renderer.getClearColor(new THREE.Color())
    const previousClearAlpha = renderer.getClearAlpha()
    const previousBackground = scene.background
    const helperVisibility: Array<[THREE.Object3D, boolean]> = []
    const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    const temporaryMaterials: THREE.Material[] = []
    const slices: GeneratedSlice[] = []
    const worldEpsilon = Math.max(size.x, size.y, size.z, 1) * 1e-5

    scene.traverse((node) => {
      if (node.userData.stackForgeViewportHelper) {
        helperVisibility.push([node, node.visible])
        node.visible = false
      }
    })

    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      const original = node.material
      originalMaterials.set(node, original)
      const materials = Array.isArray(original) ? original : [original]
      const clones = materials.map((material) => {
        const clone = material.clone()
        clone.clipShadows = settings.shadows
        clone.needsUpdate = true
        temporaryMaterials.push(clone)
        return clone
      })
      node.material = Array.isArray(original) ? clones : clones[0]
    })

    try {
      renderer.setRenderTarget(null)
      renderer.setPixelRatio(1)
      renderer.setSize(resolution, resolution, false)
      const drawingBuffer = renderer.getDrawingBufferSize(new THREE.Vector2())
      const canvasWidth = renderer.domElement.width
      const canvasHeight = renderer.domElement.height
      if (drawingBuffer.x !== resolution || drawingBuffer.y !== resolution || canvasWidth !== resolution || canvasHeight !== resolution) {
        throw new Error(`Slice render target mismatch: expected ${resolution}×${resolution}, got drawing buffer ${drawingBuffer.x}×${drawingBuffer.y}, canvas ${canvasWidth}×${canvasHeight}`)
      }
      renderer.localClippingEnabled = true
      renderer.shadowMap.enabled = settings.shadows
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = settings.exposure
      renderer.setClearColor(0x000000, settings.transparentBackground ? 0 : 1)
      scene.background = settings.transparentBackground ? null : new THREE.Color(settings.backgroundColor)
      scene.updateMatrixWorld(true)
      camera.updateMatrixWorld(true)

      for (let rendered = 0; rendered < indices.length; rendered++) {
        if (!this.active) break
        const index = indices[rendered]
        const nominalBottom = bounds.min.y + index * thickness + settings.verticalOffset
        const nominalTop = nominalBottom + thickness
        const layerCenterY = (nominalBottom + nominalTop) / 2
        const overlapMargin = thickness * (overlapFactor - 1) / 2
        const bottom = nominalBottom - overlapMargin
        const top = nominalTop + overlapMargin
        const normalizedAroundSlice = settings.projectionMode !== 'top-down'
        const renderCamera = camera.clone()
        if (normalizedAroundSlice) {
          renderCamera.position.y += layerCenterY - modelCenter.y
          renderCamera.updateMatrixWorld(true)
        }

        // Three.js discards the negative half-space. Keep the two positive half-spaces:
        // y - bottom >= 0 and top - y >= 0.
        const lowerPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -bottom)
        const upperPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), top)
        object.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return
          const materials = Array.isArray(node.material) ? node.material : [node.material]
          for (const material of materials) {
            material.clippingPlanes = [lowerPlane, upperPlane]
            material.clipIntersection = false
            material.needsUpdate = true
          }
        })

        const caps = [
          ...this.capGenerator.createBoundaryCaps(object, bottom, worldEpsilon),
          ...this.capGenerator.createBoundaryCaps(object, top, worldEpsilon),
        ]
        const capTriangleCount = caps.reduce((count, cap) => count + (cap.geometry.getIndex()?.count ?? 0) / 3, 0)
        try {
          caps.forEach((cap) => scene.add(cap))
          renderer.clear(true, true, true)
          renderer.render(scene, renderCamera)
          const canvas = document.createElement('canvas')
          canvas.width = canvasWidth
          canvas.height = canvasHeight
          const context = canvas.getContext('2d', { willReadFrequently: true })
          if (!context) throw new Error('Canvas 2D context unavailable')
          context.drawImage(renderer.domElement, 0, 0, canvasWidth, canvasHeight)
          const pixels = context.getImageData(0, 0, canvasWidth, canvasHeight).data
          let opaquePixels = 0
          for (let alpha = 3; alpha < pixels.length; alpha += 4) {
            if (pixels[alpha] > 0) opaquePixels++
          }
          const projectedLayerOffset = new THREE.Vector2()
          let cameraDepthOffset = 0
          if (normalizedAroundSlice) {
            const centerPoint = new THREE.Vector3(modelCenter.x, modelCenter.y, modelCenter.z)
            const layerPoint = new THREE.Vector3(modelCenter.x, layerCenterY, modelCenter.z)
            const centerNdc = centerPoint.clone().project(camera)
            const layerNdc = layerPoint.clone().project(camera)
            projectedLayerOffset.set(
              (layerNdc.x - centerNdc.x) * resolution / 2,
              -(layerNdc.y - centerNdc.y) * resolution / 2,
            )
            const centerView = centerPoint.applyMatrix4(camera.matrixWorldInverse)
            const layerView = layerPoint.applyMatrix4(camera.matrixWorldInverse)
            cameraDepthOffset = layerView.z - centerView.z
          }
          const cameraQuaternion = camera.quaternion

          slices.push({
            index,
            bottom,
            top,
            nominalBottom,
            nominalTop,
            overlapFactor,
            verticalOffset: bottom - bounds.min.y,
            canvas,
            width: resolution,
            height: resolution,
            alphaCoverage: opaquePixels / (canvasWidth * canvasHeight),
            renderTargetWidth: resolution,
            renderTargetHeight: resolution,
            drawingBufferWidth: drawingBuffer.x,
            drawingBufferHeight: drawingBuffer.y,
            pixelRatio: renderer.getPixelRatio(),
            clipping: {
              lowerNormal: { x: lowerPlane.normal.x, y: lowerPlane.normal.y, z: lowerPlane.normal.z },
              lowerConstant: lowerPlane.constant,
              upperNormal: { x: upperPlane.normal.x, y: upperPlane.normal.y, z: upperPlane.normal.z },
              upperConstant: upperPlane.constant,
              coordinateSpace: 'world',
            },
            boundsIntersection: bottom <= bounds.max.y && top >= bounds.min.y,
            capMeshCount: caps.length,
            capTriangleCount,
            frameWidth: camera.right - camera.left,
            frameHeight: camera.top - camera.bottom,
            frameCenterX: modelCenter.x,
            frameCenterY: modelCenter.y,
            frameCenterZ: modelCenter.z,
            frameAngle: settings.projectionMode === 'top-down' ? settings.cameraAngle : settings.cameraAzimuth,
            stackVerticalPosition: layerCenterY - modelCenter.y,
            projectionMode: settings.projectionMode,
            normalizedAroundSlice,
            cameraQuaternion: {
              x: cameraQuaternion.x,
              y: cameraQuaternion.y,
              z: cameraQuaternion.z,
              w: cameraQuaternion.w,
            },
            projectedLayerOffset: {
              x: projectedLayerOffset.x,
              y: projectedLayerOffset.y,
            },
            cameraDepthOffset,
          })
        } finally {
          for (const cap of caps) {
            scene.remove(cap)
            cap.geometry.dispose()
            const materials = Array.isArray(cap.material) ? cap.material : [cap.material]
            materials.forEach((material) => material.dispose())
          }
        }
        const label = indices.length < settings.sliceCount ? 'Rendering diagnostic slice' : 'Rendering slice'
        onProgress(Math.round(((rendered + 1) / indices.length) * 50), `${label} ${rendered + 1}/${indices.length}`)
        if (rendered < indices.length - 1) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      }
    } finally {
      scene.background = previousBackground
      renderer.setClearColor(previousClearColor, previousClearAlpha)
      renderer.localClippingEnabled = previousLocalClipping
      renderer.shadowMap.enabled = previousShadowEnabled
      renderer.toneMapping = previousToneMapping
      renderer.toneMappingExposure = previousExposure
      renderer.setPixelRatio(previousPixelRatio)
      renderer.setSize(previousSize.x, previousSize.y, false)
      helperVisibility.forEach(([node, visible]) => { node.visible = visible })
      originalMaterials.forEach((material, mesh) => { mesh.material = material })
      temporaryMaterials.forEach((material) => material.dispose())
    }

    return slices
  }
}
