import { ArrowUpRight, RotateCw } from 'lucide-react'
import { DIRECTION_DEFINITIONS } from '../engine/DirectionalGenerationEngine'
import { getEffectiveRenderResolution } from '../engine/RenderQuality'
import type { DirectionalOutput, ModelForwardAxis, ProjectSettings, SpriteDirection } from '../types/project'

interface Props {
  settings: ProjectSettings
  outputs: DirectionalOutput[]
  selectedDirection: SpriteDirection
  generationLabel: string
  canGenerate: boolean
  busy: boolean
  onChange: (patch: Partial<ProjectSettings>) => void
  onSelectDirection: (direction: SpriteDirection) => void
  onGenerateAll: () => void
  onGenerateDirection: (direction: SpriteDirection) => void
}

export default function DirectionalGenerationPanel({
  settings,
  outputs,
  selectedDirection,
  generationLabel,
  canGenerate,
  busy,
  onChange,
  onSelectDirection,
  onGenerateAll,
  onGenerateDirection,
}: Props) {
  const selectedOutput = outputs.find((output) => output.direction === selectedDirection)
  const cameraAvailable = settings.projectionMode !== 'top-down'
  return (
    <section className="panel-section directional-generation">
      <div className="section-title"><span>Directional Generation</span></div>
      <div className="field">
        <label>Generation mode</label>
        <select
          value={settings.generationMode}
          onChange={(event) => onChange({ generationMode: event.target.value as ProjectSettings['generationMode'] })}
        >
          <option value="single">Single Direction</option>
          <option value="eight-directions" disabled={!cameraAvailable}>8 Directions</option>
        </select>
      </div>
      {settings.generationMode === 'eight-directions' && (
        <>
          {!cameraAvailable && <p className="directional-note">Select Isometric or Custom Angle projection to enable directional generation.</p>}
          <div className="field">
            <label>Starting direction</label>
            <select
              value={settings.startingDirection}
              onChange={(event) => onChange({ startingDirection: event.target.value as SpriteDirection })}
            >
              {DIRECTION_DEFINITIONS.map((direction) => (
                <option key={direction.id} value={direction.id}>{direction.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Model forward axis</label>
            <select
              value={settings.modelForwardAxis}
              onChange={(event) => onChange({ modelForwardAxis: event.target.value as ModelForwardAxis })}
            >
              <option value="+Z">+Z faces North (0°)</option>
              <option value="-Z">-Z faces North (180°)</option>
              <option value="+X">+X faces North (90°)</option>
              <option value="-X">-X faces North (270°)</option>
            </select>
          </div>
          <div className="direction-convention">
            North is the selected forward axis; azimuth increases from that axis toward +X.
          </div>
          <div className="direction-summary">
            <span>Directions <strong>8</strong></span>
            <span>Elevation <strong>{settings.cameraElevation.toFixed(1)}°</strong></span>
            <span>Slices / direction <strong>{settings.sliceCount}</strong></span>
            <span>Render <strong>{getEffectiveRenderResolution(settings)}px</strong></span>
          </div>
          <label className="direction-group-setting">
            Combined sheet groups per row
            <select
              value={settings.directionGroupColumns}
              onChange={(event) => onChange({ directionGroupColumns: Number(event.target.value) })}
            >
              {[1, 2, 4, 8].map((columns) => <option key={columns} value={columns}>{columns}</option>)}
            </select>
          </label>
          <div className="direction-actions">
            <button className="btn primary" disabled={!canGenerate || !cameraAvailable} onClick={onGenerateAll}>
              <RotateCw size={13} /> Generate All Directions
            </button>
            <button
              className="btn"
              disabled={!canGenerate || !cameraAvailable}
              onClick={() => onGenerateDirection(selectedDirection)}
            >
              <ArrowUpRight size={13} /> Generate Selected Direction
            </button>
          </div>
          <div className="direction-output-grid">
            {DIRECTION_DEFINITIONS.map((direction) => {
              const output = outputs.find((item) => item.direction === direction.id)
              const inProgress = busy && (
                generationLabel.startsWith(`Generating: ${direction.label}`) ||
                generationLabel.startsWith(`Processing: ${direction.label}`)
              )
              const abbreviation = direction.id.split('_').map((part) => part[0].toUpperCase()).join('')
              return (
                <div
                  key={direction.id}
                  className={`direction-output-card ${selectedDirection === direction.id ? 'selected' : ''}`}
                >
                  <button className="direction-card-select" onClick={() => onSelectDirection(direction.id)}>
                    {output
                      ? <img src={output.sheet.url} alt={`${direction.label} spritesheet`} />
                      : <span className="direction-card-empty">{abbreviation}</span>}
                    <strong>{direction.label}</strong>
                    <span>{inProgress ? 'Regenerating…' : output ? `${output.azimuth.toFixed(0)}° · ${output.slices.length} slices` : 'Not generated'}</span>
                  </button>
                  <button
                    className="direction-card-regenerate"
                    disabled={!canGenerate || !cameraAvailable}
                    onClick={() => {
                      onSelectDirection(direction.id)
                      onGenerateDirection(direction.id)
                    }}
                    aria-label={`Regenerate ${direction.label}`}
                  >
                    <RotateCw size={12} />
                  </button>
                </div>
              )
            })}
          </div>
          {selectedOutput && <p className="directional-note">Selected: {selectedOutput.label} at {selectedOutput.azimuth.toFixed(1)}°</p>}
        </>
      )}
    </section>
  )
}
