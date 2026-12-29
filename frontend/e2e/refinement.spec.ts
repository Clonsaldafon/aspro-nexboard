import { test, expect, type Page, type Locator } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const headers = { 'X-Nexboard': '1' }
async function post(page: Page, path: string, data: unknown, version?: number) {
  const res = await page.request.post('/api/v1/' + path, {
    headers: {
      ...headers,
      Origin: new URL(page.url()).origin,
      ...(version ? { 'If-Match': `"${version}"` } : {}),
    },
    data,
  })
  expect(res.status()).toBe(201)
  return res.json()
}
async function account(page: Page) {
  await page.goto('/register')
  return post(page, 'auth/register', { email: `${randomUUID()}@example.org`, password: randomUUID() })
}
async function setup(page: Page) {
  const owner = await account(page)
  const board = await post(page, 'boards', { name: 'Разработка' })
  return { owner, board, path: `boards/${board.id}` }
}
async function task(
  page: Page,
  board: { id: string; columns: { id: string }[] },
  title: string,
  index = 0,
) {
  return post(page, 'tasks', {
    title,
    placement: { board_id: board.id, column_id: board.columns[index].id },
  })
}
const lanes = (page: Page) => page.locator('.columnHeader h3')
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

test('SSE: непрерывные записи не откладывают синхронизацию до конца серии', async ({
  page,
  browser,
}) => {
  const { board, path } = await setup(page)
  const peer = await browser.newPage()
  await post(page, path + '/members', { email: (await account(peer)).email })
  await peer.goto('/' + path)
  await expect(peer.getByText('На связи', { exact: true })).toBeVisible()
  await expect(lanes(peer)).toHaveCount(3)
  await task(page, board, 'Начало серии')
  const write = async () => {
    for (let i = 1; i <= 35; i++) {
      await new Promise((resolve) => setTimeout(resolve, 40))
      await task(page, board, `Серия ${i}`)
    }
  }
  await Promise.all([write(), expect(peer.getByText('Начало серии')).toBeVisible({ timeout: 1100 })])
  await expect(peer.locator('.tile')).toHaveCount(36, { timeout: 2000 })
  await peer.close()
})

// Destructive to connections: only run against the disposable gate project.
if (process.env.NEXBOARD_RESTART_TEST === '1') {
  test('SSE: перезапуск API, пропущенная запись и дальнейшая синхронизация', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(50000)
    expect(baseURL).toBe('http://localhost:13009')
    expect(process.env.COMPOSE_PROJECT_NAME).toBe('nxgate1')
    const compose = (...args: string[]) =>
      promisify(execFile)('docker', [
        'compose',
        '--env-file',
        '/dev/null',
        '-p',
        'nxgate1',
        '-f',
        '../compose.yaml',
        ...args,
      ])
    expect((await compose('port', 'web', '80')).stdout.trim()).toBe('127.0.0.1:13009')
    const { board, path } = await setup(page)
    const peer = await browser.newPage()
    const member = await account(peer)
    await post(page, path + '/members', { email: member.email })
    await task(page, board, 'До перерыва')
    await peer.goto('/' + path)
    await expect(peer.getByText('На связи', { exact: true })).toBeVisible()
    await expect(peer.getByText('До перерыва')).toBeVisible()
    let navigations = 0
    peer.on('framenavigated', (frame) => {
      if (frame === peer.mainFrame()) navigations++
    })
    let resume!: () => void
    const released = new Promise<void>((resolve) => {
      resume = resolve
    })
    let failed = false
    peer.on('response', (resp) => {
      if (resp.url().endsWith('/events') && resp.status() === 502) failed = true
    })
    await peer.route('**/api/v1/events', async (route) => {
      if (failed) await released
      await route.continue()
    })
    try {
      await compose('stop', '-t', '1', 'api')
      await expect.poll(() => failed, { timeout: 8500 }).toBe(true)
    } finally {
      await compose('start', '--wait', 'api')
    }
    try {
      await task(page, board, 'Пропущено', 1)
      await expect(peer.getByText('Пропущено')).toHaveCount(0)
    } finally {
      resume()
    }
    await expect(peer.getByText('На связи', { exact: true })).toBeVisible({ timeout: 12000 })
    await expect(region(peer, 'В работе').getByText('Пропущено')).toBeVisible({ timeout: 2000 })
    await expect(peer.getByText('До перерыва')).toBeVisible()
    const snapshot = await (await page.request.get('/api/v1/' + path)).json()
    const result = await page.request.patch(`/api/v1/${path}/columns/${board.columns[1].id}`, {
      headers: { ...headers, Origin: baseURL!, 'If-Match': `"${snapshot.layout_version}"` },
      data: { name: 'Работа после перезапуска' },
    })
    expect(result.status()).toBe(200)
    await expect(region(peer, 'Работа после перезапуска').getByText('Пропущено')).toBeVisible({
      timeout: 2000,
    })
    expect(navigations).toBe(0)
    await peer.close()
  })
}
async function drag(page: Page, from: Locator, to: Locator, ratio = 0.5) {
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + 12, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * ratio, { steps: 18 })
}

test('Колонки: добавление, перенос, SSE, оттенок и меню владельца', async ({ page, browser }) => {
  const { board, owner, path } = await setup(page)
  const other = await browser.newPage()
  const peer = await account(other)
  await page.goto('/' + path)
  const link = page.getByRole('link', { name: board.name, exact: true })
  await expect(link).toHaveAccessibleDescription('Личная доска')
  await button(page, 'Доступ').click()
  await page.getByLabel('Почта зарегистрированного пользователя').fill(peer.email)
  await button(page, 'Добавить').click()
  await expect(page.locator('.memberEmail')).toHaveText([`${owner.email} (вы)`, peer.email])
  await button(page, 'Готово').click()
  await expect(link).toHaveAccessibleDescription('Общая доска')
  await other.goto('/' + path)
  await expect(lanes(other)).toHaveCount(3)
  await expect(button(other, 'Добавить колонку')).toHaveCount(0)
  await expect(other.locator('.columnGrip')).toHaveCount(0)
  await button(page, 'Добавить колонку').click()
  await page.getByLabel('Название колонки').fill('Архив')
  await button(page, 'Добавить').click()
  await expect(lanes(other)).toHaveCount(4, { timeout: 2000 })
  await expect(button(page, 'Добавить колонку')).toBeInViewport({ ratio: 0.99 })
  const first = region(page, 'К выполнению')
  const color = await first.locator('.tab').evaluate((el) => getComputedStyle(el).backgroundColor)
  await drag(page, first.locator('h3'), region(page, 'Архив').locator('h3'))
  await expect(region(page, 'Архив')).toHaveClass(/insertAfter/)
  await page.mouse.up()
  const order = ['В работе', 'Готово', 'Архив', 'К выполнению']
  await expect(lanes(other)).toHaveText(order, { timeout: 2000 })
  await page.reload()
  await expect(lanes(page)).toHaveText(order)
  await expect(first.locator('.tab')).toHaveCSS('background-color', color)
  await expect(first.locator('.tab')).toHaveText('04')
  await drag(page, first.locator('.tab'), region(page, 'В работе').locator('h3'))
  await expect(region(page, 'В работе')).toHaveClass(/insertBefore/)
  await page.mouse.up()
  await expect(lanes(other).first()).toHaveText('К выполнению', { timeout: 2000 })
  await button(page, 'Меню колонки: К выполнению').click()
  await button(page, 'Сдвинуть вправо').click()
  await expect(lanes(other).nth(1)).toHaveText('К выполнению', { timeout: 2000 })
  await other.close()
})

test('Карточки: позиция над и под соседней, пустая колонка, индикатор только для доступных досок', async ({
  page,
  browser,
}) => {
  const { board, path } = await setup(page)
  const hidden = await post(page, 'boards', { name: 'Личная' })
  const first = await task(page, board, 'Переносимая')
  await task(page, board, 'Верхняя', 1)
  await task(page, board, 'Нижняя', 1)
  await post(page, `boards/${hidden.id}/placements`, {
    task_id: first.id,
    column_id: hidden.columns[0].id,
    layout_version: 1,
  })
  const other = await browser.newPage()
  const peer = await account(other)
  await post(page, path + '/members', { email: peer.email })
  await Promise.all([page.goto('/' + path), other.goto('/' + path)])
  await expect(page.getByLabel('Доступных досок: 2')).toBeVisible()
  await expect(other.getByText('Переносимая')).toBeVisible()
  await expect(other.getByLabel(/Доступных досок/)).toHaveCount(0)
  const source = page.locator('.tile').filter({ hasText: 'Переносимая' })
  const lane = region(page, 'В работе')
  await drag(page, source, lane.locator('.tile').first(), 0.8)
  await expect(lane).toHaveClass(/dropTarget/)
  await expect(lane.locator('.marked')).toContainText('Нижняя')
  await page.mouse.up()
  await expect(region(other, 'В работе').locator('.cardTitle')).toHaveText([
    'Верхняя',
    'Переносимая',
    'Нижняя',
  ])
  await drag(page, source, lane.locator('.tile').first(), 0.15)
  await page.mouse.up()
  await expect(region(other, 'В работе').locator('.cardTitle')).toHaveText([
    'Переносимая',
    'Верхняя',
    'Нижняя',
  ])
  const empty = region(page, 'Готово')
  await drag(page, source, empty.locator('.empty'))
  await expect(empty).toHaveClass(/dropTarget/)
  await expect(empty.locator('.marked')).toHaveCount(1)
  await page.mouse.up()
  await expect(region(other, 'Готово').locator('.cardTitle')).toHaveText('Переносимая')
  await page.reload()
  await expect(empty.locator('.cardTitle')).toHaveText('Переносимая')
  await drag(page, source, region(page, 'К выполнению').locator('.empty'))
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.dropTarget')).toHaveCount(0)
  await expect(empty.locator('.cardTitle')).toHaveText('Переносимая')
  await other.close()
})

test('Браузер получает иконку NEXBOARD, а не HTML оболочки', async ({ page }) => {
  await page.goto('/login')
  const icon = page.locator('link[rel="icon"]')
  await expect(icon).toHaveAttribute('href', '/favicon.png')
  const response = await page.request.get('/favicon.png')
  expect(response.headers()['content-type']).toBe('image/png')
})

test('Входящие: на узком экране создание остаётся у правого края и фокусирует поле', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await account(page)
  await page.goto('/inbox')
  const add = button(page, 'Новая задача')
  await expect(add).toBeVisible()
  const box = (await add.boundingBox())!
  expect(320 - box.x - box.width).toBeLessThanOrEqual(16)
  await add.click()
  await expect(page.getByRole('textbox', { name: 'Название задачи' })).toBeFocused()
})

for (const width of [360, 390, 430, 768, 1024]) {
  test(`Сенсорный экран ${width}: прокрутка, добавление и перенос через меню`, async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, viewport: { width, height: 768 } })
    const page = await context.newPage()
    const { board, path } = await setup(page)
    await post(page, path + '/columns', { name: 'Длинное название колонки для проверки доступности' }, 1)
    for (let i = 1; i <= 9; i++) await task(page, board, `Карточка ${i}`)
    await page.goto('/' + path)
    const rail = page.locator('.kanban')
    const first = page.locator('section').first()
    const stack = first.locator('.stack')
    await expect(stack.locator('.tile')).toHaveCount(9)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const add = button(page, 'Добавить колонку')
    await expect(rail).toHaveCSS('scroll-snap-type', /x/)
    for (const control of [
      first.locator('.columnHeader button').first(),
      first.locator('.more').first(),
      first.locator('.tile .more').first(),
      add,
    ]) {
      const rect = await control.boundingBox()
      expect(Math.min(rect!.height, rect!.width)).toBeGreaterThanOrEqual(44)
    }
    await stack.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect(stack.getByText('Карточка 9')).toBeInViewport()
    await expect(first.locator('.columnHeader')).toBeInViewport()
    await rail.evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    await expect(add).toBeInViewport({ ratio: 0.98 })
    await add.tap()
    await page.getByRole('textbox', { name: 'Название колонки', exact: true }).fill('Приёмка')
    await button(page, 'Добавить').tap()
    await expect(region(page, 'Приёмка')).toBeAttached()
    await rail.evaluate((el) => {
      el.scrollLeft = 0
    })
    await stack.locator('.tile').last().locator('.more').tap()
    await button(page, 'Переместить').tap()
    await expect(button(page, 'Переместить в конец колонки')).toBeDisabled({ timeout: 800 })
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Приёмка/ })
      .tap()
    await button(page, 'Переместить в конец колонки').tap()
    const moved = region(page, 'Приёмка').getByText('Карточка 9')
    await expect(moved).toBeInViewport({ ratio: 0.95 })
    await moved.tap()
    await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Карточка 9')
    await expect(button(page, 'Закрыть')).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await context.close()
  })
}
