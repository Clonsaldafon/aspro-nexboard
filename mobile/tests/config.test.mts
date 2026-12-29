import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { URL } from 'node:url'

// Evaluate Expo's config in a fresh process, without reusing the CommonJS cache.
function config(origin?: string) {
  const env = { ...process.env }
  if (origin) env.EXPO_PUBLIC_API_URL = origin
  else delete env.EXPO_PUBLIC_API_URL
  const raw = execFileSync(process.execPath, ['-p', "JSON.stringify(require('./app.config.js'))"], {
    cwd: new URL('../', import.meta.url),
    env,
    encoding: 'utf8',
  })
  const app = JSON.parse(raw)
  const [, build] = app.plugins.find(
    (plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-build-properties',
  )
  return { server: app.extra.server, cleartext: build.android.usesCleartextTraffic }
}

test('release HTTPS origin disables Android cleartext; adb bridge stays local', () => {
  assert.deepEqual(config('https://nexboard.example.org/'), {
    server: 'https://nexboard.example.org',
    cleartext: false,
  })
  assert.deepEqual(config(), { server: 'http://127.0.0.1:3000', cleartext: true })
})
