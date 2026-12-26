import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { CornerUpRight, Plus, Search } from 'lucide-react'
import { api, useDebounce, useUser, type Models } from '../shared/api'
import { ErrorText, Meta, QuickEntry } from '../shared/ui'
import { AddPlacement } from '../features/TaskPanel'

export function TaskList({ inbox = false }: { inbox?: boolean }) {
  const [term, set] = useState('')
  const debounced = useDebounce(term)
  const user = useUser()
  const [, params] = useSearchParams()
  const [placing, place] = useState<Models['TaskSummary']>()
  const list = useInfiniteQuery({
    queryKey: [user.id, 'list', inbox, debounced],
    queryFn: ({ signal, pageParam }) =>
      api<Models['TaskPage']>(
        `tasks?scope=${inbox ? 'inbox' : 'all'}&q=${encodeURIComponent(debounced)}&offset=${pageParam}`,
        'GET',
        undefined,
        undefined,
        signal,
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.has_more ? pages.length * 30 : undefined),
  })
  const rows = list.data?.pages.flatMap((p) => p.items)
  return (
    <>
      <header>
        <h1>{inbox ? 'Входящие' : 'Поиск'}</h1>
        {inbox && (
          <button
            className="primary ml-auto"
            aria-label="Новая задача"
            onClick={() => document.querySelector<HTMLInputElement>('.quick input')?.focus()}
          >
            <Plus />
            <span className="desktop">Новая задача</span>
          </button>
        )}
      </header>
      <div className="overflow-auto">
        <div className="list">
          {inbox ? (
            <>
              <h2>Личные задачи без доски</h2>
              <p>Добавьте задачу на доску, чтобы она появилась у её участников.</p>
              <QuickEntry />
            </>
          ) : (
            <div className="search">
              <Search />
              <input
                autoFocus
                aria-label="Поиск"
                placeholder="Ключ, название или описание"
                value={term}
                maxLength={240}
                onChange={(e) => set(e.target.value)}
              />
            </div>
          )}
          <ErrorText error={list.error} />
          {list.isPending && <div className="loading">Загрузка…</div>}
          {rows?.length === 0 && (
            <p className="py-8 text-center">{inbox ? 'Все задачи разобраны' : 'Задачи не найдены'}</p>
          )}
          {!!rows?.length && (
            <div className="rows">
              {rows.map((t) => (
                <div className="taskRow" key={t.id}>
                  <button
                    className="rowOpen"
                    onClick={() => params({ task: t.id }, { state: { panel: true } })}
                  >
                    <Meta task={t} />
                    <span className="truncate">{t.title}</span>
                  </button>
                  {inbox && (
                    <button className="neutral" aria-label="На доску" onClick={() => place(t)}>
                      <CornerUpRight />
                      <span className="desktop">На доску</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {list.hasNextPage && (
            <button
              className="neutral mx-auto"
              disabled={list.isFetchingNextPage}
              onClick={() => list.fetchNextPage()}
            >
              Показать ещё
            </button>
          )}
        </div>
      </div>
      {placing && <AddPlacement task={placing} exclude={[]} close={() => place(undefined)} />}
    </>
  )
}
