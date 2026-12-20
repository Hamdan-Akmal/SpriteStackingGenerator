interface Props {
  percent: number
  label: string
  cancelable: boolean
  onCancel: () => void
}

export default function ProgressIndicator({ percent, label, cancelable, onCancel }: Props) {
  return (
    <div className="progress">
      <div className="progress-head"><span>{label}</span><strong>{percent}%</strong></div>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%` }} /></div>
      {cancelable && <button onClick={onCancel} style={{ marginTop: 8 }}>Cancel</button>}
    </div>
  )
}
