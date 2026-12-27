import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { Columns3, Link2, Plus, Users, X } from 'lucide-react'
import {
  api,
  cache,
  useAction,
  useBoard,
  useBoards,
  useData,
  useUser,
  type Task,
  type Models,
} from '../shared/api'
import { Dialog, ErrorText, Menu } from '../shared/ui'
import { Discussion } from './Discussion'

export function AddPlacement({
  task,
  exclude,
  close,
}: {
  task: Models['TaskSummary']
  exclude: string[]
  close: () => void
}) {
  const boards = useBoards()
  const options = boards.data?.filter((b) => !exclude.includes(b.id))
  const [picked, pick] = useState<string>()
  const [column, choose] = useState('')
  const first = options?.[0]?.id
  useEffect(() => {
    if (first && picked === undefined) pick(first)
  }, [first, picked])
  const id = options?.find((b) => b.id === picked)?.id ?? ''
  const board = useBoard(id)
  const target = column ? board.data?.columns.find((c) => c.id === column) : board.data?.columns[0]
  const add = useAction(
    () =>
      api(`boards/${id}/placements`, 'POST', {
        task_id: task.id,
        column_id: target?.id,
        layout_version: board.data?.layout_version,
      }),
    close,
  )
  return (
    <Dialog title="Добавить на доску" kind="addPlacement" close={close}>
      <div className="flex items-center gap-3">
        <span className="key">{task.key}</span>
        <b className="truncate">{task.title}</b>
      </div>
      <ErrorText error={boards.error || board.error || add.error} />
      {options?.length === 0 ? (
        <p>Нет доступных досок для добавления. Создайте новую доску в меню слева.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (target) add.mutate()
          }}
        >
          <label>
            Доска
            <select
              data-focus
              value={id}
              onChange={(e) => {
                pick(e.target.value)
                choose('')
              }}
            >
              {!id && (
                <option value="" disabled>
                  Выберите доску
                </option>
              )}
              {options?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Колонка
            <select value={target?.id ?? ''} onChange={(e) => choose(e.target.value)}>
              {!target && (
                <option value="" disabled>
                  Выберите колонку
                </option>
              )}
              {board.data?.columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="notice">
            <Users />
            <span>
              Участники смогут читать и менять задачу.
              {exclude.length === 0 && ' Она исчезнет из входящих.'}
            </span>
          </div>
          <footer>
            <button type="button" onClick={close}>
              Отмена
            </button>
            <button className="primary" disabled={!target || add.isPending}>
              Добавить
            </button>
          </footer>
        </form>
      )}
    </Dialog>
  )
}

function LocationRow({ p, taskKey }: { p: Models['Location']; taskKey: string }) {
  const board = useBoard(p.board_id)
  const url = `boards/${p.board_id}/placements/${p.id}`
  const change = useAction((column: string) =>
    column
      ? api(url, 'PATCH', {
          column_id: column,
          before_placement_id: null,
          layout_version: p.layout_version,
        })
      : api(url, 'DELETE', undefined, p.layout_version),
  )
  return (
    <>
      <div className="location">
        <Columns3 />
        <span className="truncate" title={p.board_name}>
          {p.board_name}
        </span>
        <select
          aria-label={'Колонка: ' + p.board_name}
          value={p.column_id}
          disabled={!board.data || change.isPending}
          onChange={(e) => change.mutate(e.target.value)}
        >
          {board.data?.columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          )) ?? <option value={p.column_id}>{p.column_name}</option>}
        </select>
        <Menu label={'Меню: ' + p.board_name}>
          <button
            disabled={change.isPending}
            onClick={() => {
              if (
                confirm(
                  `Убрать ${taskKey} с доски «${p.board_name}»? Обсуждение на этой доске удалится. Сама задача сохранится.`,
                )
              )
                change.mutate('')
            }}
          >
            Убрать с доски
          </button>
        </Menu>
      </div>
      <ErrorText error={change.error || board.error} />
    </>
  )
}

type Props = { id: string; current?: string; close: () => void }
type Fields = Pick<Task, 'title' | 'description' | 'priority' | 'due_date'>
type Draft = { base: Fields & { version: number }; changes: Partial<Fields> } | undefined
export function TaskPanel({ id, current, close }: Props) {
  const task = useData<Task>('tasks/' + id)
  const [draft, setDraft] = useState<Draft>()
  useEffect(() => {
    if (task.error) setDraft(undefined)
  }, [task.error])
  if (task.error || !task.data)
    return (
      <Dialog title={task.error ? 'Задача недоступна' : 'Загрузка…'} close={close}>
        <ErrorText error={task.error} />
      </Dialog>
    )
  return <EditTask task={task.data} current={current} close={close} draft={draft} setDraft={setDraft} />
}

function EditTask({
  task,
  current,
  close,
  draft,
  setDraft,
}: {
  task: Task
  current?: string
  close: () => void
  draft: Draft
  setDraft: Dispatch<SetStateAction<Draft>>
}) {
  const [adding, add] = useState(false)
  const [copied, copy] = useState('')
  const user = useUser()
  const base = draft?.base ?? task
  const values = { ...base, ...draft?.changes }
  const edit = <K extends keyof Fields>(key: K, value: Fields[K]) => {
    const changes = { ...draft?.changes, [key]: value }
    if (value === base[key]) delete changes[key]
    setDraft(Object.keys(changes).length ? { base, changes } : undefined)
  }
  const path = 'tasks/' + task.id
  const save = useAction(
    () => api<Task>(path, 'PATCH', { ...draft?.changes, version: base.version }),
    () => {
      setDraft(undefined)
    },
  )
  const remove = useAction(async () => {
    await api(path, 'DELETE', undefined, task.version)
    cache.removeQueries({ queryKey: [user.id, path] })
    close()
  })
  function dismiss() {
    if (!draft || confirm('Сбросить несохранённые изменения?')) close()
  }
  const conflict = draft && base.version !== task.version && !save.isPending
  const locations = [...task.placements].sort(
    (a, b) => Number(b.board_id === current) - Number(a.board_id === current),
  )
  return (
    <Dialog title={task.key} kind="panel" close={dismiss}>
      <div className="panelHeader">
        <span className="key">{task.key}</span>
        <button
          className="icon"
          aria-label="Скопировать ссылку"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`${location.origin}/tasks/${task.id}`)
              copy('Скопировано')
            } catch {
              copy('Не удалось скопировать')
            }
            setTimeout(() => copy(''), 1500)
          }}
        >
          <Link2 />
        </button>
        <small role="status" className="mr-auto">
          {copied}
        </small>
        {task.can_delete && (
          <Menu label="Меню задачи">
            <button
              className="danger"
              onClick={() => {
                if (confirm(`Удалить ${task.key} «${task.title}» везде? Это действие необратимо.`))
                  remove.mutate()
              }}
            >
              Удалить задачу везде
            </button>
          </Menu>
        )}
        <button aria-label="Закрыть" className="icon" onClick={dismiss}>
          <X />
        </button>
      </div>
      <div className="panelContent">
        <fieldset disabled={!task.can_edit || save.isPending}>
          <textarea
            className="titleInput"
            aria-label="Название задачи"
            rows={1}
            maxLength={240}
            value={values.title}
            onChange={(e) => edit('title', e.target.value)}
          />
          <p>Изменения полей видны всем, у кого есть доступ.</p>
          <label>
            Описание
            <textarea
              rows={5}
              maxLength={20000}
              value={values.description}
              onChange={(e) => edit('description', e.target.value)}
            />
          </label>
          <div className="fieldPair">
            <label>
              Приоритет
              <select
                value={values.priority}
                onChange={(e) => edit('priority', e.target.value as Task['priority'])}
              >
                <option value="high">Высокий</option>
                <option value="normal">Обычный</option>
                <option value="low">Низкий</option>
              </select>
            </label>
            <label>
              Срок
              <input
                type="date"
                value={values.due_date ?? ''}
                onChange={(e) => edit('due_date', e.target.value || null)}
              />
            </label>
          </div>
        </fieldset>
        {conflict && (
          <div className="notice flex-col">
            <strong>Задачу изменили. Ваш текст сохранён в форме.</strong>
            <details>
              <summary>Сравнить</summary>
              <b>{task.title}</b>
              <p className="whitespace-pre-wrap">{task.description}</p>
              <p>
                {{ high: 'Высокий', normal: 'Обычный', low: 'Низкий' }[task.priority]} ·{' '}
                {task.due_date || 'Без срока'}
              </p>
              <button onClick={() => setDraft({ ...draft, base: task })}>
                Применить мой черновик к новой версии
              </button>
            </details>
          </div>
        )}
        <hr />
        <h2>На досках</h2>
        <p>Смена колонки сразу видна на выбранной доске.</p>
        {locations.map((p) => (
          <LocationRow key={p.id} p={p} taskKey={task.key} />
        ))}
        {!locations.length && <p>Нет доступных размещений</p>}
        {task.can_place && (
          <button className="accent" onClick={() => add(true)}>
            <Plus />
            Добавить на доску
          </button>
        )}
        {locations.length > 0 && <Discussion locations={locations} current={current} />}
        <ErrorText error={remove.error || save.error} />
      </div>
      <footer>
        <button
          disabled={save.isPending}
          onClick={() => {
            setDraft(undefined)
            save.reset()
          }}
        >
          Отмена
        </button>
        <button
          className="primary"
          disabled={!draft || conflict || !values.title.trim() || save.isPending}
          onClick={() => save.mutate()}
        >
          Сохранить поля
        </button>
      </footer>
      {adding && (
        <AddPlacement task={task} exclude={locations.map((p) => p.board_id)} close={() => add(false)} />
      )}
    </Dialog>
  )
}
