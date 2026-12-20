import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { SliceDiagnosticReport } from '../types/project'

interface Props {
  report: SliceDiagnosticReport
  busy: boolean
  onClose: () => void
  onContinue: () => void
}

function DiagnosticCanvas({ source, alpha = false, enlarged = false, label }: {
  source: HTMLCanvasElement
  alpha?: boolean
  enlarged?: boolean
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const target = ref.current
    const context = target?.getContext('2d', { willReadFrequently: alpha })
    if (!target || !context) return
    target.width = source.width
    target.height = source.height
    context.imageSmoothingEnabled = false
    context.clearRect(0, 0, target.width, target.height)
    context.drawImage(source, 0, 0)
    if (alpha) {
      const image = context.getImageData(0, 0, target.width, target.height)
      for (let i = 0; i < image.data.length; i += 4) {
        const value = image.data[i + 3]
        image.data[i] = value
        image.data[i + 1] = value
        image.data[i + 2] = value
        image.data[i + 3] = 255
      }
      context.putImageData(image, 0, 0)
    }
  }, [source, alpha])

  return (
    <canvas
      ref={ref}
      className={`diagnostic-canvas ${enlarged ? 'enlarged' : ''}`}
      style={enlarged ? { width: source.width * 2, height: source.height * 2 } : undefined}
      aria-label={label}
    />
  )
}

function ModelPreviewCard({ title, source }: { title: string; source: HTMLCanvasElement }) {
  return (
    <article className="diagnostic-card">
      <h3>{title}</h3>
      <div className="diagnostic-image checkerboard"><DiagnosticCanvas source={source} label={title} /></div>
      <span className="diagnostic-caption">Native capture: {source.width} × {source.height} px · original model materials</span>
    </article>
  )
}

export default function DiagnosticDialog({ report, busy, onClose, onContinue }: Props) {
  const { bounds, dimensions, camera } = report
  return (
    <div className="diagnostic-backdrop" role="presentation">
      <section className="diagnostic-dialog" role="dialog" aria-modal="true" aria-labelledby="diagnostic-title">
        <header className="diagnostic-header">
          <div>
            <h2 id="diagnostic-title">Slice render diagnostics</h2>
            <p>Inspect raw model renders, horizontal slice coverage, clipping planes, and render-target dimensions before export.</p>
          </div>
          <button className="diagnostic-close" onClick={onClose} aria-label="Close diagnostics"><X size={18} /></button>
        </header>

        <div className="diagnostic-grid">
          <ModelPreviewCard title="Original viewport" source={report.modelPreview} />
          <ModelPreviewCard title={`Original model — ${report.camera.projectionMode} camera`} source={report.topPreview} />
          <ModelPreviewCard title="Original model — side" source={report.sidePreview} />
          {report.slices.map((slice, index) => (
            <article className="diagnostic-card" key={slice.index}>
              <h3>{['First horizontal slice', '25% height slice', '50% height slice', '75% height slice', 'Last horizontal slice'][index] ?? `Slice ${slice.index}`}</h3>
              <div className="diagnostic-images">
                <div>
                  <div className="diagnostic-image checkerboard"><DiagnosticCanvas source={slice.canvas} label={`Slice ${slice.index} at native resolution`} /></div>
                  <span>Native {slice.canvas.width}×{slice.canvas.height}</span>
                </div>
                <div>
                  <div className="diagnostic-image checkerboard enlarged-preview"><DiagnosticCanvas source={slice.canvas} enlarged label={`Slice ${slice.index} enlarged nearest-neighbour`} /></div>
                  <span>2× nearest-neighbour</span>
                </div>
                <div>
                  <div className="diagnostic-image alpha-background"><DiagnosticCanvas source={slice.canvas} alpha label={`Slice ${slice.index} alpha channel`} /></div>
                  <span>Alpha channel</span>
                </div>
              </div>
              <span className="diagnostic-caption">
                Index {slice.index} · Y {slice.bottom.toFixed(3)}–{slice.top.toFixed(3)} · thickness {(slice.top - slice.bottom).toFixed(4)} · {((slice.alphaCoverage ?? 0) * 100).toFixed(3)}% opaque
              </span>
              <span className="diagnostic-caption">
                Clip lower n=({slice.clipping.lowerNormal.x},{slice.clipping.lowerNormal.y},{slice.clipping.lowerNormal.z}) c={slice.clipping.lowerConstant.toFixed(4)}; upper n=({slice.clipping.upperNormal.x},{slice.clipping.upperNormal.y},{slice.clipping.upperNormal.z}) c={slice.clipping.upperConstant.toFixed(4)}
              </span>
              <span className="diagnostic-caption">
                World-space planes · bounds intersect: {slice.boundsIntersection ? 'yes' : 'no'} · target {slice.renderTargetWidth}×{slice.renderTargetHeight} · buffer {slice.drawingBufferWidth}×{slice.drawingBufferHeight} · pixel ratio {slice.pixelRatio}
              </span>
              <span className="diagnostic-caption">Generated section caps: {slice.capMeshCount} mesh(es), {slice.capTriangleCount} triangles</span>
            </article>
          ))}
        </div>

        <div className="diagnostic-details">
          <div>
            <strong>World-space model bounds</strong>
            <span>Min ({bounds.min.x.toFixed(3)}, {bounds.min.y.toFixed(3)}, {bounds.min.z.toFixed(3)})</span>
            <span>Max ({bounds.max.x.toFixed(3)}, {bounds.max.y.toFixed(3)}, {bounds.max.z.toFixed(3)})</span>
            <span>Width {dimensions.width.toFixed(3)} · Height {dimensions.height.toFixed(3)} · Depth {dimensions.depth.toFixed(3)}</span>
            <span>Center ({dimensions.center.x.toFixed(3)}, {dimensions.center.y.toFixed(3)}, {dimensions.center.z.toFixed(3)})</span>
          </div>
          <div>
            <strong>Actual slice camera</strong>
            <span>Projection {camera.projectionMode} · azimuth {camera.azimuthDegrees.toFixed(2)}° · elevation {camera.elevationDegrees.toFixed(2)}°</span>
            <span>Position ({camera.position.x.toFixed(3)}, {camera.position.y.toFixed(3)}, {camera.position.z.toFixed(3)})</span>
            <span>Direction ({camera.direction.x.toFixed(3)}, {camera.direction.y.toFixed(3)}, {camera.direction.z.toFixed(3)}) · up ({camera.up.x.toFixed(3)}, {camera.up.y.toFixed(3)}, {camera.up.z.toFixed(3)})</span>
            <span>Ortho L/R/T/B: {camera.orthographicBounds.left.toFixed(3)} / {camera.orthographicBounds.right.toFixed(3)} / {camera.orthographicBounds.top.toFixed(3)} / {camera.orthographicBounds.bottom.toFixed(3)}</span>
            <span>Footprint {camera.horizontalWidth.toFixed(3)} × {camera.horizontalDepth.toFixed(3)} · margin {camera.margin.toFixed(2)}</span>
            <span>Render target {camera.renderTarget.width}×{camera.renderTarget.height} · pixel ratio {camera.renderTarget.pixelRatio} · buffer {camera.renderTarget.drawingBufferWidth}×{camera.renderTarget.drawingBufferHeight} · canvas {camera.renderTarget.canvasWidth}×{camera.renderTarget.canvasHeight}</span>
          </div>
        </div>
        {report.warnings.length > 0 && (
          <ul className="diagnostic-warnings">
            {report.warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        )}
        <footer className="diagnostic-footer">
          <button className="btn" onClick={onClose} disabled={busy}>Close</button>
          <button className="btn primary" onClick={onContinue} disabled={!report.canContinue || busy}>
            {busy ? 'Rendering...' : report.canContinue ? 'Generate all slices' : 'Fix diagnostics before continuing'}
          </button>
        </footer>
      </section>
    </div>
  )
}
