import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
} from 'lucide-react'
import { api, useAction, type Card } from '../shared/api'
import { Dialog, ErrorText } from '../shared/ui'
import type { ViewProps } from './BoardList'
import { DateFields, invalidDates, type Dates } from './DateFields'
import { dayNumber, isoDay, monday, millisecondsPerDay } from './calendarDates'
import { clamp, earliest, latest, range } from './ganttRange'
import { GanttBar } from './GanttBar'
import './gantt.css'

type Summary = Card['task']
const scales = {
  days: { unit: 40, weeks: 24, step: 7, name: 'Дни' },
  weeks: { unit: 16, weeks: 52, step: 28, name: 'Недели' },
  months: { unit: 6, weeks: 140, step: 91, name: 'Месяцы' },
}
type Scale = keyof typeof scales
const monthFormat = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const compact = new Intl.DateTimeFormat('ru', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const monthName = (day: number) => monthFormat.format(day * millisecondsPerDay).replace(' г.', '')
const short = (day: number) => compact.format(day * millisecondsPerDay).replace('.', '')
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

const Ruler = memo(function Ruler({
  start,
  scale,
  today,
}: {
  start: number
  scale: Scale
  today: number
}) {
  const { weeks, unit } = scales[scale]
  if (scale === 'months') {
    const end = Math.min(latest + 1, start + weeks * 7)
    const months = []
    for (let day = start; day < end;) {
      const next = new Date(day * millisecondsPerDay)
      next.setUTCMonth(next.getUTCMonth() + 1, 1)
      const until = Math.min(end, next.getTime() / millisecondsPerDay)
      const width = (until - day) * unit
      months.push(
        <div
          key={day}
          className={`ganttTick ${day <= today && today < until ? 'currentTick' : ''}`}
          style={{ width }}
        >
          {width >= 104 ? monthName(day) : ''}
        </div>,
      )
      day = until
    }
    return <div className="ganttRuler">{months}</div>
  }
  const step = scale === 'days' ? 1 : 7
  const ticks = Array.from({ length: (weeks * 7) / step }, (_, i) => start + i * step).filter(
    (day) => day <= latest,
  )
  return (
    <div className="ganttRuler">
      {ticks.map((day, i) => {
        const current = today >= day && today < day + step
        return (
          <div
            key={day}
            style={{ width: unit * step }}
            className={`ganttTick ${current ? 'currentTick' : ''} ${step === 1 && i % 7 >= 5 ? 'weekend' : ''}`}
          >
            {step === 1 ? (
              <>
                <small>{weekdays[i % 7]}</small>
                <b>{Number(isoDay(day).slice(-2))}</b>
              </>
            ) : (
              `${short(day)} – ${short(Math.min(latest, day + 6))}`
            )}
          </div>
        )
      })}
    </div>
  )
})

export function BoardGantt({ board, openTask }: ViewProps) {
  const now = new Date().toLocaleDateString('sv-SE')
  const today = dayNumber(now)
  const viewport = useRef<HTMLDivElement>(null)
  const frozen = useRef<HTMLDivElement>(null)
  const [scale, zoom] = useState<Scale>('days')
  const { unit, weeks, step } = scales[scale]
  const [anchor, setAnchor] = useState({ day: today })
  const [visible, setVisible] = useState({ first: today, last: today })
  const start = clamp(
    monday(anchor.day) - Math.floor(weeks / 2) * 7,
    earliest,
    monday(latest) - (weeks - 1) * 7,
  )
  const end = Math.min(latest + 1, start + weeks * 7)
  const [draft, setDraft] = useState<{ base: Summary; dates: Dates }>()
  const rows = board.columns.flatMap((column) => column.cards.map(({ task }) => ({ task, column })))
  const active = draft && rows.find(({ task }) => task.id === draft.base.id)?.task
  const stale = active && draft && active.version !== draft.base.version
  const jump = (day: number) => setAnchor({ day: clamp(day, earliest, latest) })
  const center = Math.floor((visible.first + visible.last) / 2)
  function measure() {
    const el = viewport.current!
    const first = start + Math.floor(el.scrollLeft / unit)
    const last = Math.min(
      latest,
      start + Math.ceil((el.scrollLeft + el.clientWidth - frozen.current!.offsetWidth) / unit) - 1,
    )
    setVisible((old) => (old.first === first && old.last === last ? old : { first, last }))
  }
  useLayoutEffect(() => {
    const el = viewport.current!
    const width = () => el.clientWidth - frozen.current!.offsetWidth
    el.scrollLeft = (anchor.day - start + 0.5) * unit - width() / 2
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [anchor, scale])
  const update = useAction(
    ({ base, dates }: { base: Summary; dates: Dates }) =>
      api<Summary>('tasks/' + base.id, 'PATCH', {
        version: base.version,
        start_date: dates.start_date,
        due_date: dates.due_date,
      }),
    (result) => {
      const span = range(result)
      if (span && (span.end < visible.first || span.start > visible.last)) jump(span.start)
      setDraft((open) => (open?.base.id === result.id ? undefined : open))
    },
  )
  const edit = (base: Summary) => {
    if (update.isPending) return
    update.reset()
    setDraft({ base, dates: { start_date: base.start_date, due_date: base.due_date } })
  }
  const close = () => {
    if (!update.isPending) {
      setDraft(undefined)
      update.reset()
    }
  }
  const firstMonth = monthName(visible.first),
    lastMonth = monthName(visible.last)
  const heading =
    firstMonth === lastMonth
      ? firstMonth
      : `${firstMonth.slice(-4) === lastMonth.slice(-4) ? firstMonth.split(' ')[0] : firstMonth} — ${lastMonth}`
  const todayInWindow = today >= start && today < end
  return (
    <section className={`ganttView scale-${scale}`} aria-label="Диаграмма Ганта">
      <div className="ganttTools">
        <button
          className="icon"
          aria-label="Предыдущий период"
          disabled={visible.first <= earliest}
          onClick={() => jump(center - step)}
        >
          <ChevronLeft />
        </button>
        <h2 title={`${short(visible.first)} — ${short(visible.last)}`}>{heading}</h2>
        <button
          className="icon"
          aria-label="Следующий период"
          disabled={visible.last >= latest}
          onClick={() => jump(center + step)}
        >
          <ChevronRight />
        </button>
        <button className="neutral" onClick={() => jump(today)}>
          Сегодня
        </button>
        <select
          aria-label="Масштаб"
          value={scale}
          onChange={(e) => {
            jump(center)
            zoom(e.target.value as Scale)
          }}
        >
          {Object.entries(scales).map(([id, s]) => (
            <option key={id} value={id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      {!draft && <ErrorText error={update.error} />}
      <div
        className="ganttScroll"
        ref={viewport}
        onScroll={measure}
        tabIndex={0}
        role="region"
        aria-label="Шкала задач"
      >
        <div
          className="ganttSheet"
          style={
            {
              '--timeline': `${(end - start) * unit}px`,
              '--day': `${unit}px`,
              '--grid': `${unit * (scale === 'days' ? 1 : 7)}px`,
            } as CSSProperties
          }
        >
          <div className="ganttHeader">
            <div className="ganttCorner" ref={frozen}>
              Задачи <span className="count">{rows.length}</span>
            </div>
            <Ruler scale={scale} start={start} today={today} />
          </div>
          {todayInWindow && (
            <div
              className="ganttToday"
              aria-current="date"
              style={{ left: `calc(var(--frozen) + ${(today - start + 0.5) * unit}px)` }}
            />
          )}
          {rows.map(({ task, column }) => {
            const span = range(task)
            const before = span && span.end < visible.first,
              after = span && span.start > visible.last
            const late = task.due_date && task.due_date < now
            const Icon = before ? ArrowLeft : after ? ArrowRight : span ? CalendarDays : CalendarPlus
            const details = [
              task.start_date && `Начало: ${task.start_date}`,
              task.due_date && `Срок: ${task.due_date}`,
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <div className="ganttRow" key={task.id}>
                <div className="ganttTask">
                  <button
                    className="ganttTitle"
                    onClick={() => openTask(task.id)}
                    title={`${task.key} · ${task.title}`}
                  >
                    <span className="truncate">{task.title}</span>
                    <span className="ganttInfo">
                      <span className="key">{task.key}</span>
                      <span className={`ganttStatus t${column.color_index} truncate`}>
                        {column.name}
                      </span>
                      {late && <Clock3 aria-label="Срок прошёл" className="ganttLate" />}
                    </span>
                  </button>
                  {span && (before || after) && (
                    <button
                      className="icon locateBar"
                      aria-label={`Показать на шкале: ${task.title}`}
                      title={details}
                      onClick={(e) => {
                        e.currentTarget.parentElement
                          ?.querySelector<HTMLButtonElement>('.ganttEdit')
                          ?.focus({ preventScroll: true })
                        jump(before ? span.end : span.start)
                      }}
                    >
                      <Icon />
                    </button>
                  )}
                  <button
                    className="icon ganttEdit"
                    aria-label={`Даты: ${task.title}`}
                    title={details || 'Назначить даты'}
                    onClick={() => edit(task)}
                  >
                    {span ? <CalendarDays /> : <CalendarPlus />}
                  </button>
                </div>
                <div className="ganttTrack">
                  {span ? (
                    <GanttBar
                      task={task}
                      color={column.color_index}
                      start={start}
                      end={end}
                      unit={unit}
                      today={now}
                      edit={() => edit(task)}
                      pending={update.isPending}
                      save={(base, dates) => update.mutate({ base, dates })}
                    />
                  ) : (
                    <button className="addDates" onClick={() => edit(task)}>
                      Без дат
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        {!rows.length && <p className="viewEmpty">Нет задач для отображения</p>}
      </div>
      <div className="ganttLegend">
        <span>
          <i className="startPoint" />
          Начало
        </span>
        <span>
          <i className="duePoint" />
          Срок
        </span>
        <span>
          <Clock3 className="ganttLate" />
          Срок прошёл
        </span>
      </div>
      {draft && active && (
        <Dialog title="Даты задачи" close={close}>
          <strong className="wrap-anywhere">{active.title}</strong>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!stale && !invalidDates(draft.dates) && !update.isPending) update.mutate(draft)
            }}
          >
            <fieldset disabled={update.isPending}>
              <DateFields
                values={draft.dates}
                edit={(name, value) => setDraft({ ...draft, dates: { ...draft.dates, [name]: value } })}
              />
            </fieldset>
            <p>Даты изменятся на всех досках задачи.</p>
            {stale && !update.isPending && (
              <div className="notice" role="alert">
                Задачу изменили.{' '}
                <button className="accent" type="button" onClick={() => edit(active)}>
                  Загрузить новые даты
                </button>
              </div>
            )}
            <ErrorText error={update.error} />
            <footer>
              <button
                type="button"
                disabled={update.isPending}
                onClick={() => setDraft({ ...draft, dates: { start_date: null, due_date: null } })}
              >
                Очистить
              </button>
              <button
                className="primary"
                disabled={
                  update.isPending ||
                  stale ||
                  invalidDates(draft.dates) ||
                  (draft.dates.start_date === active.start_date &&
                    draft.dates.due_date === active.due_date)
                }
              >
                Сохранить даты
              </button>
            </footer>
          </form>
        </Dialog>
      )}
    </section>
  )
}
