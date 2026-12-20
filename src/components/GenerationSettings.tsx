import { getEffectiveRenderResolution } from '../engine/RenderQuality'
import type { PaletteMode, ProjectSettings } from '../types/project'

interface Props {
  settings: ProjectSettings
  onChange: (patch: Partial<ProjectSettings>) => void
  onResetCamera: () => void
}

function NumberField({ label, value, min, max, step = 1, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void
}) {
  return <div className="field"><label>{label}</label><input type="number" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} /></div>
}

function RangeField({ label, value, min, max, step, suffix = '°', onChange }: {
  label: string
  value: number
  min: number
  max: number
  step: number
  suffix?: string
  onChange: (value: number) => void
}) {
  return (
    <div className="field range-field">
      <label><span>{label}</span><output>{value.toFixed(Number.isInteger(step) ? 0 : step < 0.1 ? 2 : 1)}{suffix}</output></label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </div>
  )
}

export default function GenerationSettings({ settings, onChange, onResetCamera }: Props) {
  return (
    <>
      <section className="panel-section">
        <div className="section-title"><span>Slices</span></div>
        <div className="field">
          <label>Layer count</label>
          <div className="compact-grid slice-presets">
            {[16, 32, 64, 128].map((count) => (
              <button key={count} className={settings.sliceCount === count ? 'active' : ''} onClick={() => onChange({ sliceCount: count })}>
                {count} slices
              </button>
            ))}
          </div>
        </div>
        <NumberField label="Slice count" value={settings.sliceCount} min={1} max={256} onChange={(sliceCount) => onChange({ sliceCount })} />
        <NumberField label="Vertical offset" value={settings.verticalOffset} min={-10} max={10} step={0.01} onChange={(verticalOffset) => onChange({ verticalOffset })} />
        <div className="field">
          <label>Slice order</label>
          <select value={settings.order} onChange={(event) => onChange({ order: event.target.value as ProjectSettings['order'] })}>
            <option value="bottom_to_top">Bottom to top</option>
            <option value="top_to_bottom">Top to bottom</option>
          </select>
        </div>
      </section>

      <section className="panel-section camera-projection-settings">
        <div className="section-title"><span>Camera Projection</span></div>
        <div className="field">
          <label>Projection</label>
          <select
            value={settings.projectionMode}
            onChange={(event) => {
              const projectionMode = event.target.value as ProjectSettings['projectionMode']
              onChange({ projectionMode, ...(projectionMode === 'top-down' ? { generationMode: 'single' as const } : {}) })
            }}
          >
            <option value="top-down">Top-Down</option>
            <option value="isometric">Isometric</option>
            <option value="custom">Custom Angle</option>
          </select>
        </div>
        {settings.projectionMode === 'top-down' ? (
          <RangeField
            label="Camera rotation"
            value={settings.cameraAngle}
            min={0}
            max={360}
            step={1}
            onChange={(cameraAngle) => onChange({ cameraAngle })}
          />
        ) : (
          <>
            <RangeField
              label="Camera azimuth"
              value={settings.cameraAzimuth}
              min={0}
              max={360}
              step={0.1}
              onChange={(cameraAzimuth) => onChange({ cameraAzimuth })}
            />
            <RangeField
              label="Camera elevation"
              value={settings.cameraElevation}
              min={1}
              max={89}
              step={0.1}
              onChange={(cameraElevation) => onChange({ cameraElevation })}
            />
          </>
        )}
        <RangeField
          label="Camera zoom"
          value={settings.cameraZoom}
          min={0.5}
          max={2}
          step={0.01}
          suffix="×"
          onChange={(cameraZoom) => onChange({ cameraZoom })}
        />
        <RangeField
          label="Framing margin"
          value={settings.framingMargin}
          min={1}
          max={2}
          step={0.01}
          suffix="×"
          onChange={(framingMargin) => onChange({ framingMargin })}
        />
        <div className="camera-presets">
          <button onClick={() => onChange({
            projectionMode: 'top-down',
            generationMode: 'single',
            cameraAngle: 0,
            cameraZoom: 1,
            framingMargin: 1.2,
          })}>Top-Down</button>
          <button onClick={() => onChange({
            projectionMode: 'isometric',
            cameraAzimuth: 45,
            cameraElevation: 35.264,
            cameraZoom: 1,
            framingMargin: 1.2,
          })}>Isometric</button>
          <button onClick={() => onChange({ projectionMode: 'custom' })}>Custom</button>
        </div>
        <button className="camera-reset-button" onClick={onResetCamera}>Reset camera</button>
      </section>

      <section className="panel-section">
        <div className="section-title"><span>Rendering</span></div>
        <NumberField label="Minimum render resolution" value={settings.renderResolution} min={64} max={2048} step={64} onChange={(renderResolution) => onChange({ renderResolution })} />
        <div className="directional-note">Current intermediate render: {getEffectiveRenderResolution(settings)}px per slice</div>
        <NumberField label="Lighting" value={settings.lightingIntensity} min={0} max={5} step={0.1} onChange={(lightingIntensity) => onChange({ lightingIntensity })} />
        <NumberField label="Ambient" value={settings.ambientIntensity} min={0} max={3} step={0.1} onChange={(ambientIntensity) => onChange({ ambientIntensity })} />
        <NumberField label="Exposure" value={settings.exposure} min={0.25} max={2.5} step={0.05} onChange={(exposure) => onChange({ exposure })} />
        <div className="toggle-row"><span>Orthographic camera</span><input className="toggle" type="checkbox" checked={settings.orthographic} onChange={(event) => onChange({ orthographic: event.target.checked })} /></div>
        <div className="toggle-row"><span>Cast shadows</span><input className="toggle" type="checkbox" checked={settings.shadows} onChange={(event) => onChange({ shadows: event.target.checked })} /></div>
        <div className="toggle-row"><span>Transparent background</span><input className="toggle" type="checkbox" checked={settings.transparentBackground} onChange={(event) => onChange({ transparentBackground: event.target.checked })} /></div>
        {!settings.transparentBackground && <div className="field"><label>Background</label><input type="color" value={settings.backgroundColor} onChange={(event) => onChange({ backgroundColor: event.target.value })} style={{ width: '100%', height: 32 }} /></div>}
      </section>

      <section className="panel-section reconstruction-quality">
        <div className="section-title"><span>Reconstruction Quality</span></div>
        <RangeField
          label="Slice overlap"
          value={settings.sliceOverlap}
          min={1}
          max={1.2}
          step={0.01}
          suffix="×"
          onChange={(sliceOverlap) => onChange({ sliceOverlap })}
        />
        <div className="field">
          <label>Supersampling</label>
          <select
            value={settings.supersampling}
            onChange={(event) => onChange({ supersampling: Number(event.target.value) as ProjectSettings['supersampling'] })}
          >
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>
        </div>
        <div className="toggle-row">
          <span>Pixel snapping</span>
          <input className="toggle" type="checkbox" checked={settings.pixelSnapping} onChange={(event) => onChange({ pixelSnapping: event.target.checked })} />
        </div>
        <div className="toggle-row">
          <span>Reconstruction smoothing</span>
          <input className="toggle" type="checkbox" checked={settings.reconstructionSmoothing} onChange={(event) => onChange({ reconstructionSmoothing: event.target.checked })} />
        </div>
        <div className="toggle-row">
          <span>Layer alignment correction</span>
          <input className="toggle" type="checkbox" checked={settings.layerAlignmentCorrection} onChange={(event) => onChange({ layerAlignmentCorrection: event.target.checked })} />
        </div>
      </section>

      <section className="panel-section">
        <div className="section-title"><span>Pixel Art</span></div>
        <div className="field"><label>Tile resolution</label><div className="compact-grid">
          {[64,128,256].map((size) => <button key={size} className={settings.tileWidth === size && settings.tileHeight === size ? 'active' : ''} onClick={() => onChange({ pixelResolution: size, tileWidth: size, tileHeight: size })}>{size}px</button>)}
        </div></div>
        <div className="toggle-row"><span>Pixelation</span><input className="toggle" type="checkbox" checked={settings.pixelationEnabled} onChange={(event) => onChange({ pixelationEnabled: event.target.checked })} /></div>
        <div className="field">
          <label>Colour palette</label>
          <select value={settings.paletteMode} onChange={(event) => onChange({ paletteMode: event.target.value as PaletteMode })}>
            <option value="original">Original colours</option>
            <option value="16">16 colours</option>
            <option value="32">32 colours</option>
            <option value="64">64 colours</option>
            <option value="custom">Custom palette</option>
          </select>
        </div>
        {settings.paletteMode !== 'original' && (
          <NumberField
            label={settings.paletteMode === 'custom' ? 'Custom palette colours' : 'Palette size'}
            value={settings.paletteMode === 'custom' ? settings.paletteSize : Number(settings.paletteMode)}
            min={2}
            max={256}
            onChange={(paletteSize) => onChange({ paletteSize, ...(settings.paletteMode !== 'custom' ? { paletteMode: 'custom' as const } : {}) })}
          />
        )}
        <div className="toggle-row"><span>Dithering</span><input className="toggle" type="checkbox" checked={settings.dithering} disabled={settings.paletteMode === 'original'} onChange={(event) => onChange({ dithering: event.target.checked })} /></div>
        <div className="toggle-row"><span>Nearest-neighbour</span><input className="toggle" type="checkbox" checked={settings.nearestNeighbor} onChange={(event) => onChange({ nearestNeighbor: event.target.checked })} /></div>
      </section>
    </>
  )
}
