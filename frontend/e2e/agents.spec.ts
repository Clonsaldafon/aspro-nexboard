import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('Публичная документация доступна без сессии и внешних CDN', async ({ page, baseURL }) => {
  const external: string[] = []
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === baseURL) return route.continue()
    external.push(url.hostname)
    return route.abort()
  })
  await page.goto('/api/docs')
  await expect(page.getByRole('heading', { name: /NEXBOARD/ }).first()).toBeVisible()
  await expect(page.locator('.opblock').filter({ hasText: '/api/v1/tasks' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Authorize', exact: true }).click()
  await expect(page.locator('.dialog-ux')).toContainText('PersonalAccessToken')
  expect(external).toEqual([])
})

test('ИИ-агенты: одноразовый секрет, безопасный конфиг и отзыв', async ({ page, context }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/register')
  await page.getByLabel('Почта', { exact: true }).fill(`${randomUUID()}@example.org`)
  await page.getByLabel('Пароль', { exact: true }).fill(randomUUID())
  await button('Зарегистрироваться').click()
  await page.getByRole('link', { name: 'ИИ-агенты' }).click()
  expect((await page.getByLabel('Название токена').boundingBox())!.height).toBeLessThan(60)
  await page.getByLabel('Название токена').fill('Рабочий клиент')
  await button('Создать токен').click()
  const dialog = page.getByRole('dialog')
  const secret = await dialog.locator('code').innerText()
  expect(/^nb_[\w-]{43}$/.test(secret)).toBe(true)
  await button('Скопировать').click()
  expect(await page.evaluate(async (s) => (await navigator.clipboard.readText()) === s, secret)).toBe(
    true,
  )
  await button('Готово').click()
  const clean = () =>
    page.evaluate(
      (s) =>
        ![
          document.body.innerText,
          location.href,
          JSON.stringify(localStorage),
          JSON.stringify(sessionStorage),
        ].some((x) => x.includes(s)),
      secret,
    )
  expect(await clean()).toBe(true)
  await expect(page.getByText('Рабочий клиент', { exact: true })).toBeVisible()
  const headers = { Authorization: 'Bearer ' + secret }
  expect((await page.request.get('/api/v1/me', { headers })).status()).toBe(200)
  await page.reload()
  await page.setViewportSize({ width: 360, height: 740 })
  for (const name of ['Claude Code', 'Codex CLI']) {
    await button(name).click()
    await expect(page.locator('pre')).toContainText('NEXBOARD_PAT')
    await expect(page.locator('pre')).toContainText(new URL(page.url()).origin + '/mcp')
    await button('Копировать конфигурацию').click()
    expect(
      await page.evaluate(async (s) => {
        const v = await navigator.clipboard.readText()
        return v.includes('NEXBOARD_PAT') && !v.includes(s)
      }, secret),
    ).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  }
  await button('Отозвать').click()
  await button('Отмена').click()
  await button('Отозвать').click()
  await dialog.getByRole('button', { name: 'Отозвать' }).click()
  await expect(page.getByText('Отозван', { exact: true })).toBeVisible()
  expect((await page.request.get('/api/v1/me', { headers })).status()).toBe(401)
  expect(await clean()).toBe(true)
})
