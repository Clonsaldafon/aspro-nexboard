import { test, expect } from '@playwright/test'
import { dayNumber, isoDay, monday, monthDays } from '../src/features/calendarDates'
import { shifted } from '../src/features/ganttRange'

test('Гант: дни UTC, високосный февраль, переходы DST и границы года', () => {
  expect(monday(dayNumber('1969-12-31'))).toBe(dayNumber('1969-12-29'))
  expect(monthDays('2028-02')).toContain('2028-02-29')
  expect(monthDays('0001-01')[0]).toBe('0001-01-01')
  for (const date of [
    '0001-01-01',
    '1969-12-31',
    '2000-02-29',
    '2027-03-14',
    '2027-11-07',
    '9999-12-31',
  ]) {
    expect(isoDay(dayNumber(date))).toBe(date)
  }
  const interval = { start_date: '2028-02-28', due_date: '2028-03-01' }
  expect(shifted(interval, 'move', 1)).toEqual({ start_date: '2028-02-29', due_date: '2028-03-02' })
  expect(shifted(interval, 'start', 10).start_date).toEqual(interval.due_date)
  expect(shifted(interval, 'end', -10).due_date).toEqual(interval.start_date)
  expect(shifted({ start_date: null, due_date: '2027-12-31' }, 'move', 1)).toEqual({
    start_date: null,
    due_date: '2028-01-01',
  })
  expect(shifted({ start_date: '2027-03-14', due_date: null }, 'move', -1)).toEqual({
    start_date: '2027-03-13',
    due_date: null,
  })
  const edge = { start_date: '9999-12-30', due_date: '9999-12-31' }
  expect(shifted(edge, 'move', 3)).toEqual(edge)
})
