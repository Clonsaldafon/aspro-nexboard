import { dayNumber, isoDay } from './calendarDates'
import type { Dates } from './DateFields'

export type DragMode = 'move' | 'start' | 'end'
export const earliest = dayNumber('0001-01-01')
export const latest = dayNumber('9999-12-31')
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

export function range(dates: Dates) {
  const first = dates.start_date ?? dates.due_date
  if (!first) return
  const start = dayNumber(first)
  return { start, end: dates.due_date ? dayNumber(dates.due_date) : start }
}

// Endpoints are inclusive. Moving a marker must never invent a second date.
export function shifted(dates: Dates, mode: DragMode, delta: number): Dates {
  const span = range(dates)
  if (!span) return dates
  const { start, end } = span
  if (mode === 'start') return { ...dates, start_date: isoDay(clamp(start + delta, earliest, end)) }
  if (mode === 'end') return { ...dates, due_date: isoDay(clamp(end + delta, start, latest)) }
  const days = clamp(delta, earliest - start, latest - end)
  return {
    start_date: dates.start_date && isoDay(start + days),
    due_date: dates.due_date && isoDay(end + days),
  }
}
