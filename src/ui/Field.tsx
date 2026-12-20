import { useState, useEffect } from 'react'

export function Field({
  label,
  value,
  onSave,
  multi = false,
  disabled = false,
}: {
  label: string
  value: string
  onSave: (v: string) => void
  multi?: boolean
  disabled?: boolean
}) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const props = {
    value: v,
    disabled,
    onChange: (e: any) => setV(e.target.value),
    onBlur: () => {
      if (v !== value) {
        onSave(v.trim())
        setV(value)
      }
    },
    onKeyDown: (e: any) => {
      if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229 && !multi)
        e.currentTarget.blur()
    },
  }
  return (
    <label>
      {label}
      {multi ? <textarea rows={3} {...props} /> : <input {...props} />}
    </label>
  )
}
