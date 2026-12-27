import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function post(page: Page, path: string, data: unknown) {
  const res = await page.request.post('/api/v1/' + path, {
    headers: { Origin: new URL(page.url()).origin, 'X-Nexboard': '1' },
    data,
  })
  expect(res.status()).toBe(201)
  return res.json()
}
async function setup(page: Page, peer: Page) {
  await Promise.all([page.goto('/register'), peer.goto('/register')])
  const account = (p: Page) =>
    post(p, 'auth/register', { email: randomUUID() + '@example.org', password: randomUUID() })
  const owner = await account(page)
  const member = await account(peer)
  const board = await post(page, 'boards', { name: 'Редакция' })
  const path = 'boards/' + board.id
  await post(page, path + '/members', { email: member.email })
  const add = (title: string, due_date?: string) =>
    post(page, 'tasks', {
      title,
      due_date,
      placement: { board_id: board.id, column_id: board.columns[0].id },
    })
  const first = await add('Проверить макеты', '2027-01-18')
  await add('Аудит форм')
  await Promise.all([page.goto('/' + path), peer.goto('/' + path)])
  await expect(peer.getByText('На связи', { exact: true })).toBeVisible()
  return { board, owner, member, path, first, add }
}

test('Список: сортировка, поиск, быстрые изменения, панель и SSE', async ({ page, browser }) => {
  const peer = await browser.newPage()
  const { first } = await setup(page, peer)
  await button(page, 'Список').click()
  const titles = page.locator('.rowTitle')
  await expect(titles).toHaveText(['Проверить макеты', 'Аудит форм'])
  await button(page, 'Задача').click()
  await expect(titles).toHaveText(['Аудит форм', 'Проверить макеты'])
  await page.getByLabel('Найти на доске').fill(first.key)
  await expect(titles).toHaveCount(1)
  await page.getByLabel('Приоритет ' + first.key).selectOption('high')
  await expect(peer.locator('.tile').filter({ hasText: first.key }).getByLabel('Высокий')).toBeVisible({
    timeout: 2000,
  })
  await page.getByLabel('Статус ' + first.key).selectOption({ label: 'В работе' })
  await expect(peer.getByRole('region', { name: 'В работе' }).getByText('Проверить макеты')).toBeVisible(
    { timeout: 2000 },
  )
  await titles.click()
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Проверить макеты')
  await button(page, 'Закрыть').click()
  await expect(titles).toHaveCount(1)
  await page.reload()
  await expect(titles).toHaveCount(2)
  await page.setViewportSize({ width: 360, height: 740 })
  await expect(page.getByLabel('Статус ' + first.key)).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await peer.close()
})
