import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { OrbitCameraState } from '../types/project'

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  readonly container: HTMLElement
  private grid: THREE.GridHelper
  private axes: THREE.AxesHelper
  private model: THREE.Object3D | null = null
  private ambient: THREE.AmbientLight
  private key: THREE.DirectionalLight
  private frameId = 0
  private renderingSuspended = false
  private suppressCameraChange = false
  private baseCameraDistance = 1
  private lastReportedCamera: OrbitCameraState | null = null
  onCameraChange: ((state: OrbitCameraState) => void) | null = null
  onRendererError: ((message: string | null) => void) | null = null

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.localClippingEnabled = true
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost)
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored)
    this.container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#111318')
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100)
    this.camera.position.set(5, 4.5, 5)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(1)
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(89)
    this.controls.addEventListener('change', this.handleCameraChange)

    this.ambient = new THREE.AmbientLight('#ffffff', 1)
    this.scene.add(this.ambient)
    this.key = new THREE.DirectionalLight('#ffffff', 2)
    this.key.position.set(5, 8, 5)
    this.key.castShadow = true
    this.scene.add(this.key)

    this.grid = new THREE.GridHelper(8, 16, '#4c515a', '#2a2d33')
    this.grid.position.y = -2.05
    this.grid.userData.stackForgeViewportHelper = true
    this.scene.add(this.grid)
    this.axes = new THREE.AxesHelper(1)
    this.axes.userData.stackForgeViewportHelper = true
    this.scene.add(this.axes)
    this.resize()
    this.animate()
  }

  setModel(object: THREE.Object3D) {
    if (this.model) this.scene.remove(this.model)
    this.model = object
    this.scene.add(object)
  }

  setGridVisible(visible: boolean) { this.grid.visible = visible }
  setAxesVisible(visible: boolean) { this.axes.visible = visible }
  setWireframe(wireframe: boolean) {
    this.scene.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        const materials = Array.isArray(node.material) ? node.material : [node.material]
        materials.forEach((material) => {
          if ('wireframe' in material) material.wireframe = wireframe
        })
      }
    })
  }
  setLighting(ambient: number, key: number) {
    this.ambient.intensity = ambient
    this.key.intensity = key
  }
  setExposure(exposure: number) {
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = exposure
  }

  suspendRendering() {
    this.renderingSuspended = true
    return () => { this.renderingSuspended = false }
  }

  captureModelPreview(camera: THREE.Camera = this.camera, resolution = 512) {
    const previousBackground = this.scene.background
    const previousClearColor = this.renderer.getClearColor(new THREE.Color())
    const previousClearAlpha = this.renderer.getClearAlpha()
    const previousSize = this.renderer.getSize(new THREE.Vector2())
    const previousRatio = this.renderer.getPixelRatio()
    const previousPerspectiveAspect = camera instanceof THREE.PerspectiveCamera ? camera.aspect : null
    const visibility: Array<[THREE.Object3D, boolean]> = []
    this.scene.traverse((node) => {
      if (node.userData.stackForgeViewportHelper) {
        visibility.push([node, node.visible])
        node.visible = false
      }
    })
    const canvas = document.createElement('canvas')
    canvas.width = resolution
    canvas.height = resolution
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context unavailable')

    try {
      this.scene.background = null
      this.renderer.setRenderTarget(null)
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(resolution, resolution, false)
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.aspect = 1
        camera.updateProjectionMatrix()
      }
      this.renderer.setClearColor(0x000000, 0)
      this.renderer.clear(true, true, true)
      this.renderer.render(this.scene, camera)
      context.drawImage(this.renderer.domElement, 0, 0, resolution, resolution)
    } finally {
      this.scene.background = previousBackground
      this.renderer.setClearColor(previousClearColor, previousClearAlpha)
      this.renderer.setPixelRatio(previousRatio)
      this.renderer.setSize(previousSize.x, previousSize.y, false)
      if (camera instanceof THREE.PerspectiveCamera && previousPerspectiveAspect !== null) {
        camera.aspect = previousPerspectiveAspect
        camera.updateProjectionMatrix()
      }
      visibility.forEach(([node, visible]) => { node.visible = visible })
    }
    return canvas
  }
  fit() {
    if (!this.model) return
    const box = new THREE.Box3().setFromObject(this.model)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const distance = Math.max(size.x, size.y, size.z) * 1.8
    this.baseCameraDistance = Math.max(size.length() * 1.8, 1)
    this.suppressCameraChange = true
    this.camera.up.set(0, 1, 0)
    this.camera.position.set(center.x + distance * 0.7, center.y + distance * 0.7, center.z + distance * 0.7)
    this.controls.target.copy(center)
    this.controls.minDistance = this.baseCameraDistance / 2
    this.controls.maxDistance = this.baseCameraDistance * 2
    this.controls.update()
    this.suppressCameraChange = false
    this.lastReportedCamera = null
  }

  previewFromCamera(sourceCamera: THREE.Camera, bounds: THREE.Box3, zoom = 1, topDownAngle = 0, preserveTarget = false) {
    const center = preserveTarget ? this.controls.target.clone() : bounds.getCenter(new THREE.Vector3())
    const direction = sourceCamera.getWorldDirection(new THREE.Vector3()).negate()
    if (direction.y > 0.9999) {
      const angle = THREE.MathUtils.degToRad(-topDownAngle)
      const elevation = THREE.MathUtils.degToRad(89)
      direction.set(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation))
    }
    const size = bounds.getSize(new THREE.Vector3())
    this.baseCameraDistance = Math.max(size.length() * 1.8, 1)
    const normalizedZoom = THREE.MathUtils.clamp(zoom, 0.5, 2)
    const distance = this.baseCameraDistance / normalizedZoom
    this.suppressCameraChange = true
    this.camera.up.set(0, 1, 0)
    this.camera.position.copy(center).addScaledVector(direction, distance)
    this.camera.lookAt(center)
    this.controls.target.copy(center)
    this.controls.minDistance = this.baseCameraDistance / 2
    this.controls.maxDistance = this.baseCameraDistance * 2
    this.controls.update()
    this.suppressCameraChange = false
    this.lastReportedCamera = this.readCameraState()
  }

  private readCameraState(): OrbitCameraState {
    const offset = this.camera.position.clone().sub(this.controls.target)
    const spherical = new THREE.Spherical().setFromVector3(offset)
    const azimuth = THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(spherical.theta), 360)
    const elevation = 90 - THREE.MathUtils.radToDeg(spherical.phi)
    const zoom = this.baseCameraDistance / Math.max(offset.length(), 1e-6)
    return {
      azimuth,
      elevation: THREE.MathUtils.clamp(elevation, 1, 89),
      zoom: THREE.MathUtils.clamp(zoom, 0.5, 2),
    }
  }

  private handleCameraChange = () => {
    if (this.suppressCameraChange || !this.onCameraChange) return
    const state = this.readCameraState()
    const previous = this.lastReportedCamera
    if (previous &&
      Math.abs(THREE.MathUtils.euclideanModulo(state.azimuth - previous.azimuth + 180, 360) - 180) < 0.1 &&
      Math.abs(state.elevation - previous.elevation) < 0.1 &&
      Math.abs(state.zoom - previous.zoom) < 0.005) return
    this.lastReportedCamera = state
    this.onCameraChange(state)
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault()
    this.onRendererError?.('The WebGL context was lost. Wait for the browser to restore it, or refresh the page.')
  }

  private handleContextRestored = () => {
    this.onRendererError?.(null)
  }

  resize = () => {
    const width = Math.max(this.container.clientWidth, 1)
    const height = Math.max(this.container.clientHeight, 1)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private animate = () => {
    if (!this.renderingSuspended) {
      this.controls.update()
      this.renderer.render(this.scene, this.camera)
    }
    this.frameId = requestAnimationFrame(this.animate)
  }

  dispose() {
    cancelAnimationFrame(this.frameId)
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost)
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored)
    this.controls.removeEventListener('change', this.handleCameraChange)
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
