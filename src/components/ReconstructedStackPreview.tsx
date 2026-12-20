import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { GeneratedSlice, ProjectSettings } from '../types/project'

interface Props {
  slices: GeneratedSlice[]
  settings: ProjectSettings
  comparisonPreview: HTMLCanvasElement | null
}

interface LayerPixelOffset {
  x: number
  y: number
}

function getLayerPixelOffset(
  slice: GeneratedSlice,
  pixelSnapping: boolean,
  layerAlignmentCorrection: boolean,
): LayerPixelOffset {
  if (
    slice.projectionMode === 'top-down' ||
    !slice.normalizedAroundSlice ||
    !layerAlignmentCorrection
  ) return { x: 0, y: 0 }

  const offset = {
    x: slice.projectedLayerOffset.x * slice.canvas.width / Math.max(slice.width, 1),
    y: slice.projectedLayerOffset.y * slice.canvas.height / Math.max(slice.height, 1),
  }
  if (pixelSnapping) {
    // Snap absolute offsets relative to the shared model-center origin.
    offset.x = Math.round(offset.x)
    offset.y = Math.round(offset.y)
  }
  return offset
}

function copyCanvas(source: HTMLCanvasElement, target: HTMLCanvasElement, alphaMask = false) {
  target.width = source.width
  target.height = source.height
  const context = target.getContext('2d', { willReadFrequently: alphaMask })
  if (!context) return 0
  context.clearRect(0, 0, target.width, target.height)
  context.drawImage(source, 0, 0)
  if (!alphaMask) return 0

  const image = context.getImageData(0, 0, target.width, target.height)
  let visiblePixels = 0
  for (let offset = 0; offset < image.data.length; offset += 4) {
    const alpha = image.data[offset + 3]
    if (alpha > 0) visiblePixels++
    image.data[offset] = 255
    image.data[offset + 1] = 255
    image.data[offset + 2] = 255
  }
  context.putImageData(image, 0, 0)
  return visiblePixels / Math.max(target.width * target.height, 1)
}

function drawPairDiagnostic(
  first: GeneratedSlice,
  second: GeneratedSlice,
  target: HTMLCanvasElement,
  pixelSnapping: boolean,
  layerAlignmentCorrection: boolean,
) {
  const firstOffset = getLayerPixelOffset(first, pixelSnapping, layerAlignmentCorrection)
  const secondOffset = getLayerPixelOffset(second, pixelSnapping, layerAlignmentCorrection)
  const minX = Math.min(firstOffset.x, secondOffset.x)
  const maxX = Math.max(firstOffset.x, secondOffset.x)
  const minY = Math.min(firstOffset.y, secondOffset.y)
  const maxY = Math.max(firstOffset.y, secondOffset.y)
  const padding = 2
  const width = first.canvas.width
  const height = first.canvas.height
  target.width = Math.ceil(width + maxX - minX + padding * 2)
  target.height = Math.ceil(height + maxY - minY + padding * 2)

  const context = target.getContext('2d', { willReadFrequently: true })
  if (!context) return
  context.clearRect(0, 0, target.width, target.height)
  context.imageSmoothingEnabled = false
  context.drawImage(first.canvas, padding + firstOffset.x - minX, padding + firstOffset.y - minY)
  context.drawImage(second.canvas, padding + secondOffset.x - minX, padding + secondOffset.y - minY)

  const image = context.getImageData(0, 0, target.width, target.height)
  const alphaAt = (x: number, y: number) => image.data[(y * target.width + x) * 4 + 3]
  for (let y = 1; y < target.height - 1; y++) {
    for (let x = 1; x < target.width - 1; x++) {
      if (alphaAt(x, y) > 8) continue
      let enclosed = true
      for (let dy = -1; dy <= 1 && enclosed; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx !== 0 || dy !== 0) && alphaAt(x + dx, y + dy) < 128) {
            enclosed = false
            break
          }
        }
      }
      if (!enclosed) continue
      const offset = (y * target.width + x) * 4
      image.data[offset] = 255
      image.data[offset + 1] = 112
      image.data[offset + 2] = 32
      image.data[offset + 3] = 230
    }
  }
  context.putImageData(image, 0, 0)
}

export default function ReconstructedStackPreview({ slices, settings, comparisonPreview }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const comparisonRef = useRef<HTMLCanvasElement>(null)
  const diagnosticCanvases = useRef<Array<HTMLCanvasElement | null>>([])
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const [pairIndex, setPairIndex] = useState(0)
  const [pairAlphaCoverage, setPairAlphaCoverage] = useState<[number, number]>([0, 0])
  const orderedSlices = [...slices].sort((a, b) => a.index - b.index)
  const selectedPairIndex = Math.min(pairIndex, Math.max(orderedSlices.length - 2, 0))
  const firstPairSlice = orderedSlices[selectedPairIndex]
  const secondPairSlice = orderedSlices[selectedPairIndex + 1]
  const firstPairOffset = firstPairSlice
    ? getLayerPixelOffset(firstPairSlice, settings.pixelSnapping, settings.layerAlignmentCorrection)
    : { x: 0, y: 0 }
  const secondPairOffset = secondPairSlice
    ? getLayerPixelOffset(secondPairSlice, settings.pixelSnapping, settings.layerAlignmentCorrection)
    : { x: 0, y: 0 }


  useEffect(() => {
    const target = comparisonRef.current
    const context = target?.getContext('2d')
    if (!target || !context || !comparisonPreview) return
    target.width = comparisonPreview.width
    target.height = comparisonPreview.height
    context.clearRect(0, 0, target.width, target.height)
    context.drawImage(comparisonPreview, 0, 0)
  }, [comparisonPreview])

  useEffect(() => {
    if (!showDiagnostics || !firstPairSlice || !secondPairSlice) return
    const firstAlpha = copyCanvas(firstPairSlice.canvas, diagnosticCanvases.current[0]!, true)
    const secondAlpha = copyCanvas(secondPairSlice.canvas, diagnosticCanvases.current[1]!, true)
    copyCanvas(firstPairSlice.canvas, diagnosticCanvases.current[2]!)
    copyCanvas(secondPairSlice.canvas, diagnosticCanvases.current[3]!)
    setPairAlphaCoverage([firstAlpha, secondAlpha])
    drawPairDiagnostic(
      firstPairSlice,
      secondPairSlice,
      diagnosticCanvases.current[4]!,
      settings.pixelSnapping,
      settings.layerAlignmentCorrection,
    )
  }, [firstPairSlice, secondPairSlice, settings.pixelSnapping, settings.layerAlignmentCorrection, showDiagnostics])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !slices.length) return

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0x101115, 0)
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const frameWidth = slices[0].frameWidth
    const frameHeight = slices[0].frameHeight
    const centerX = slices[0].frameCenterX
    const centerZ = slices[0].frameCenterZ
    const centerY = slices[0].frameCenterY
    const oblique = slices[0].projectionMode !== 'top-down'
    const lowY = Math.min(...slices.map((slice) => slice.stackVerticalPosition))
    const highY = Math.max(...slices.map((slice) => slice.stackVerticalPosition))
    const stackHeight = Math.max(highY - lowY, frameHeight * 0.1)
    const target = new THREE.Vector3(centerX, centerY + (lowY + highY) / 2, centerZ)
    const span = Math.max(frameWidth, frameHeight, stackHeight, 0.1)
    const cameraQuaternion = new THREE.Quaternion(
      slices[0].cameraQuaternion.x,
      slices[0].cameraQuaternion.y,
      slices[0].cameraQuaternion.z,
      slices[0].cameraQuaternion.w,
    )
    const camera = oblique
      ? new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.01, span * 30)
      : new THREE.PerspectiveCamera(42, 1, 0.01, span * 30)
    if (oblique) {
      const cameraBack = new THREE.Vector3(0, 0, 1).applyQuaternion(cameraQuaternion)
      camera.position.copy(target).addScaledVector(cameraBack, span * 3)
      camera.quaternion.copy(cameraQuaternion)
      camera.up.set(0, 1, 0).applyQuaternion(cameraQuaternion)
    } else {
      camera.position.set(centerX + span * 0.7, target.y + span * 0.85, centerZ + span * 2)
      camera.lookAt(target)
    }

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.target.copy(target)
    controls.minDistance = span * 0.35
    controls.maxDistance = span * 8
    scene.add(new THREE.AmbientLight(0xffffff, 1.2))
    const key = new THREE.DirectionalLight(0xffffff, 1.8)
    key.position.set(centerX + span, target.y + span * 2, centerZ + span)
    scene.add(key)

    const planeGeometry = new THREE.PlaneGeometry(frameWidth, frameHeight)
    if (!oblique) planeGeometry.rotateX(-Math.PI / 2)
    const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(cameraQuaternion)
    const cameraUp = new THREE.Vector3(0, 1, 0).applyQuaternion(cameraQuaternion)
    const cameraBack = new THREE.Vector3(0, 0, 1).applyQuaternion(cameraQuaternion)
    const textureFilter = settings.reconstructionSmoothing ? THREE.LinearFilter : THREE.NearestFilter
    const resources: Array<{ texture: THREE.CanvasTexture; material: THREE.MeshBasicMaterial }> = []
    for (const slice of slices) {
      const texture = new THREE.CanvasTexture(slice.canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.magFilter = textureFilter
      texture.minFilter = textureFilter
      texture.generateMipmaps = false
      texture.needsUpdate = true
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      })
      const plane = new THREE.Mesh(planeGeometry, material)
      if (oblique && slice.normalizedAroundSlice) {
        const pixelOffset = getLayerPixelOffset(slice, settings.pixelSnapping, settings.layerAlignmentCorrection)
        plane.quaternion.copy(cameraQuaternion)
        plane.position.set(centerX, centerY, centerZ)
        plane.position.addScaledVector(cameraRight, pixelOffset.x * frameWidth / Math.max(slice.canvas.width, 1))
        plane.position.addScaledVector(cameraUp, -pixelOffset.y * frameHeight / Math.max(slice.canvas.height, 1))
        plane.position.addScaledVector(cameraBack, settings.layerAlignmentCorrection ? slice.cameraDepthOffset : 0)
      } else {
        plane.position.set(slice.frameCenterX, slice.frameCenterY + slice.stackVerticalPosition, slice.frameCenterZ)
        plane.rotation.y = -THREE.MathUtils.degToRad(slice.frameAngle)
      }
      scene.add(plane)
      resources.push({ texture, material })
    }

    const resize = () => {
      const width = Math.max(host.clientWidth, 1)
      const height = Math.max(host.clientHeight, 1)
      renderer.setSize(width, height, false)
      if (camera instanceof THREE.PerspectiveCamera) camera.aspect = width / height
      if (camera instanceof THREE.OrthographicCamera) {
        const aspect = width / height
        const viewHeight = Math.max(frameHeight, frameWidth / aspect)
        const viewWidth = viewHeight * aspect
        camera.left = -viewWidth / 2
        camera.right = viewWidth / 2
        camera.top = viewHeight / 2
        camera.bottom = -viewHeight / 2
      }
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    let frameId = 0
    const render = () => {
      controls.update()
      renderer.render(scene, camera)
      frameId = requestAnimationFrame(render)
    }
    render()

    return () => {
      cancelAnimationFrame(frameId)
      observer.disconnect()
      controls.dispose()
      planeGeometry.dispose()
      resources.forEach(({ texture, material }) => {
        texture.dispose()
        material.dispose()
      })
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [
    slices,
    settings.layerAlignmentCorrection,
    settings.pixelSnapping,
    settings.reconstructionSmoothing,
  ])

  if (!slices.length) return <div className="preview-empty">Generate slices to reconstruct the stack.</div>
  return (
    <div className={`stack-preview ${comparisonPreview ? 'stack-preview-comparison' : ''}`}>
      {comparisonPreview && (
        <div className="stack-preview-pane">
          <span className="stack-preview-label">Original model · selected camera</span>
          <canvas className="stack-preview-original" ref={comparisonRef} />
        </div>
      )}
      <div className="stack-preview-pane stack-preview-result">
        {comparisonPreview && <span className="stack-preview-label">Reconstructed stack</span>}
        <div className="stack-preview-host" ref={hostRef} />
        <span className="stack-preview-hint">Drag to rotate · scroll to zoom</span>
        <button
          className="layer-diagnostic-toggle"
          onClick={() => setShowDiagnostics((visible) => !visible)}
          disabled={orderedSlices.length < 2}
        >
          {showDiagnostics ? 'Hide layer diagnostics' : 'Layer diagnostics'}
        </button>
        {showDiagnostics && firstPairSlice && secondPairSlice && (
          <div className="layer-diagnostic-panel">
            <div className="layer-diagnostic-controls">
              <label>
                Consecutive slice pair
                <input
                  type="range"
                  min={0}
                  max={Math.max(orderedSlices.length - 2, 0)}
                  value={selectedPairIndex}
                  onChange={(event) => setPairIndex(Number(event.target.value))}
                />
              </label>
              <strong>{firstPairSlice.index} + {secondPairSlice.index}</strong>
              <span>
                Projected offsets ({firstPairOffset.x.toFixed(2)}, {firstPairOffset.y.toFixed(2)}) to ({secondPairOffset.x.toFixed(2)}, {secondPairOffset.y.toFixed(2)})px
              </span>
              <span>
                World overlap {Math.max(0, firstPairSlice.top - secondPairSlice.bottom).toFixed(5)} · {firstPairSlice.overlapFactor.toFixed(2)}×
              </span>
            </div>
            <div className="layer-diagnostic-grid">
              {[
                `Slice ${firstPairSlice.index}`,
                `Alpha mask · ${(pairAlphaCoverage[0] * 100).toFixed(2)}%`,
                `Slice ${secondPairSlice.index}`,
                `Alpha mask · ${(pairAlphaCoverage[1] * 100).toFixed(2)}%`,
                'Composite · orange = enclosed transparent pixels',
              ].map((label, index) => (
                <div className="layer-diagnostic-cell" key={`${label}-${index}`}>
                  <span>{label}</span>
                  <canvas
                    ref={(element) => { diagnosticCanvases.current[index] = element }}
                    aria-label={index === 1
                      ? `Slice ${firstPairSlice.index} alpha mask`
                      : index === 3
                        ? `Slice ${secondPairSlice.index} alpha mask`
                        : label}
                  />
                </div>
              ))}
            </div>
            <small>Orange marks are candidate 1-pixel holes for inspection only; genuine openings between model parts are preserved.</small>
          </div>
        )}
      </div>
    </div>
  )
}
