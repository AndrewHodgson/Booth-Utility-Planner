import { useState, type ReactNode } from 'react'
import { clamp, isValidQuantity } from '../lib/plannerUtils'

export function NumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <label className="field-group">
      <span className="field-label">{label}</span>
      <input
        type="number"
        min={1}
        max={100}
        value={value}
        onChange={(event) => onChange(clamp(Number(event.target.value) || 1, 1, 100))}
      />
    </label>
  )
}

export function QuantityField({ label = 'Quantity', value, onChange }: { label?: string; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="field-group">
      <span className="field-label">{label}</span>
      <input
        className="quantity-input"
        type="number"
        min={1}
        max={Number.MAX_SAFE_INTEGER}
        step={1}
        value={draft ?? value}
        onChange={(event) => {
          const quantity = event.currentTarget.valueAsNumber
          setDraft(event.currentTarget.value)
          if (isValidQuantity(quantity)) onChange(quantity)
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  )
}

export function PanelSection({
  id,
  title,
  isOpen,
  onToggle,
  children,
}: {
  id: string
  title: string
  isOpen: boolean
  onToggle: (sectionId: string) => void
  children: ReactNode
}) {
  return (
    <section className="panel-section">
      <button
        type="button"
        className="section-toggle"
        aria-expanded={isOpen}
        aria-controls={`${id}-section`}
        onClick={() => onToggle(id)}
      >
        <span>{title}</span>
        <span aria-hidden="true">{isOpen ? '-' : '+'}</span>
      </button>
      <div id={`${id}-section`} className={`section-body ${isOpen ? 'is-open' : ''}`}>
        <div className="section-inner">{children}</div>
      </div>
    </section>
  )
}
