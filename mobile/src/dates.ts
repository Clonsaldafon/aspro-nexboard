// API dates are civil days, not instants. Keep all picker conversions local.
export function pickerDate(value: string) {
  if (!value) return new Date()
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setFullYear(year, month - 1, day)
  return date
}

export function calendarDate(date: Date) {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

export function dateLabel(value: string) {
  return value.split('-').reverse().join('.')
}
