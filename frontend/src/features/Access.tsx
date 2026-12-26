import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import { api, useAction, useData, useUser, type Board, type Models } from '../shared/api'
import { Dialog, ErrorText } from '../shared/ui'

export function Access({ board, close }: { board: Board; close: () => void }) {
  const path = `boards/${board.id}/members`
  const members = useData<Models['Member'][]>(path)
  const owner = board.role === 'owner'
  const user = useUser()
  const [email, set] = useState('')
  const [code, added] = useState('')
  const invite = useAction(
    () => api<Models['Member']>(path, 'POST', { email }),
    (m) => {
      added(m.id.slice(0, 8))
      set('')
    },
  )
  const revoke = useAction(
    (id: string) => api(path + '/' + id, 'DELETE'),
    () => added(''),
  )
  return (
    <Dialog title={'Доступ к ' + board.name} close={close} kind="access">
      <p>
        Участники могут создавать и перемещать задачи, править общие поля и убирать карточки с доски.
      </p>
      {owner && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            invite.mutate()
          }}
        >
          <label htmlFor="invite">Почта зарегистрированного пользователя</label>
          <div className="flex flex-wrap gap-2">
            <input
              id="invite"
              type="email"
              placeholder="name@example.com"
              data-focus
              required
              value={email}
              onChange={(e) => set(e.target.value)}
            />
            <button className="primary" disabled={!email || invite.isPending}>
              <UserPlus />
              Добавить
            </button>
          </div>
          <p role="status">
            {code ? `Доступ открыт: ${code}` : 'Доступ откроется сразу. Письмо не отправляется.'}
          </p>
        </form>
      )}
      <ErrorText error={members.error || invite.error || revoke.error} />
      <div>
        {members.data?.map((m) => {
          const me = m.id === user.id
          const name = me ? user.email + ' (вы)' : `Участник ${m.id.slice(0, 8)}`
          return (
            <div className="member" key={m.id}>
              <span className="avatar">{me ? user.email[0].toUpperCase() : m.id[0]}</span>
              <b className="truncate mr-auto" title={name}>
                {name}
              </b>
              {owner && !me ? (
                <button
                  className="neutral danger"
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (confirm(`Закрыть доступ к доске «${board.name}» для ${name}?`))
                      revoke.mutate(m.id)
                  }}
                >
                  Закрыть доступ
                </button>
              ) : (
                <p>{m.role === 'owner' ? 'Владелец' : 'Участник'}</p>
              )}
            </div>
          )
        })}
      </div>
      <footer>
        <button className="neutral" onClick={close}>
          Готово
        </button>
      </footer>
    </Dialog>
  )
}
