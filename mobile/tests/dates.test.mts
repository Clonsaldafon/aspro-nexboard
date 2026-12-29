import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarDate, dateLabel, pickerDate } from '../src/dates.ts'

test('calendar values survive local date picker round trips, including DST and leap day', () => {
  const previous = process.env.TZ
  try {
    for (const zone of ['Pacific/Kiritimati', 'America/Los_Angeles', 'Asia/Yekaterinburg']) {
      process.env.TZ = zone
      for (const value of ['2024-02-29', '2026-03-08', '2026-11-01', '2027-01-01']) {
        const [year, month, day] = value.split('-').map(Number)
        const date = pickerDate(value)
        assert.deepEqual([date.getFullYear(), date.getMonth() + 1, date.getDate()], [year, month, day])
        assert.equal(calendarDate(new Date(year, month - 1, day, 0, 1)), value)
        assert.equal(calendarDate(new Date(year, month - 1, day, 23, 59)), value)
      }
    }
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})

test('task details and cards display the same Russian calendar date', () => {
  assert.equal(dateLabel('2027-01-09'), '09.01.2027')
})
