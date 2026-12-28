import { test } from 'node:test'
import assert from 'node:assert/strict'
import { events, beforeId } from '../src/core.ts'
import { origin } from '../server.cjs'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { refresh } from '../src/refresh.ts'

test('revocation overtakes an old in-flight initial read', async () => {
  const client = new QueryClient()
  let calls = 0
  let resolve!: (data: string) => void
  const first = new Promise<string>((r) => (resolve = r))
  const observer = new QueryObserver(client, {
    queryKey: ['boards'],
    queryFn: () => (++calls === 1 ? first : Promise.resolve('revoked')),
  })
  const stop = observer.subscribe(() => {})
  const update = refresh(client)
  resolve('old')
  await update
  assert.equal(observer.getCurrentResult().data, 'revoked')
  stop()
  client.clear()
})

test('only HTTPS origins or the adb loopback bridge', () => {
  assert.equal(origin('https://demo.example.org/'), 'https://demo.example.org')
  assert.equal(origin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000')
  for (const address of [
    'http://example.org',
    'https://foo@bar.org',
    'https://foo.com/api',
    'https://foo.com?x',
    'http://127.0.0.1.example.org',
    'file:///etc',
  ])
    assert.throws(() => origin(address))
})
test('SSE handles heartbeats, split records and CRLF', () => {
  const output: string[] = []
  const push = events((event) => output.push(event))
  push('event: ready\ndata: {}\n\n: heartbeat\n\neve')
  push('nt: invalidate\r\ndata: {}\r\n')
  assert.deepEqual(output, ['ready'])
  push('\r\nevent: reset\ndata: {}\n\n')
  assert.deepEqual(output, ['ready', 'invalidate', 'reset'])
})
test('column move uses the next id after removing the moved column', () => {
  const a = ['a', 'b', 'c'].map((id) => ({ id }))
  assert.equal(beforeId(a, 1, -1), 'a')
  assert.equal(beforeId(a, 0, 1), 'c')
  assert.equal(beforeId(a, 1, 1), null)
})
