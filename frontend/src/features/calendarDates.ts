// Общие даты календаря и диаграммы Ганта.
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

export const millisecondsPerDay = 86_400_000
export function dayNumber(iso: string) {
  return Date.parse(iso + 'T00:00:00Z') / millisecondsPerDay
}
export function isoDay(day: number) {
  return new Date(day * millisecondsPerDay).toISOString().split('T')[0]
}
export function monday(day: number) {
  const weekday = new Date(day * millisecondsPerDay).getUTCDay() || 7
  return day - weekday + 1
}

/**
 * Массив ISO-дат YYYY-MM-DD: от понедельника недели, содержащей 1-е число,
 * до воскресенья недели, содержащей последнее число месяца (28/35/42 дня).
 * Включает даты соседних месяцев.
 */
export function monthDays(month: string): string[] {
  const start = monday(dayNumber(month + '-01'))
  const last =
    month === '9999-12' ? dayNumber('9999-12-31') : dayNumber(shiftMonth(month, 1) + '-01') - 1
  return Array.from({ length: monday(last) + 7 - start }, (_, i) => isoDay(start + i))
}

/** Сдвиг месяца на delta месяцев; возвращает YYYY-MM. */
export function shiftMonth(month: string, delta: number): string {
  const { year, month: mon } = parseMonth(month)
  const total = year * 12 + (mon - 1) + delta
  const y = Math.floor(total / 12)
  const m = total - y * 12 + 1
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`
}
