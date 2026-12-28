import type { QueryClient } from '@tanstack/react-query'

export async function refresh(cache: QueryClient) {
  // invalidateQueries alone reuses a pending first read, even after revocation.
  await cache.cancelQueries()
  await cache.invalidateQueries()
}
