import { Download, FolderOpen, RotateCcw, Sparkles } from 'lucide-react'

interface HeaderProps {
  onImport: () => void
  onReset: () => void
  onGenerate: () => void
  onExport: () => void
  canGenerate: boolean
  canExport: boolean
  generateLabel: string
}

export default function Header({ onImport, onReset, onGenerate, onExport, canGenerate, canExport, generateLabel }: HeaderProps) {
  return (
    <header className="header">
      <div className="brand">
        <img className="brand-mark" src={`${import.meta.env.BASE_URL}stackforge-logo.png`} alt="StackForge logo" />
        <span className="brand-name">StackForge</span>
      </div>
      <div className="header-actions">
        <button className="btn" onClick={onImport}><FolderOpen size={14} /> Import Model</button>
        <button className="btn" onClick={onReset}><RotateCcw size={14} /> Reset</button>
        <button className="btn primary" onClick={onGenerate} disabled={!canGenerate}><Sparkles size={14} /> {generateLabel}</button>
        <button className="btn" onClick={onExport} disabled={!canExport}><Download size={14} /> Export</button>
      </div>
      <div className="local-status"><span className="status-dot" />Local Processing</div>
    </header>
  )
}
