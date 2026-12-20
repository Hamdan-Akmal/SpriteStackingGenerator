import { useEffect, useRef, useState } from 'react'
import { DIRECTION_DEFINITIONS } from '../engine/DirectionalGenerationEngine'
import type { DirectionalOutput, GeneratedSlice, ProjectSettings, SpriteDirection } from '../types/project'
import ReconstructedStackPreview from './ReconstructedStackPreview'

type PreviewMode = 'slices' | 'atlas' | 'stack'
const EMPTY_SLICES: GeneratedSlice[] = []

interface Props {
  slices: GeneratedSlice[]
  sheetUrl: string | null
  settings: ProjectSettings
  comparisonPreview: HTMLCanvasElement | null
  directionalOutputs: DirectionalOutput[]
  selectedDirection: SpriteDirection
  onSelectDirection: (direction: SpriteDirection) => void
  combinedSheetUrl: string | null
}

export default function SlicePreview({
  slices,
  sheetUrl,
  settings,
  comparisonPreview,
  directionalOutputs,
  selectedDirection,
  onSelectDirection,
  combinedSheetUrl,
}: Props) {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [mode, setMode] = useState<PreviewMode>('slices')
  const [autoCycle, setAutoCycle] = useState(false)
  const [showCombinedSheet, setShowCombinedSheet] = useState(false)
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([])
  const directional = settings.generationMode === 'eight-directions'
  const activeOutput = directionalOutputs.find((output) => output.direction === selectedDirection)
  const visibleSlices = directional ? activeOutput?.slices ?? EMPTY_SLICES : slices
  const visibleSheetUrl = directional
    ? (showCombinedSheet && combinedSheetUrl ? combinedSheetUrl : activeOutput?.sheet.url ?? null)
    : sheetUrl
  const visibleComparison = directional ? activeOutput?.comparisonPreview ?? null : comparisonPreview
  const selected = Math.min(selectedIndex, Math.max(visibleSlices.length - 1, 0))

  useEffect(() => {
    visibleSlices.forEach((slice, index) => {
      const canvas = canvasRefs.current[index]
      if (!canvas) return
      canvas.width = slice.canvas.width
      canvas.height = slice.canvas.height
      canvas.getContext('2d')?.drawImage(slice.canvas, 0, 0)
    })
  }, [visibleSlices, mode])

  useEffect(() => {
    if (!autoCycle || directionalOutputs.length < 2) return
    const timer = window.setInterval(() => {
      const currentIndex = directionalOutputs.findIndex((output) => output.direction === selectedDirection)
      const next = directionalOutputs[(currentIndex + 1 + directionalOutputs.length) % directionalOutputs.length]
      if (next) onSelectDirection(next.direction)
    }, 1200)
    return () => window.clearInterval(timer)
  }, [autoCycle, directionalOutputs, onSelectDirection, selectedDirection])

  const modes: Array<{ value: PreviewMode; label: string }> = [
    { value: 'slices', label: 'Slices' },
    { value: 'atlas', label: 'Spritesheet' },
    { value: 'stack', label: 'Reconstructed stack' },
  ]

  return (
    <section className="slice-preview">
      <div className="bottom-title">
        <span>{mode === 'slices' ? 'Generated Slices' : mode === 'atlas' ? 'Complete Spritesheet' : 'Reconstructed Sprite Stack'}</span>
        {directional && (
          <div className="direction-preview-controls">
            <select
              aria-label="Preview direction"
              value={selectedDirection}
              onChange={(event) => onSelectDirection(event.target.value as SpriteDirection)}
            >
              {DIRECTION_DEFINITIONS.map((direction) => {
                const output = directionalOutputs.find((entry) => entry.direction === direction.id)
                return (
                  <option key={direction.id} value={direction.id}>
                    {direction.label}{output ? ` · ${output.azimuth.toFixed(0)}°` : ' · not generated'}
                  </option>
                )
              })}
            </select>
            <button disabled={directionalOutputs.length < 2} className={autoCycle ? 'active' : ''} onClick={() => setAutoCycle((value) => !value)}>
              {autoCycle ? 'Stop cycling' : 'Cycle directions'}
            </button>
          </div>
        )}
        <div className="preview-tabs" role="tablist" aria-label="Preview mode">
          {modes.map((item) => (
            <button
              key={item.value}
              role="tab"
              aria-selected={mode === item.value}
              className={mode === item.value ? 'active' : ''}
              onClick={() => setMode(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {mode === 'slices' && <span>{visibleSlices.length ? `${selected + 1} / ${visibleSlices.length}` : '0 / 0'}</span>}
      </div>

      {mode === 'slices' && (
        <div className="slice-strip">
          {visibleSlices.length ? visibleSlices.map((slice, index) => (
            <button
              key={slice.index}
              className={`slice-card ${selected === index ? 'selected' : ''}`}
              onClick={() => setSelectedIndex(index)}
              title={`Slice ${slice.index} · Y ${slice.bottom.toFixed(3)}–${slice.top.toFixed(3)}`}
            >
              <canvas ref={(element) => { canvasRefs.current[index] = element }} />
              <span>Slice {String(slice.index).padStart(2, '0')}</span>
            </button>
          )) : <div className="slice-empty">{directional ? 'Generate a direction to inspect its slices' : 'Generated slices will appear here'}</div>}
        </div>
      )}

      {mode === 'atlas' && (
        <div className="atlas-preview-area">
          {directional && combinedSheetUrl && (
            <div className="atlas-scope">
              <button className={!(showCombinedSheet && combinedSheetUrl) ? 'active' : ''} onClick={() => setShowCombinedSheet(false)}>Selected direction</button>
              <button className={showCombinedSheet ? 'active' : ''} onClick={() => setShowCombinedSheet(true)}>Combined 8 directions</button>
            </div>
          )}
          {visibleSheetUrl
            ? <img src={visibleSheetUrl} alt={directional && showCombinedSheet ? 'Combined eight-direction spritesheet' : 'Complete generated spritesheet'} className="atlas-preview-image" />
            : <div className="preview-empty">Generate slices to preview the complete spritesheet.</div>}
        </div>
      )}

      {mode === 'stack' && (
        <ReconstructedStackPreview slices={visibleSlices} settings={settings} comparisonPreview={visibleComparison} />
      )}
    </section>
  )
}
