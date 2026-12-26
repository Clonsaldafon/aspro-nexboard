import { createContext, useContext, useEffect, useState } from 'react'
import { QueryClient, useMutation, useQuery } from '@tanstack/react-query'
import type { components } from './schema'

export type Models = components['schemas']
export type Board = Models['BoardSnapshot']
export type Task = Models['TaskDetail']
export type Card = Models['Card']
export const Session = createContext<Models['User'] | null>(null)
export const useUser = () => useContext(Session)!
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 1000, refetchInterval: 60000 } },
})
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}
export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  version?: number,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch('/api/v1/' + path, {
    method,
    signal,
    headers: {
      'X-Nexboard': '1',
      'Content-Type': 'application/json',
      ...(version ? { 'If-Match': `"${version}"` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch((e) => {
    if (signal?.aborted) throw e
    throw new ApiError('Нет связи с сервером. Проверьте данные перед повтором.', 0)
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('auth/')) cache.setQueryData(['me'], null)
    throw new ApiError(data?.error?.message || 'Не удалось получить данные', res.status)
  }
  return data
}
export function useData<T>(path: string, enabled = true) {
  const user = useUser()
  return useQuery({
    queryKey: [user.id, path],
    enabled,
    queryFn: ({ signal }) => api<T>(path, 'GET', undefined, undefined, signal),
  })
}
export const useBoards = () => useData<Models['Board'][]>('boards')
export const useBoard = (id: string) => useData<Board>(`boards/${id}`, !!id)

export function useAction<T, V = void>(action: (v: V) => Promise<T>, done?: (result: T) => void) {
  const user = useUser()
  return useMutation({
    mutationFn: action,
    onSuccess: async (result) => {
      await cache.invalidateQueries({ queryKey: [user.id] })
      done?.(result)
    },
    onError: () => cache.invalidateQueries({ queryKey: [user.id] }),
  })
}
export function useDebounce(value: string) {
  const [delayed, set] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => set(value), 250)
    return () => clearTimeout(timer)
  }, [value])
  return delayed
}
