import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChartGantt,
  Columns3,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { api, useAction, useBoard, useDebounce, useUser, type Board, type Models } from '../shared/api'
import { Dialog, ErrorText, Menu, NameDialog } from '../shared/ui'
import { Access } from '../features/Access'
import { Kanban } from '../features/Kanban'
import { BoardList } from '../features/BoardList'
import { BoardCalendar } from '../features/BoardCalendar'
import { BoardGantt } from '../features/BoardGantt'
import './boardViews.css'

const views = [
  { id: 'kanban', label: 'Канбан', icon: Columns3 },
  { id: 'list', label: 'Список', icon: List },
  { id: 'calendar', label: 'Календарь', icon: CalendarDays },
  { id: 'gantt', label: 'Гант', icon: ChartGantt },
]

function NewTask({ board, close }: { board: Board; close: () => void }) {
  const [title, set] = useState('')
  const [column, choose] = useState(board.columns[0].id)
  const create = useAction(
    () => api('tasks', 'POST', { title, placement: { board_id: board.id, column_id: column } }),
    close,
  )
  return (
    <Dialog title="Новая задача" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate()
        }}
      >
        <label>
          Название задачи
          <input
            data-focus
            required
            maxLength={240}
            value={title}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <label>
          Доска
          <input readOnly value={board.name} />
        </label>
        <label>
          Колонка
          <select value={column} onChange={(e) => choose(e.target.value)}>
            {board.columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <ErrorText error={create.error} />
        <footer>
          <button type="button" onClick={close}>
            Отмена
          </button>
          <button className="primary" disabled={!title.trim() || create.isPending}>
            Создать
          </button>
        </footer>
      </form>
    </Dialog>
  )
}

function BoardView({ board }: { board: Board }) {
  const user = useUser()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const view = views.find((v) => v.id === params.get('view'))?.id ?? 'kanban'
  const openTask = (id: string) => {
    const next = new URLSearchParams(params)
    next.set('task', id)
    setParams(next, { state: { panel: true } })
  }
  const path = 'boards/' + board.id
  const owner = board.role === 'owner'
  const [modal, show] = useState<'new' | 'access' | 'rename' | 'column'>()
  const [editing, edit] = useState<Models['Column']>()
  const [term, set] = useState('')
  const [expanded, expand] = useState(false)
  const text = useDebounce(term.trim())
  const search = useQuery({
    queryKey: [user.id, path, 'search', text],
    enabled: !!text,
    queryFn: async ({ signal }) => {
      const ids = new Set<string>()
      for (let offset = 0; ; offset += 100) {
        const page = await api<Models['TaskPage']>(
          `tasks?board_id=${board.id}&q=${encodeURIComponent(text)}&limit=100&offset=${offset}`,
          'GET',
          undefined,
          undefined,
          signal,
        )
        page.items.forEach((t) => ids.add(t.id))
        if (!page.has_more) return ids
      }
    },
  })
  const visible = text
    ? {
        ...board,
        columns: board.columns.map((c) => ({
          ...c,
          cards: c.cards.filter((card) => search.data?.has(card.task.id)),
        })),
      }
    : board
  const count = board.columns.reduce((n, c) => n + c.cards.length, 0)
  const action = useAction((fn: () => Promise<unknown>) => fn())
  const change = (url: string, method: string, data?: unknown) =>
    api(url, method, data, board.layout_version)
  const close = () => {
    show(undefined)
    edit(undefined)
  }
  function menu(c: Models['Column']) {
    const url = path + '/columns/' + c.id
    const blocked = !!c.cards.length || board.columns.length === 1
    const shift = (i: number) =>
      action.mutate(() => change(url, 'PATCH', { before_column_id: board.columns[i]?.id ?? null }))
    return (
      owner && (
        <Menu label={'Меню колонки: ' + c.name}>
          <button
            onClick={() => {
              edit(c)
              show('column')
            }}
          >
            <Pencil />
            Переименовать
          </button>
          <button disabled={c.position === 0 || !!term} onClick={() => shift(c.position - 1)}>
            <ArrowLeft />
            Сдвинуть влево
          </button>
          <button
            disabled={c.position === board.columns.length - 1 || !!term}
            onClick={() => shift(c.position + 2)}
          >
            <ArrowRight />
            Сдвинуть вправо
          </button>
          <button
            className="danger"
            disabled={blocked || !!term}
            onClick={() => {
              if (confirm(`Удалить колонку «${c.name}»?`)) action.mutate(() => change(url, 'DELETE'))
            }}
          >
            <Trash2 />
            Удалить колонку
          </button>
          {blocked && (
            <p>{c.cards.length ? 'Сначала переместите задачи' : 'Последнюю колонку удалить нельзя'}</p>
          )}
        </Menu>
      )
    )
  }
  return (
    <>
      <header className={expanded ? 'expanded' : ''}>
        <h1 className="truncate" title={board.name}>
          {board.name}
        </h1>
        <Menu label="Меню доски">
          <button onClick={() => show('access')}>
            <Users />
            Доступ
          </button>
          {owner && (
            <>
              <button onClick={() => show('column')}>
                <Plus />
                Добавить колонку
              </button>
              <button onClick={() => show('rename')}>
                <Pencil />
                Переименовать
              </button>
              <button
                className="danger"
                onClick={() => {
                  if (
                    confirm(
                      `Удалить доску «${board.name}»? Задачи сохранятся, обсуждения этой доски удалятся.`,
                    )
                  )
                    action.mutate(async () => {
                      await change(path, 'DELETE')
                      navigate('/inbox')
                    })
                }}
              >
                <Trash2 />
                Удалить доску
              </button>
            </>
          )}
        </Menu>
        <span className="total">
          {text
            ? `Найдено ${search.data?.size ?? 0} из ${count}`
            : `${count} ${{ one: 'задача', few: 'задачи', many: 'задач', other: 'задач' }[new Intl.PluralRules('ru').select(count) as 'one' | 'few' | 'many']}`}
        </span>
        <button
          className="icon compactSearch"
          aria-label="Поиск на доске"
          onClick={() => {
            expand(true)
            requestAnimationFrame(() =>
              document.querySelector<HTMLInputElement>('header input')?.focus(),
            )
          }}
        >
          <Search />
        </button>
        <div className="search">
          <Search />
          <input
            placeholder="Найти на доске"
            aria-label="Найти на доске"
            value={term}
            maxLength={240}
            onChange={(e) => set(e.target.value)}
          />
          {(term || expanded) && (
            <button
              className="icon"
              aria-label="Сбросить поиск"
              onClick={() => {
                set('')
                expand(false)
              }}
            >
              <X />
            </button>
          )}
        </div>
        <button className="neutral desktop" onClick={() => show('access')}>
          <Users />
          Доступ
        </button>
        <button className="primary" aria-label="Создать" onClick={() => show('new')}>
          <Plus />
          <span className="desktop">Создать</span>
        </button>
      </header>
      <div className="viewBar">
        <div className="viewTabs" role="group" aria-label="Представление доски">
          {views.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => setParams(id === 'kanban' ? {} : { view: id }, { replace: true })}
            >
              <Icon aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>
      <ErrorText error={action.error || (text ? search.error : null)} />
      {view === 'list' ? (
        <BoardList board={visible} openTask={openTask} />
      ) : view === 'calendar' ? (
        <BoardCalendar board={visible} openTask={openTask} />
      ) : view === 'gantt' ? (
        <BoardGantt board={visible} openTask={openTask} />
      ) : (
        <Kanban
          board={visible}
          filtered={!!term || !!text}
          columnMenu={menu}
          addColumn={() => show('column')}
        />
      )}
      {modal === 'access' && <Access board={board} close={close} />}
      {modal === 'new' && <NewTask board={board} close={close} />}
      {modal === 'rename' && (
        <NameDialog
          title="Переименовать доску"
          label="Название доски"
          initial={board.name}
          submit="Сохранить"
          close={close}
          action={(name) => change(path, 'PATCH', { name })}
        />
      )}
      {modal === 'column' && (
        <NameDialog
          title={editing ? 'Переименовать колонку' : 'Добавить колонку'}
          label="Название колонки"
          initial={editing?.name}
          submit={editing ? 'Сохранить' : 'Добавить'}
          close={close}
          action={(name) =>
            change(path + '/columns' + (editing ? '/' + editing.id : ''), editing ? 'PATCH' : 'POST', {
              name,
            })
          }
        />
      )}
    </>
  )
}

export function BoardPage({ id }: { id: string }) {
  const { data, error } = useBoard(id)
  if (error)
    return (
      <div className="p-16">
        Доска недоступна
        <ErrorText error={error} />
      </div>
    )
  return data ? <BoardView board={data} /> : <p className="loading">Загрузка…</p>
}
