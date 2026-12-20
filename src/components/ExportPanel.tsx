import { Archive, Braces, Download } from 'lucide-react'
import type { DirectionalOutput, ProjectSettings, SheetAsset, SpriteDirection } from '../types/project'

interface Props {
  hasSheet: boolean
  sliceCount: number
  settings: ProjectSettings
  onChange: (patch: Partial<ProjectSettings>) => void
  onPng: () => void
  onJson: () => void
  onZip: () => void
  directionalOutputs: DirectionalOutput[]
  selectedDirection: SpriteDirection
  combinedSheet: SheetAsset | null
  onCombinedPng: () => void
}

export default function ExportPanel({
  hasSheet,
  sliceCount,
  settings,
  onChange,
  onPng,
  onJson,
  onZip,
  directionalOutputs,
  selectedDirection,
  combinedSheet,
  onCombinedPng,
}: Props) {
  const columns = settings.columns || Math.ceil(Math.sqrt(Math.max(sliceCount, 1)))
  const rows = settings.rows || Math.ceil(sliceCount / columns)
  const directional = settings.generationMode === 'eight-directions'
  const selectedOutput = directionalOutputs.find((output) => output.direction === selectedDirection)
  return (
    <aside className="export-panel">
      <div className="section-title"><span>Export</span></div>
      <div className="export-grid">
        <div className="export-stat"><span>Dimensions</span><strong>{directional && selectedOutput
          ? `${selectedOutput.sheet.width} × ${selectedOutput.sheet.height}`
          : `${columns * settings.tileWidth + Math.max(0, columns - 1) * settings.padding} × ${rows * settings.tileHeight + Math.max(0, rows - 1) * settings.padding}`}</strong></div>
        <div className="export-stat"><span>Grid</span><strong>{columns} × {rows}</strong></div>
        <div className="export-stat"><span>Tile</span><strong>{settings.tileWidth} × {settings.tileHeight}</strong></div>
        <div className="export-stat"><span>Layers</span><strong>{sliceCount}</strong></div>
      </div>
      <div className="field-row" style={{ marginTop: 8 }}>
        <div className="field"><label>Columns</label><input type="number" min="1" max="64" value={settings.columns || ''} placeholder="Auto" onChange={(event) => onChange({ columns: Number(event.target.value) || 0 })} /></div>
        <div className="field"><label>Padding</label><input type="number" min="0" max="64" value={settings.padding} onChange={(event) => onChange({ padding: Number(event.target.value) })} /></div>
      </div>
      <div className="export-actions">
        {directional ? (
          <>
            <button className="btn" disabled={!selectedOutput} onClick={onPng}><Download size={14} /> Export Selected PNG</button>
            <button className="btn" disabled={!selectedOutput} onClick={onJson}><Braces size={14} /> Selected PNG + JSON</button>
            <button className="btn" disabled={!combinedSheet} onClick={onCombinedPng}><Download size={14} /> Export Combined PNG</button>
            <button className="btn" disabled={!hasSheet} onClick={onZip}><Archive size={14} /> Export Directions ZIP</button>
          </>
        ) : (
          <>
            <button className="btn" disabled={!hasSheet} onClick={onPng}><Download size={14} /> Export PNG</button>
            <button className="btn" disabled={!hasSheet} onClick={onJson}><Braces size={14} /> Export PNG + JSON</button>
            <button className="btn" disabled={!hasSheet} onClick={onZip}><Archive size={14} /> Export ZIP</button>
          </>
        )}
      </div>
    </aside>
  )
}
