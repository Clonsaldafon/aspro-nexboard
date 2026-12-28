import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Alert, AppState } from 'react-native'
import { fetch } from 'expo/fetch'
import { useQuery, useQueryClient, focusManager, QueryClient } from '@tanstack/react-query'
import Constants from 'expo-constants'
import type { components } from '../../frontend/src/shared/schema'
import { events } from './core'
import { refresh } from './refresh'

export type M = components['schemas']
export const server: string = Constants.expoConfig!.extra!.server
const root = server + '/api/v1/'
export const sessionKey =
  'session.' + server.replace(/[^A-Za-z0-9]/g, (ch) => '_' + ch.charCodeAt(0) + '_')
type Session = { user: M['User']; token: string; expire: () => void; logout: () => void }
export const SessionContext = createContext<Session | null>(null)
export const useSession = () => useContext(SessionContext)!
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}
export function newCache() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0, refetchInterval: 60000, gcTime: 0 } },
  })
}
function headers(token: string) {
  return {
    'Content-Type': 'application/json',
    'X-Nexboard': '1',
    ...(token ? { Authorization: `Mobile ${token}` } : {}),
  }
}
export async function request<T>(
  token: string,
  path: string,
  method = 'GET',
  body?: unknown,
  version?: number,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort)
  const timer = setTimeout(abort, 15000)
  try {
    const response = await fetch(root + path, {
      method,
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
      headers: { ...headers(token), ...(version !== undefined ? { 'If-Match': `"${version}"` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (response.status === 204) return undefined as T
    const data = await response.json().catch(() => null)
    if (!response.ok)
      throw new HttpError(
        data?.error?.message || `Ошибка сервера (${response.status})`,
        response.status,
      )
    if (!data) throw new HttpError('Некорректный ответ сервера', response.status)
    return data
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError('Нет связи с сервером. Проверьте подключение и повторите попытку.', 0)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
export function useData<T>(path: string) {
  const { token, expire } = useSession()
  return useQuery<T, Error>({
    queryKey: [path],
    enabled: !!path,
    queryFn: async ({ signal }) => {
      try {
        return await request<T>(token, path, 'GET', undefined, undefined, signal)
      } catch (e) {
        if (e instanceof HttpError && e.status === 401) expire()
        throw e
      }
    },
  })
}
export function useWrite() {
  const { token, expire } = useSession()
  const cache = useQueryClient()
  const [pending, set] = useState(false)
  const lock = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  async function run<T = unknown>(
    path: string,
    method: string,
    body?: unknown,
    version?: number,
    done?: (result: T) => void,
  ) {
    if (lock.current || !mounted.current) return
    lock.current = true
    set(true)
    try {
      const result = await request<T>(token, path, method, body, version)
      if (mounted.current) done?.(result)
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) expire()
      else if (mounted.current) Alert.alert('Не удалось сохранить', (e as Error).message)
    } finally {
      void refresh(cache)
      lock.current = false
      set(false)
    }
  }
  return { run, pending }
}

// The stream only invalidates local snapshots. Re-read all active resources on
// ready too: events may have been missed in the background or during a restart.
export function useSync(session: Session | null, cache: QueryClient, reset: () => void) {
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    if (!session) return
    const { token, expire } = session
    let active = true
    let stream: AbortController | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let delay = 1000
    async function connect() {
      const current = (stream = new AbortController())
      let watchdog = setTimeout(() => current.abort(), 30000)
      try {
        const response = await fetch(root + 'events', {
          headers: headers(token),
          credentials: 'omit',
          redirect: 'error',
          signal: current.signal,
        })
        if (response.status === 401) {
          expire()
          return
        }
        if (!response.ok || !response.body) throw Error()
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        const push = events((event) => {
          if (!active || stream !== current) return
          if (event === 'reset') {
            reset()
            return
          }
          delay = 1000
          setOffline(false)
          void refresh(cache)
        })
        while (!current.signal.aborted) {
          const { done, value } = await reader.read()
          if (done) break
          clearTimeout(watchdog)
          watchdog = setTimeout(() => current.abort(), 35000)
          push(decoder.decode(value, { stream: true }))
        }
      } catch {
        /* retry on EOF, timeout or network failure */
      } finally {
        clearTimeout(watchdog)
        current.abort()
        if (active && stream === current) {
          setOffline(true)
          retry = setTimeout(connect, delay)
          delay = Math.min(delay * 2, 15000)
        }
      }
    }
    function stop() {
      clearTimeout(retry)
      const old = stream
      stream = undefined
      old?.abort()
    }
    const listener = AppState.addEventListener('change', (state) => {
      stop()
      focusManager.setFocused(state === 'active')
      if (state === 'active') void connect()
    })
    setOffline(false)
    void connect()
    return () => {
      active = false
      stop()
      listener.remove()
    }
  }, [session, cache, reset])
  return !!session && offline
}
