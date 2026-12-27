import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  Minus,
} from 'lucide-react'
import { api, useAction, type Board, type Card } from '../shared/api'
import { CommentCount, ErrorText } from '../shared/ui'

export type ViewProps = { board: Board; openTask: (id: string) => void }
const fields = {
  key: 'Ключ',
  title: 'Задача',
  status: 'Статус',
  priority: 'Приоритет',
  due_date: 'Срок',
}
type Field = keyof typeof fields
const priorities = {
  high: { label: 'Высокий', icon: ChevronsUp, rank: 0 },
  normal: { label: 'Обычный', icon: Minus, rank: 1 },
  low: { label: 'Низкий', icon: ChevronsDown, rank: 2 },
}
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })
type Row = { card: Card; column: Board['columns'][number] }
function compare(a: Row, b: Row, field: Field, direction: number) {
  const left = a.card.task,
    right = b.card.task
  if (field === 'status') return (a.column.position - b.column.position) * direction
  if (field === 'priority')
    return (priorities[left.priority].rank - priorities[right.priority].rank) * direction
  if (field === 'due_date' && (!left.due_date || !right.due_date))
    return Number(!left.due_date) - Number(!right.due_date)
  return collator.compare(left[field] ?? '', right[field] ?? '') * direction
}

export function BoardList({ board, openTask }: ViewProps) {
  const [sort, setSort] = useState<{ field: Field; direction: number }>()
  const change = useAction((fn: () => Promise<unknown>) => fn())
  const rows = board.columns.flatMap((column) => column.cards.map((card) => ({ column, card })))
  if (sort) rows.sort((a, b) => compare(a, b, sort.field, sort.direction))
  const order = (field: Field) =>
    setSort({ field, direction: sort?.field === field ? -sort.direction : 1 })
  const today = new Date().toLocaleDateString('sv-SE')
  const keys = Object.keys(fields) as Field[]
  return (
    <>
      <ErrorText error={change.error} />
      <div className="listShell">
        <div className="mobileSort">
          <select
            aria-label="Сортировка"
            value={sort?.field ?? ''}
            onChange={(e) =>
              setSort(e.target.value ? { field: e.target.value as Field, direction: 1 } : undefined)
            }
          >
            <option value="">По порядку на доске</option>
            {keys.map((key) => (
              <option key={key} value={key}>
                {fields[key]}
              </option>
            ))}
          </select>
          {sort && (
            <button aria-label="Изменить направление сортировки" onClick={() => order(sort.field)}>
              {sort.direction === 1 ? <ArrowUp /> : <ArrowDown />}
            </button>
          )}
        </div>
        <table className="boardList" aria-label="Задачи доски">
          <thead>
            <tr>
              {keys.map((field) => {
                const dir = sort?.field === field ? sort.direction : 0
                const Icon = dir === 0 ? ArrowUpDown : dir === 1 ? ArrowUp : ArrowDown
                return (
                  <th
                    key={field}
                    scope="col"
                    aria-sort={dir === 0 ? 'none' : dir === 1 ? 'ascending' : 'descending'}
                  >
                    <button onClick={() => order(field)}>
                      {fields[field]}
                      <Icon aria-hidden />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ card, column }) => {
              const { task, placement } = card
              const { icon: Icon, label } = priorities[task.priority]
              const date = task.due_date
              return (
                <tr key={placement.id}>
                  <td className="listKey">{task.key}</td>
                  <td>
                    <button className="rowTitle" onClick={() => openTask(task.id)}>
                      <span>{task.title}</span>
                      <CommentCount count={card.comment_count} />
                    </button>
                  </td>
                  <td>
                    <label className={`listChoice t${column.color_index}`}>
                      <span className="truncate">{column.name}</span>
                      <ChevronDown />
                      <select
                        aria-label={'Статус ' + task.key}
                        disabled={change.isPending}
                        value={column.id}
                        onChange={(e) => {
                          const column_id = e.target.value
                          change.mutate(() =>
                            api(`boards/${board.id}/placements/${placement.id}`, 'PATCH', {
                              column_id,
                              before_placement_id: null,
                              layout_version: board.layout_version,
                            }),
                          )
                        }}
                      >
                        {board.columns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </td>
                  <td>
                    <label className="listChoice">
                      <Icon className={task.priority} />
                      {label}
                      <ChevronDown />
                      <select
                        aria-label={'Приоритет ' + task.key}
                        disabled={change.isPending}
                        value={task.priority}
                        onChange={(e) => {
                          const priority = e.target.value
                          change.mutate(() =>
                            api('tasks/' + task.id, 'PATCH', { priority, version: task.version }),
                          )
                        }}
                      >
                        {Object.entries(priorities).map(([key, p]) => (
                          <option key={key} value={key}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </td>
                  <td>
                    {date ? (
                      <time
                        className={date < today ? 'late' : date === today ? 'today' : ''}
                        dateTime={date}
                      >
                        {date === today
                          ? 'Сегодня'
                          : new Date(date + 'T12:00:00').toLocaleDateString('ru', {
                              day: 'numeric',
                              month: 'short',
                              year: '2-digit',
                            })}
                      </time>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <p className="viewEmpty">Нет задач для отображения</p>}
      </div>
    </>
  )
}
