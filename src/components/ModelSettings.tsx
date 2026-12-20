import { Box, RotateCcw } from 'lucide-react'
import type { ModelInfo, ProjectSettings, UpAxis } from '../types/project'

interface Props {
  modelInfo: ModelInfo | null
  settings: ProjectSettings
  onChange: (patch: Partial<ProjectSettings>) => void
  onResetTransform: () => void
  onImport: () => void
}

export default function ModelSettings({ modelInfo, settings, onChange, onResetTransform, onImport }: Props) {
  return (
    <>
      <section className="panel-section">
        <div className="section-title"><span>Model</span></div>
        {modelInfo ? (
          <div className="model-info">
            <div className="info-cell"><span>Filename</span><strong title={modelInfo.filename}>{modelInfo.filename}</strong></div>
            <div className="info-cell"><span>Format</span><strong>{modelInfo.format}</strong></div>
            <div className="info-cell"><span>Dimensions</span><strong>{modelInfo.width.toFixed(2)} × {modelInfo.height.toFixed(2)} × {modelInfo.depth.toFixed(2)}</strong></div>
            <div className="info-cell"><span>Polygons</span><strong>{modelInfo.polygonCount.toLocaleString()}</strong></div>
          </div>
        ) : (
          <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={onImport}><Box size={14} /> Select model</button>
        )}
      </section>

      <section className="panel-section">
        <div className="section-title">
          <span>Transform</span>
          <button title="Reset transform" onClick={onResetTransform}><RotateCcw size={13} /></button>
        </div>
        <div className="field">
          <label>Up axis</label>
          <select value={settings.upAxis} onChange={(event) => onChange({ upAxis: event.target.value as UpAxis })}>
            <option value="Y">Y — Blender / GLTF</option>
            <option value="Z">Z — OBJ / CAD</option>
            <option value="X">X — Custom</option>
          </select>
        </div>
        <div className="field">
          <label>Model scale</label>
          <input type="number" min="0.01" max="100" step="0.1" value={settings.modelScale} onChange={(event) => onChange({ modelScale: Number(event.target.value) })} />
        </div>
        <div className="field-row">
          <div className="field"><label>Position X</label><input type="number" step="0.1" value={settings.modelPosition.x} onChange={(event) => onChange({ modelPosition: { ...settings.modelPosition, x: Number(event.target.value) } })} /></div>
          <div className="field"><label>Position Y</label><input type="number" step="0.1" value={settings.modelPosition.y} onChange={(event) => onChange({ modelPosition: { ...settings.modelPosition, y: Number(event.target.value) } })} /></div>
        </div>
        <div className="field">
          <label>Position Z</label>
          <input type="number" step="0.1" value={settings.modelPosition.z} onChange={(event) => onChange({ modelPosition: { ...settings.modelPosition, z: Number(event.target.value) } })} />
        </div>
      </section>
    </>
  )
}
