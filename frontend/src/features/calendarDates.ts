// Календарные утилиты месяца для UI календаря.
// Все вычисления только в UTC, без зависимости от локального часового пояса.

const MONTH_RE = /^(\d{4})-(\d{2})$/

function parseMonth(month: string): { year: number; month: number } {
  const m = MONTH_RE.exec(month)
  if (!m) throw new Error(`Неверный формат месяца: ${month}, ожидается YYYY-MM`)
  const year = Number(m[1])
  const mon = Number(m[2])
  if (mon < 1 || mon > 12) throw new Error(`Неверный месяц: ${month}`)
  return { year, month: mon }
}

function isoWeekday(msUtc: number): number {
  // 1 = понедельник ... 7 = воскресенье
  const dow = new Date(msUtc).getUTCDay() // 0 = воскресенье
  return dow === 0 ? 7 : dow
}

/**
 * Массив ISO-дат YYYY-MM-DD: от понедельника недели, содержащей 1-е число,
 * до воскресенья недели, содержащей последнее число месяца (28/35/42 дня).
 * Включает даты соседних месяцев.
 */
export function monthDays(month: string): string[] {
  const { year, month: mon } = parseMonth(month)
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate()

  const startOffset = isoWeekday(Date.UTC(year, mon - 1, 1)) - 1 // дней назад от 1-го
  const totalDays = startOffset + lastDay + (7 - isoWeekday(Date.UTC(year, mon - 1, lastDay)))

  const days: string[] = []
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(Date.UTC(year, mon - 1, 1 - startOffset + i))
    days.push(d.toISOString().split('T')[0])
  }
  return days
}

/** Сдвиг месяца на delta месяцев; возвращает YYYY-MM. */
export function shiftMonth(month: string, delta: number): string {
  const { year, month: mon } = parseMonth(month)
  const total = year * 12 + (mon - 1) + delta
  const y = Math.floor(total / 12)
  const m = total - y * 12 + 1
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`
}
