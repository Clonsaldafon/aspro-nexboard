import { useRef, useState, type PointerEvent } from 'react'
import type { Card } from '../shared/api'
import type { Dates } from './DateFields'
import { range, shifted, type DragMode } from './ganttRange'

type Summary = Card['task']
type Drag = { base: Summary; origin: number; mode: DragMode; id: number; scrolled: number }
export type SaveDates = (base: Summary, dates: Dates) => void
type Props = {
  task: Summary
  color: number
  start: number
  end: number
  unit: number
  today: string
  edit: () => void
  save: SaveDates
  pending: boolean
}
const short = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const date = (s: string) => short.format(new Date(s)).replace('.', '')
function label(dates: Dates) {
  if (!dates.start_date) return `Срок: ${date(dates.due_date!)}`
  if (!dates.due_date) return `Начало: ${date(dates.start_date)}`
  return `${date(dates.start_date)} – ${date(dates.due_date)}`
}

export function GanttBar({ task, color, start, end, unit, today, edit, save, pending }: Props) {
  const gesture = useRef<Drag | null>(null)
  const moved = useRef(false)
  const [preview, setPreview] = useState<Dates>()
  const dates = preview ?? task
  const span = range(dates)
  if (!span || (!preview && (span.end < start || span.start >= end))) return null
  const single = !dates.due_date || !dates.start_date
  const days = span.end - span.start + 1
  const left = (Math.min(end - 1, Math.max(span.start, start)) - start) * unit
  const width = Math.max(unit, (Math.min(span.end + 1, end) - Math.max(span.start, start)) * unit)
  const isLate = dates.due_date && dates.due_date < today
  const scroll = (el: HTMLElement) => el.closest('.ganttScroll')!.scrollLeft
  function down(e: PointerEvent<HTMLButtonElement>) {
    moved.current = false
    // Keep native one-finger scrolling and tap-to-edit on touch screens.
    if (e.pointerType === 'touch' || e.button !== 0 || pending || !e.isPrimary) return
    const handle = (e.target as HTMLElement).dataset.handle
    const mode = handle === 'start' || handle === 'end' ? handle : 'move'
    gesture.current = {
      base: task,
      origin: e.clientX,
      scrolled: scroll(e.currentTarget),
      mode,
      id: e.pointerId,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function cancel() {
    gesture.current = null
    setPreview(undefined)
  }
  function move(e: PointerEvent<HTMLButtonElement>, finish = false) {
    const drag = gesture.current
    if (!drag || drag.id !== e.pointerId) return
    const dx = e.clientX - drag.origin + scroll(e.currentTarget) - drag.scrolled
    if (Math.abs(dx) >= 3) moved.current = true
    const next = shifted(drag.base, drag.mode, Math.round(dx / unit))
    if (!finish) {
      if (moved.current) setPreview(next)
      return
    }
    cancel()
    if (next.start_date !== drag.base.start_date || next.due_date !== drag.base.due_date)
      save(drag.base, next)
  }
  const text = label(dates)
  return (
    <button
      type="button"
      className={`ganttBar t${color} ${single ? 'marker' : ''} ${preview ? 'dragPreview' : ''} ${isLate ? 'pastDue' : ''}`}
      data-start={dates.start_date}
      data-due={dates.due_date}
      style={{
        left: single ? left + unit / 2 - 12 : left + 1,
        width: single ? 24 : Math.max(width - 2, 6),
      }}
      title={`${task.key} · ${text}${isLate ? ' · Срок прошёл' : ''}`}
      aria-label={`${task.title}: ${text}. Изменить даты`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => move(e, true)}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel()
      }}
      onClick={(e) => {
        if (!pending && (!moved.current || e.detail === 0)) edit()
      }}
    >
      {single ? (
        <span className={dates.start_date ? 'startPoint' : 'duePoint'} />
      ) : (
        <>
          {width > 53 && <span className="barLength">{days} дн.</span>}
          {span.start >= start && <span className="startHandle" data-handle="start" />}
          {span.end < end && <span className="endHandle" data-handle="end" />}
        </>
      )}
      {preview && <span className="ganttBubble">{text}</span>}
    </button>
  )
}
