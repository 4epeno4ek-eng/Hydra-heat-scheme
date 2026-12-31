import { useEffect, useRef, useState } from 'react'

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  unit?: string
  hint?: string
}

function formatValue(value: number): string {
  return Number.isFinite(value) ? String(value) : '0'
}

export function NumberField({ label, value, onChange, unit, hint }: NumberFieldProps) {
  const [text, setText] = useState(() => formatValue(value))
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(formatValue(value))
  }, [value])

  const commit = () => {
    const normalized = text.trim().replace(',', '.')
    const parsed = Number(normalized)
    if (normalized !== '' && Number.isFinite(parsed)) {
      onChange(parsed)
      // Приводим поле к вычисленному значению: «12,» иначе так и остаётся
      // в поле, если само число не изменилось.
      setText(formatValue(parsed))
    } else {
      setText(formatValue(value))
    }
  }

  return (
    <label className="field">
      <span>
        {label}
        {unit ? <i> {unit}</i> : null}
      </span>
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
            inputRef.current?.blur()
          }
        }}
      />
      {hint ? <small className="field-hint">{hint}</small> : null}
    </label>
  )
}

interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

export function TextField({ label, value, onChange, placeholder }: TextFieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}
