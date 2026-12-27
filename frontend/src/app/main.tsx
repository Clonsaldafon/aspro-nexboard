import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useMatch,
  useSearchParams,
} from 'react-router-dom'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  Bot,
  ChevronsUpDown,
  LockKeyhole,
  Users,
  Eye,
  EyeOff,
  Inbox,
  LogOut,
  Menu as MenuIcon,
  Plus,
  Search,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import {
  api,
  ApiError,
  cache,
  Session,
  useBoards,
  useUser,
  type Board,
  type Models,
} from '../shared/api'
import { Dialog, ErrorText, Logo, Menu, NameDialog } from '../shared/ui'
import { TaskList } from '../pages/TaskList'
import { BoardPage } from '../pages/Board'
import { Agents } from '../pages/Agents'
import { TaskPanel } from '../features/TaskPanel'

function Auth() {
  const register = !!useMatch('/register')
  const navigate = useNavigate()
  const location = useLocation()
  const [visible, show] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Error>()
  const mode = register ? 'Регистрация' : 'Вход'
  return (
    <main className="auth">
      <div>
        <Logo />
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (pending) return
            setPending(true)
            setError(undefined)
            try {
              const data = Object.fromEntries(new FormData(e.currentTarget))
              const user = await api<Models['User']>(
                register ? 'auth/register' : 'auth/login',
                'POST',
                data,
              )
              const from = location.pathname + location.search
              navigate(register || from === '/login' ? '/inbox' : from, { replace: true })
              cache.setQueryData(['me'], user)
            } catch (err) {
              setError(err as Error)
              setPending(false)
            }
          }}
        >
          <h1>{mode}</h1>
          <label>
            Почта
            <input
              required
              name="email"
              autoComplete="email"
              type="email"
              placeholder="name@example.com"
            />
          </label>
          <label htmlFor="password">Пароль</label>
          <div className="password">
            <input
              id="password"
              required
              name="password"
              type={visible ? 'text' : 'password'}
              placeholder="Не менее 8 символов"
              minLength={8}
              maxLength={256}
              autoComplete={register ? 'new-password' : 'current-password'}
            />
            <button
              type="button"
              className="icon"
              aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
              onClick={() => show(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <ErrorText error={error} />
          <button className="primary w-full" disabled={pending}>
            {register ? 'Зарегистрироваться' : 'Войти'}
          </button>
          <p className="text-center">
            {register ? 'Уже есть аккаунт?' : 'Нет аккаунта?'}{' '}
            <Link to={register ? '/login' : '/register'} onClick={() => setError(undefined)}>
              {register ? 'Войти' : 'Зарегистрироваться'}
            </Link>
          </p>
        </form>
      </div>
    </main>
  )
}

function useEvents() {
  const user = useUser()
  const [connected, set] = useState<boolean>()
  useEffect(() => {
    let stream: EventSource
    let reconnect: number
    let delay = 1000
    let timer: number | undefined
    let fetching = false
    let dirty = false
    let disposed = false
    const refresh = () => {
      dirty = true
      // Bound the delay even during continuous writes. Never cancel our own
      // reconciliation; if another event arrives, schedule one trailing read.
      if (timer !== undefined || fetching || disposed) return
      timer = window.setTimeout(async () => {
        timer = undefined
        fetching = true
        dirty = false
        try {
          await cache.cancelQueries({ queryKey: [user.id] })
          if (!disposed) await cache.invalidateQueries({ queryKey: [user.id] })
        } finally {
          fetching = false
          if (dirty) refresh()
        }
      }, 100)
    }
    function connect() {
      stream = new EventSource('/api/v1/events')
      stream.addEventListener('ready', () => {
        delay = 1000
        set(true)
        // The stream only carries invalidations; reconcile writes missed offline.
        refresh()
      })
      stream.addEventListener('invalidate', refresh)
      stream.addEventListener('reset', () => {
        cache.resetQueries({ queryKey: [user.id] })
        cache.invalidateQueries({ queryKey: ['me'] })
      })
      stream.onerror = () => {
        // A 502 during a restart can permanently close a native EventSource.
        stream.close()
        clearTimeout(timer)
        timer = undefined
        dirty = false
        set(false)
        cache.invalidateQueries({ queryKey: ['me'] })
        reconnect = window.setTimeout(connect, delay)
        delay = Math.min(delay * 2, 5000)
      }
    }
    connect()
    return () => {
      disposed = true
      clearTimeout(timer)
      clearTimeout(reconnect)
      stream.close()
    }
  }, [user.id])
  return connected
}

function Workspace() {
  const user = useUser()
  const navigate = useNavigate()
  const location = useLocation()
  const boards = useBoards()
  const connected = useEvents()
  const [drawer, open] = useState(false)
  const [creating, create] = useState(false)
  const [error, setError] = useState<Error>()
  const [params, setParams] = useSearchParams()
  const direct = useMatch('/tasks/:id')
  const task = direct?.params.id || params.get('task')
  const current = useMatch('/boards/:id')?.params.id
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !(e.target as HTMLElement).matches('input,textarea,select') &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        navigate('/search')
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [navigate])
  useEffect(() => open(false), [location.pathname])
  const nav = (
    <aside>
      <Logo />
      <NavLink to="/search">
        <Search />
        Поиск<kbd>Ctrl K</kbd>
      </NavLink>
      <NavLink to="/inbox">
        <Inbox />
        Входящие
      </NavLink>
      <div className="boardsLabel">
        Доски
        <button
          aria-label="Создать доску"
          className="icon"
          onClick={() => {
            open(false)
            create(true)
          }}
        >
          <Plus />
        </button>
      </div>
      <nav>
        <ErrorText error={boards.error} />
        {boards.data?.map((b) => (
          <NavLink
            key={b.id}
            to={'/boards/' + b.id}
            title={`${b.name} · ${b.is_shared ? 'Общая доска' : 'Личная доска'}`}
            aria-description={b.is_shared ? 'Общая доска' : 'Личная доска'}
          >
            {b.is_shared ? <Users aria-hidden /> : <LockKeyhole aria-hidden />}
            <span className="truncate">{b.name}</span>
          </NavLink>
        ))}
        {!boards.isPending && !boards.data?.length && (
          <button
            className="addBoard"
            onClick={() => {
              open(false)
              create(true)
            }}
          >
            <Plus />
            Новая доска
          </button>
        )}
      </nav>
      <NavLink to="/agents">
        <Bot />
        ИИ-агенты
      </NavLink>
      <ErrorText error={error} />
      <Menu
        label="Профиль"
        trigger={
          <>
            <span className="avatar">{user.email[0].toUpperCase()}</span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate">{user.email}</span>
              <small>{connected ? 'На связи' : connected === false ? 'Нет связи' : 'Подключение'}</small>
            </span>
            <ChevronsUpDown />
          </>
        }
      >
        <p className="break-all">{user.email}</p>
        <button
          onClick={async () => {
            try {
              await api('auth/logout', 'POST')
              navigate('/login')
              cache.setQueryData(['me'], null)
            } catch (e) {
              setError(e as Error)
            }
          }}
        >
          <LogOut />
          Выйти
        </button>
      </Menu>
    </aside>
  )
  return (
    <div className="workspace">
      <div className="staticNav">{nav}</div>
      {drawer && (
        <Dialog title="Навигация" kind="drawer" close={() => open(false)}>
          {nav}
        </Dialog>
      )}
      <main>
        <button aria-label="Навигация" className="icon hamburger" onClick={() => open(true)}>
          <MenuIcon />
        </button>
        {connected === false && (
          <p role="status" className="banner">
            Подключаемся заново. Данные могут устареть
          </p>
        )}
        <Routes>
          <Route path="/agents" element={<Agents />} />
          <Route path="/inbox" element={<TaskList key="inbox" inbox />} />
          <Route path="/search" element={<TaskList key="search" />} />
          <Route path="/tasks/:id" element={<TaskList />} />
          <Route path="/boards/:id" element={<BoardPage key={current} id={current!} />} />
          <Route path="*" element={<Navigate to="/inbox" replace />} />
        </Routes>
      </main>
      {creating && (
        <NameDialog
          title="Новая доска"
          label="Название доски"
          submit="Создать"
          close={() => create(false)}
          action={async (name) => {
            const b = await api<Board>('boards', 'POST', { name })
            navigate('/boards/' + b.id)
          }}
        />
      )}
      {task && (
        <TaskPanel
          key={task}
          id={task}
          current={current}
          close={() => {
            if (direct) navigate('/search', { replace: true })
            else if (location.state?.panel) navigate(-1)
            else {
              const next = new URLSearchParams(params)
              next.delete('task')
              setParams(next, { replace: true })
            }
          }}
        />
      )}
    </div>
  )
}

function App() {
  const {
    data: user,
    error,
    isPending,
  } = useQuery({
    queryKey: ['me'],
    queryFn: async ({ signal }) => {
      try {
        return await api<Models['User']>('me', 'GET', undefined, undefined, signal)
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        throw e
      }
    },
  })
  useEffect(() => {
    if (!user) cache.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' })
  }, [user])
  if (isPending) return <p className="loading">Загрузка…</p>
  if (error && !user)
    return (
      <div className="p-6">
        <ErrorText error={error} />
        <button onClick={() => location.reload()}>Повторить</button>
      </div>
    )
  return user ? (
    <Session.Provider value={user}>
      <Workspace key={user.id} />
    </Session.Provider>
  ) : (
    <Auth />
  )
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
)
