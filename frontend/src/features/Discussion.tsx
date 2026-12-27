import { useState } from 'react'
import { MessageSquare, Pencil, Send, Trash2 } from 'lucide-react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { api, useAction, useUser, type Models, type Task } from '../shared/api'
import { ErrorText } from '../shared/ui'
import './discussion.css'

type Comment = Models['Comment']
type Place = Task['placements'][number]
const dateTime = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

function Thread({ place }: { place: Place }) {
  const path = `boards/${place.board_id}/placements/${place.id}/comments`
  const user = useUser()
  const items = useInfiniteQuery({
    queryKey: [user.id, path],
    initialPageParam: '',
    queryFn: ({ signal, pageParam }) =>
      api<Comment[]>(
        path + (pageParam ? '?before=' + pageParam : ''),
        'GET',
        undefined,
        undefined,
        signal,
      ),
    getNextPageParam: (page) => (page.length === 50 ? page[0].id : undefined),
    gcTime: 0,
  })
  const [text, setText] = useState('')
  const [edit, setEdit] = useState<Comment>()
  const [revision, setRevision] = useState('')
  const post = useAction(
    () => api(path, 'POST', { body: text }),
    () => setText(''),
  )
  const change = useAction(
    ({ item, remove }: { item: Comment; remove?: boolean }) => {
      const url = path + '/' + item.id
      return remove
        ? api(url, 'DELETE', undefined, item.version)
        : api(url, 'PATCH', { version: item.version, body: revision })
    },
    () => setEdit(undefined),
  )
  if (items.error) return <ErrorText error={items.error} />
  if (!items.data) return <p>Загрузка обсуждения…</p>
  const messages = [...items.data.pages].reverse().flat()
  return (
    <>
      {!messages.length && <p>Пока нет комментариев</p>}
      {items.hasNextPage && (
        <button className="accent" disabled={items.isFetching} onClick={() => items.fetchNextPage()}>
          Показать предыдущие
        </button>
      )}
      <div aria-live="polite" aria-relevant="additions text">
        {messages.map((item) => {
          const editing = edit?.id === item.id
          const stale = editing && edit.version !== item.version
          return (
            <article className="comment" key={item.id}>
              <span className="avatar" aria-hidden>
                {item.author[0].toUpperCase()}
              </span>
              <div className="commentContent">
                <div className="commentHead">
                  <strong>{item.author}</strong>
                  <time
                    dateTime={item.created_at}
                    title={new Date(item.created_at).toLocaleString('ru')}
                  >
                    {dateTime.format(new Date(item.created_at))}
                    {item.updated_at ? ' · изм.' : ''}
                  </time>
                  {item.can_edit && !editing && (
                    <div className="commentButtons">
                      <button
                        aria-label="Изменить комментарий"
                        className="icon"
                        disabled={change.isPending || !!edit}
                        onClick={() => {
                          change.reset()
                          setRevision(item.body)
                          setEdit(item)
                        }}
                      >
                        <Pencil />
                      </button>
                      <button
                        aria-label="Удалить комментарий"
                        className="icon danger"
                        disabled={change.isPending || !!edit}
                        onClick={() => {
                          if (confirm('Удалить ваш комментарий?')) change.mutate({ item, remove: true })
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  )}
                </div>
                {editing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!stale) change.mutate({ item: edit })
                    }}
                  >
                    <textarea
                      aria-label="Текст комментария"
                      disabled={change.isPending}
                      rows={3}
                      autoFocus
                      value={revision}
                      maxLength={4000}
                      onChange={(e) => setRevision(e.target.value)}
                    />
                    {stale && (
                      <p role="alert">
                        Комментарий уже изменён. Скопируйте свой текст и откройте новую версию.
                      </p>
                    )}
                    <div className="commentActions">
                      <button
                        type="button"
                        disabled={change.isPending}
                        onClick={() => setEdit(undefined)}
                      >
                        Отменить
                      </button>
                      <button
                        className="primary"
                        disabled={
                          stale || !revision.trim() || change.isPending || revision.trim() === item.body
                        }
                      >
                        Сохранить комментарий
                      </button>
                    </div>
                  </form>
                ) : (
                  <p>{item.body}</p>
                )}
              </div>
            </article>
          )
        })}
      </div>
      {edit && !messages.some((c) => c.id === edit.id) && (
        <button className="accent" onClick={() => setEdit(undefined)}>
          Комментарий удалён. Закрыть правку
        </button>
      )}
      <ErrorText error={change.error} />
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim() && !post.isPending) post.mutate()
        }}
      >
        <textarea
          rows={2}
          placeholder="Написать комментарий…"
          aria-label="Новый комментарий"
          maxLength={4000}
          value={text}
          disabled={post.isPending}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') e.currentTarget.form?.requestSubmit()
          }}
        />
        <div className="commentActions">
          <small>Ctrl / ⌘ + Enter</small>
          <button className="primary" disabled={!text.trim() || post.isPending}>
            <Send />
            Отправить
          </button>
        </div>
        <ErrorText error={post.error} />
      </form>
    </>
  )
}

export function Discussion({ locations, current }: { locations: Place[]; current?: string }) {
  const [chosen, select] = useState(
    () =>
      locations.find((p) => p.board_id === current)?.id ??
      (!current && locations.length === 1 ? locations[0].id : ''),
  )
  const place = locations.find((p) => p.id === chosen)
  return (
    <section className="discussion">
      <hr />
      <h2>
        <MessageSquare />
        Обсуждение
      </h2>
      <p>Комментарии видны только участникам выбранной доски.</p>
      {locations.length > 1 || !place ? (
        <select
          aria-label="Доска обсуждения"
          value={place?.id ?? ''}
          onChange={(e) => select(e.target.value)}
        >
          {!place && <option value="">Выберите доску</option>}
          {locations.map((p) => (
            <option key={p.id} value={p.id}>
              {p.board_name}
            </option>
          ))}
        </select>
      ) : (
        <strong className="threadName">{place.board_name}</strong>
      )}
      {place && <Thread key={place.id} place={place} />}
    </section>
  )
}
