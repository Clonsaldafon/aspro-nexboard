import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  CalendarDays,
  ChevronsDown,
  ChevronsUp,
  Clock3,
  CornerDownLeft,
  Ellipsis,
  MessageSquare,
  Minus,
  Plus,
  X,
} from 'lucide-react'
import { api, useAction, type Models } from './api'

export function Logo() {
  return (
    <div className="logo">
      <svg width="30" height="24" viewBox="0 0 30 24" aria-hidden="true">
        <path fill="#FF704B" d="M0 24 6 0H12L20 14 23 0H30L24 24H18L10 10 7 24Z" />
      </svg>
      NEXBOARD
    </div>
  )
}

export function CommentCount({ count }: { count?: number | null }) {
  if (!count) return null
  return (
    <span
      className="commentCount"
      role="img"
      aria-label={`Комментариев: ${count}`}
      title={`Комментариев: ${count}`}
    >
      <MessageSquare />
      {count}
    </span>
  )
}
export function ErrorText({ error }: { error?: Error | null }) {
  return error ? (
    <p className="error" role="alert">
      {error.message}
    </p>
  ) : null
}
export function Dialog({
  title,
  children,
  close,
  kind = '',
}: {
  title: string
  children: ReactNode
  close: () => void
  kind?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-focus]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={kind}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        {kind !== 'panel' && kind !== 'drawer' && (
          <div className="flex items-center justify-between gap-2">
            <h2>{title}</h2>
            <button className="icon" aria-label="Закрыть" onClick={close}>
              <X />
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}
export function Menu({
  label,
  children,
  trigger,
}: {
  label: string
  children: ReactNode
  trigger?: ReactNode
}) {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        className={trigger ? 'trigger' : 'icon more'}
        type="button"
        ref={toggle}
        aria-label={label}
        popoverTarget={id}
        onClick={() => {
          const rect = toggle.current!.getBoundingClientRect()
          const el = ref.current!
          el.style.left = `${Math.max(8, Math.min(innerWidth - 234, rect.right - 224))}px`
          el.style.top = `${Math.max(8, Math.min(innerHeight - 240, rect.bottom + 4))}px`
        }}
      >
        {trigger ?? <Ellipsis />}
      </button>
      <div ref={ref} popover="auto" id={id} className="popup" onClick={() => ref.current?.hidePopover()}>
        {children}
      </div>
    </>
  )
}
export function NameDialog({
  title,
  label,
  initial = '',
  submit,
  action,
  close,
}: {
  title: string
  label: string
  initial?: string
  submit: string
  action: (value: string) => Promise<unknown>
  close: () => void
}) {
  const [value, set] = useState(initial)
  const save = useAction(() => action(value.trim()), close)
  return (
    <Dialog title={title} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <label>
          {label}
          <input
            data-focus
            required
            maxLength={100}
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <ErrorText error={save.error} />
        <footer>
          <button type="button" onClick={close}>
            Отмена
          </button>
          <button className="primary" disabled={!value.trim() || save.isPending}>
            {submit}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}
export function QuickEntry({ placement, close }: { placement?: Models['Target']; close?: () => void }) {
  const [title, set] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const save = useAction(
    () => api('tasks', 'POST', { title, placement }),
    () => {
      set('')
      ref.current?.focus()
    },
  )
  return (
    <>
      <form
        className="quick"
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim() && !save.isPending) save.mutate()
        }}
      >
        <Plus />
        <input
          ref={ref}
          autoFocus={!!placement}
          aria-label="Название задачи"
          placeholder="Введите название задачи"
          maxLength={240}
          value={title}
          readOnly={save.isPending}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close?.()
          }}
        />
        <button className="icon" aria-label="Создать задачу" disabled={!title.trim() || save.isPending}>
          <CornerDownLeft />
        </button>
      </form>
      <ErrorText error={save.error} />
    </>
  )
}
export function Meta({ task }: { task: Models['TaskSummary'] }) {
  const { priority, due_date: due } = task
  const [Icon, label] =
    priority === 'high'
      ? [ChevronsUp, 'Высокий']
      : priority === 'low'
        ? [ChevronsDown, 'Низкий']
        : [Minus, 'Обычный']
  const today = new Date().toLocaleDateString('sv-SE')
  const late = due && due < today
  return (
    <>
      <span className="key">
        <Icon className={priority} aria-label={label} />
        {task.key}
      </span>
      {due && (
        <span className={'date ' + (late ? 'late' : due === today ? 'today' : '')}>
          {late ? <Clock3 /> : <CalendarDays />}
          {due === today
            ? 'Сегодня'
            : new Date(due + 'T12:00:00')
                .toLocaleDateString('ru', { month: 'short', day: 'numeric' })
                .replace('.', '')}
        </span>
      )}
    </>
  )
}
