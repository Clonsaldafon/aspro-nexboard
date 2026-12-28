import { useState, type DragEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarClock, CalendarPlus, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react'
import { api, useAction, type Card } from '../shared/api'
import { CommentCount, Dialog, ErrorText } from '../shared/ui'
import { monthDays, shiftMonth } from './calendarDates'
import type { ViewProps } from './BoardList'
import './calendar.css'

type Entry = { card: Card; status: string; color: number }
const months = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateLabel = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'long',
  weekday: 'long',
  timeZone: 'UTC',
})
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const label = (day: string) => (day ? dateLabel.format(new Date(day)) : 'Без срока')

function Agenda({
  entries,
  open,
  reschedule,
}: {
  entries: Entry[]
  open: ViewProps['openTask']
  reschedule: (entry: Entry) => void
}) {
  return (
    <div className="agenda">
      {!entries.length && <p className="viewEmpty">Нет задач</p>}
      {entries.map((entry) => {
        const { task, comment_count } = entry.card
        return (
          <div className="agendaRow" key={task.id}>
            <button className="agendaTitle" onClick={() => open(task.id)}>
              <span className="agendaMeta">
                <span className="key">{task.key}</span>
                <span className={'agendaTag t' + entry.color}>{entry.status}</span>
                <CommentCount count={comment_count} />
              </span>
              <span>{task.title}</span>
            </button>
            <button
              className="icon"
              title={task.due_date ? 'Изменить срок' : 'Назначить срок'}
              aria-label={(task.due_date ? 'Изменить срок: ' : 'Назначить срок: ') + task.title}
              onClick={() => reschedule(entry)}
            >
              {task.due_date ? <CalendarClock /> : <CalendarPlus />}
            </button>
          </div>
        )
      })}
    </div>
  )
}

export function BoardCalendar({ board, openTask }: ViewProps) {
  const [params, setParams] = useSearchParams()
  const today = new Date().toLocaleDateString('sv-SE')
  const requested = params.get('month') ?? ''
  const month = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(requested) ? requested : today.slice(0, 7)
  const days = monthDays(month)
  const [selected, select] = useState(today)
  const active = selected.startsWith(month) ? selected : month + '-01'
  const [dialog, show] = useState<string>()
  const [picking, pick] = useState<Entry>()
  const [due, setDue] = useState('')
  const [drag, dragging] = useState<Entry>()
  const [target, over] = useState<string>()
  const groups = new Map<string, Entry[]>()
  for (const column of board.columns) {
    for (const card of column.cards) {
      const date = card.task.due_date ?? ''
      if (!groups.has(date)) groups.set(date, [])
      groups.get(date)!.push({ card, status: column.name, color: column.color_index })
    }
  }
  const unscheduled = groups.get('')?.length ?? 0
  function go(day: string) {
    select(day)
    if (day.slice(0, 7) !== month)
      setParams({ view: 'calendar', month: day.slice(0, 7) }, { replace: true })
  }
  const update = useAction(
    ({ entry, date }: { entry: Entry; date: string }) => {
      const { id, version } = entry.card.task
      return api<{ due_date: string | null }>('tasks/' + id, 'PATCH', {
        version,
        due_date: date || null,
      })
    },
    (result) => {
      if (result.due_date) go(result.due_date)
      pick(undefined)
    },
  )
  const reschedule = (entry: Entry) => {
    update.reset()
    show(undefined)
    pick(entry)
    setDue(entry.card.task.due_date ?? entry.card.task.start_date ?? active)
  }
  const agenda = (day: string) => (
    <Agenda
      entries={groups.get(day) ?? []}
      open={(id) => {
        show(undefined)
        openTask(id)
      }}
      reschedule={reschedule}
    />
  )
  function finish() {
    dragging(undefined)
    over(undefined)
  }
  function drop(e: DragEvent, day: string) {
    e.preventDefault()
    if (drag && day !== drag.card.task.due_date && !update.isPending) {
      update.mutate({ entry: drag, date: day })
    }
    finish()
  }
  return (
    <div className="calendarView">
      <div className="monthTools">
        <button
          className="icon"
          aria-label="Предыдущий месяц"
          disabled={month === '1000-01'}
          onClick={() => go(shiftMonth(month, -1) + '-01')}
        >
          <ChevronLeft />
        </button>
        <h2 aria-live="polite">{months.format(new Date(month + '-01')).replace(' г.', '')}</h2>
        <button
          className="icon"
          aria-label="Следующий месяц"
          disabled={month === '9999-12'}
          onClick={() => go(shiftMonth(month, 1) + '-01')}
        >
          <ChevronRight />
        </button>
        <button className="neutral" onClick={() => go(today)}>
          Сегодня
        </button>
        <button
          className="noDue"
          aria-label={`Без срока (${unscheduled})`}
          title="Задачи без срока"
          onClick={() => show('')}
        >
          <Clock3 />
          <span>Без срока </span>({unscheduled})
        </button>
      </div>
      {!picking && <ErrorText error={update.error} />}
      <div className="monthSheet">
        <div className="weekNames">
          {weekdays.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <div
          className="monthGrid"
          style={{ gridTemplateRows: `repeat(${days.length / 7},minmax(110px,1fr))` }}
        >
          {days.map((day) => {
            const entries = groups.get(day) ?? []
            return (
              <div
                key={day}
                data-date={day}
                className={`monthDay ${day.startsWith(month) ? '' : 'adjacent'} ${day === active ? 'activeDay' : ''} ${day === target ? 'overDay' : ''}`}
                onDragOver={(e) => {
                  if (drag) {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    over(day)
                  }
                }}
                onDrop={(e) => drop(e, day)}
              >
                <button
                  className="dayNumber"
                  aria-label={`${label(day)}, задач: ${entries.length}`}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => {
                    if (window.matchMedia('(max-width: 760px)').matches) go(day)
                    else show(day)
                  }}
                >
                  <span>{Number(day.slice(-2))}</span>
                  <span className="dayDots">
                    {entries.slice(0, 3).map(({ color, card }) => (
                      <i key={card.task.id} className={'t' + color} />
                    ))}
                    {entries.length > 3 && <b>+</b>}
                  </span>
                </button>
                {entries.slice(0, 2).map((entry) => {
                  const { task } = entry.card
                  return (
                    <button
                      key={task.id}
                      className={`calendarEvent t${entry.color}`}
                      draggable={!update.isPending}
                      title={`${task.key} · ${entry.status} · ${task.title}`}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move'
                        e.dataTransfer.setData('text/plain', task.key)
                        dragging(entry)
                      }}
                      onDragEnd={finish}
                      onClick={() => openTask(task.id)}
                    >
                      <span className="truncate">{task.title}</span>
                    </button>
                  )
                })}
                {entries.length > 2 && (
                  <button className="moreDates" onClick={() => show(day)}>
                    Ещё {entries.length - 2}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="mobileAgenda">
        <h3>{label(active)}</h3>
        {agenda(active)}
      </div>
      {dialog !== undefined && (
        <Dialog title={label(dialog)} close={() => show(undefined)} kind="dayAgenda">
          {agenda(dialog)}
        </Dialog>
      )}
      {picking && (
        <Dialog
          title="Срок задачи"
          close={() => {
            pick(undefined)
            update.reset()
          }}
        >
          <strong>{picking.card.task.title}</strong>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              update.mutate({ entry: picking, date: due })
            }}
          >
            <label>
              Новый срок
              <input
                type="date"
                required
                min={picking.card.task.start_date ?? '1000-01-01'}
                max="9999-12-31"
                data-focus
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </label>
            {picking.card.task.start_date && <p>Дата начала: {picking.card.task.start_date}</p>}
            <p>Срок изменится на всех досках задачи.</p>
            <ErrorText error={update.error} />
            <footer>
              {picking.card.task.due_date && (
                <button
                  type="button"
                  className="danger"
                  disabled={update.isPending}
                  onClick={() => update.mutate({ entry: picking, date: '' })}
                >
                  Снять срок
                </button>
              )}
              <button
                className="primary"
                disabled={!due || due === picking.card.task.due_date || update.isPending}
              >
                Сохранить срок
              </button>
            </footer>
          </form>
        </Dialog>
      )}
    </div>
  )
}
