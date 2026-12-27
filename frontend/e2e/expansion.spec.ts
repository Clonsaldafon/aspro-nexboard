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

test('Календарь: сетка, переполнение, перенос, задачи без срока и синхронизация', async ({
  page,
  browser,
}) => {
  const peer = await browser.newPage()
  const { path, first, add } = await setup(page, peer)
  for (let i = 1; i <= 4; i++) await add(`Согласование ${i}`, '2027-01-18')
  await page.goto('/' + path + '?view=calendar&month=2027-01')
  await peer.goto('/' + path + '?view=calendar&month=2027-01')
  const grid = page.locator('.monthDay')
  await expect(grid.first()).toHaveAttribute('data-date', '2026-12-28')
  await expect(grid.last()).toHaveAttribute('data-date', '2027-01-31')
  await button(page, 'Следующий месяц').click()
  await expect(grid).toHaveCount(28)
  await button(page, 'Предыдущий месяц').click()
  await page.getByRole('button', { name: /Ещё 3/ }).click()
  await expect(page.getByRole('dialog').locator('.agendaRow')).toHaveCount(5)
  await page.getByRole('dialog').getByText('Проверить макеты', { exact: true }).click()
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Проверить макеты')
  await button(page, 'Закрыть').click()
  const day = (p: Page, n: string) => p.locator(`[data-date="2027-01-${n}"]`)
  await day(page, '18').getByText('Проверить макеты').dragTo(day(page, '20'))
  await expect(day(peer, '20')).toContainText('Проверить макеты', { timeout: 2000 })
  await button(page, 'Без срока (1)').click()
  await page.getByRole('dialog').getByLabel('Назначить срок: Аудит форм').click()
  await page.getByLabel('Новый срок').fill('2027-01-20')
  await button(page, 'Сохранить срок').click()
  await expect(day(peer, '20')).toContainText('Аудит форм', { timeout: 2000 })
  await page.setViewportSize({ width: 360, height: 740 })
  await day(page, '20').locator('.dayNumber').click()
  await expect(page.locator('.agendaRow')).toHaveCount(2)
  await page.getByLabel('Изменить срок: Проверить макеты').click()
  await button(page, 'Снять срок').click()
  await expect(day(peer, '20')).not.toContainText('Проверить макеты', { timeout: 2000 })
  expect((await (await page.request.get('/api/v1/tasks/' + first.id)).json()).due_date).toBeNull()
  await button(page, 'Сегодня').click()
  await expect(page.locator('[aria-current=date]')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await peer.close()
})

test('Обсуждения: отдельные ветки, автор, изменение и удаление в двух сессиях', async ({
  page,
  browser,
}) => {
  const peer = await browser.newPage()
  const { first, owner } = await setup(page, peer)
  const hidden = await post(page, 'boards', { name: 'Личные планы' })
  await post(page, `boards/${hidden.id}/placements`, {
    task_id: first.id,
    column_id: hidden.columns[0].id,
    layout_version: 1,
  })
  for (const p of [page, peer]) await p.getByText('Проверить макеты', { exact: true }).click()
  await page.getByLabel('Доска обсуждения').selectOption({ label: 'Личные планы' })
  await page.getByLabel('Новый комментарий').fill('Личная заметка')
  await button(page, 'Отправить').click()
  await expect(page.getByText('Личная заметка')).toBeVisible()
  await page.getByLabel('Доска обсуждения').selectOption({ label: 'Редакция' })
  await expect(page.getByText('Личная заметка')).toHaveCount(0)
  await page.getByLabel('Новый комментарий').fill('Текст <b>без HTML</b>')
  await button(page, 'Отправить').click()
  const comments = peer.locator('.discussion')
  await expect(comments).toContainText('Текст <b>без HTML</b>', { timeout: 2000 })
  await expect(comments).toContainText(owner.email)
  await expect(comments).not.toContainText('Личная заметка')
  await expect(comments).not.toContainText('Личные планы')
  await expect(button(peer, 'Изменить комментарий')).toHaveCount(0)
  await expect(peer.getByLabel('Комментариев: 1')).toHaveCount(1)
  await button(page, 'Изменить комментарий').click()
  await page.getByLabel('Текст комментария').fill('Исправлено')
  await button(page, 'Сохранить комментарий').click()
  await expect(comments).toContainText('Исправлено', { timeout: 2000 })
  page.once('dialog', (d) => d.accept())
  await button(page, 'Удалить комментарий').click()
  await expect(comments).not.toContainText('Исправлено', { timeout: 2000 })
  await expect(peer.getByLabel('Комментариев: 1')).toHaveCount(0)
  await page.getByLabel('Доска обсуждения').selectOption({ label: 'Личные планы' })
  await expect(page.getByText('Личная заметка')).toBeVisible()
  await peer.close()
})

test('Отзыв доступа очищает обсуждение даже при доступе к той же задаче на другой доске', async ({
  page,
  browser,
}) => {
  const peer = await browser.newPage()
  const { first, path, member, owner } = await setup(page, peer)
  const second = await post(page, 'boards', { name: 'Общий план' })
  await post(page, `boards/${second.id}/members`, { email: member.email })
  await post(page, `boards/${second.id}/placements`, {
    task_id: first.id,
    column_id: second.columns[0].id,
    layout_version: 1,
  })
  await peer.setViewportSize({ width: 390, height: 844 })
  await peer.goto(`/boards/${second.id}?view=list`)
  await peer.locator('.rowTitle').click()
  await peer.getByLabel('Доска обсуждения').selectOption({ label: 'Редакция' })
  await peer.getByLabel('Новый комментарий').fill('Сообщение с телефона')
  await button(peer, 'Отправить').click()
  await expect(peer.getByText('Сообщение с телефона')).toBeVisible()
  await page.getByText('Проверить макеты', { exact: true }).click()
  await page.getByLabel('Новый комментарий').fill('Закрытое обсуждение')
  await button(page, 'Отправить').click()
  await expect(peer.locator('.discussion')).toContainText(owner.email)
  const revoked = await page.request.delete(`/api/v1/${path}/members/${member.id}`, {
    headers: { Origin: new URL(page.url()).origin, 'X-Nexboard': '1' },
  })
  expect(revoked.status()).toBe(204)
  await expect(peer.getByText('Закрытое обсуждение')).toHaveCount(0, { timeout: 2000 })
  await expect(peer.getByLabel('Название задачи', { exact: true })).toHaveValue('Проверить макеты')
  await expect(peer.locator('.discussion')).not.toContainText(owner.email)
  await expect(peer.locator('.discussion')).not.toContainText('Редакция')
  await expect(peer.getByText('Сообщение с телефона')).toHaveCount(0)
  await peer.close()
})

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
