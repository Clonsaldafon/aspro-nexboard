import { useState } from 'react'
import { Check, Copy, ExternalLink, KeyRound, Plug, Plus } from 'lucide-react'
import { api, useAction, useData, type Models } from '../shared/api'
import { Dialog, ErrorText } from '../shared/ui'
import './agents.css'

function CopyButton({ value, label }: { value: string; label: string }) {
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setMessage('Скопировано')
    } catch {
      setMessage('Выделите и скопируйте текст вручную')
    }
  }
  return (
    <div className="copyAction">
      <button className="neutral" onClick={copy}>
        {message === 'Скопировано' ? <Check /> : <Copy />}
        {label}
      </button>
      <small role="status">{message}</small>
    </div>
  )
}

function Tokens() {
  const tokens = useData<Models['Token'][]>('tokens')
  const [name, setName] = useState('')
  const [secret, setSecret] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Error>()
  const [target, setTarget] = useState<Models['Token']>()
  const revoke = useAction(
    (id: string) => api(`tokens/${id}`, 'DELETE'),
    () => setTarget(undefined),
  )
  async function issue() {
    if (!name.trim() || pending) return
    setPending(true)
    setError(undefined)
    try {
      // The one-time response must never enter the query or mutation cache.
      const result = await api<Models['IssuedToken']>('tokens', 'POST', { name })
      setSecret(result.secret)
      setName('')
    } catch (e) {
      setError(e as Error)
    } finally {
      setPending(false)
      void tokens.refetch()
    }
  }
  return (
    <section>
      <h2>
        <KeyRound />
        Личные токены
      </h2>
      <p>
        Токен действует 30 дней. Клиент сможет от вашего имени читать и изменять доступные задачи, в том
        числе общие, и удалять ваши задачи через API.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void issue()
        }}
      >
        <input
          aria-label="Название токена"
          autoComplete="off"
          placeholder="Название токена, например Codex на ноутбуке"
          maxLength={100}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="primary" disabled={!name.trim() || pending}>
          <Plus />
          Создать токен
        </button>
      </form>
      <ErrorText error={error || tokens.error} />
      {tokens.data?.map((token) => {
        const active = !token.revoked_at && Date.parse(token.expires_at) > Date.now()
        return (
          <div key={token.id} className="tokenRow">
            <div>
              <strong>{token.name}</strong>
              <small>
                <code>{token.prefix}…</code> · {token.revoked_at ? 'Отозван' : 'До'}{' '}
                {new Date(token.revoked_at || token.expires_at).toLocaleDateString('ru-RU')}
              </small>
            </div>
            <span className={active ? 'liveToken' : ''}>
              {token.revoked_at ? 'Отозван' : active ? 'Активен' : 'Истёк'}
            </span>
            {active && (
              <button
                className="danger"
                onClick={() => {
                  revoke.reset()
                  setTarget(token)
                }}
              >
                Отозвать
              </button>
            )}
          </div>
        )
      })}
      {secret && (
        <Dialog title="Сохраните токен" close={() => setSecret('')}>
          <p>
            Секрет виден только сейчас. Сохраните его в менеджере паролей. Если потеряете токен, отзовите
            его и создайте новый.
          </p>
          <code className="pat">{secret}</code>
          <CopyButton label="Скопировать" value={secret} />
          <footer>
            <button className="primary" onClick={() => setSecret('')}>
              Готово
            </button>
          </footer>
        </Dialog>
      )}
      {target && (
        <Dialog title="Отозвать токен?" close={() => setTarget(undefined)}>
          <p>Клиенты с токеном «{target.name}» потеряют доступ. Восстановить этот токен нельзя.</p>
          <ErrorText error={revoke.error} />
          <footer>
            <button onClick={() => setTarget(undefined)}>Отмена</button>
            <button
              className="primary"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate(target.id)}
            >
              Отозвать
            </button>
          </footer>
        </Dialog>
      )}
    </section>
  )
}

const endpoint = window.location.origin + '/mcp'
const clients = {
  'Codex CLI': {
    path: '~/.codex/config.toml',
    command: 'codex mcp list',
    config: `[mcp_servers.nexboard]
url = "${endpoint}"
bearer_token_env_var = "NEXBOARD_PAT"`,
  },
  'Claude Code': {
    path: '.mcp.json проекта',
    command: 'claude mcp list',
    config: JSON.stringify(
      {
        mcpServers: {
          nexboard: {
            type: 'http',
            url: endpoint,
            headers: { Authorization: 'Bearer ${NEXBOARD_PAT}' },
          },
        },
      },
      null,
      2,
    ),
  },
}

export function Agents() {
  const [client, setClient] = useState<keyof typeof clients>('Codex CLI')
  const { config, command, path } = clients[client]
  return (
    <>
      <header>
        <h1>ИИ-агенты</h1>
        <a className="apiDocs" href="/api/docs" target="_blank" rel="noreferrer">
          REST API <ExternalLink />
        </a>
      </header>
      <div className="agentsScroll">
        <div className="agents">
          <Tokens />
          <section>
            <h2>
              <Plug />
              Подключение по MCP
            </h2>
            <div className="clientSwitch" role="group" aria-label="Клиент">
              {Object.keys(clients).map((key) => (
                <button
                  key={key}
                  aria-pressed={client === key}
                  onClick={() => setClient(key as keyof typeof clients)}
                >
                  {key}
                </button>
              ))}
            </div>
            <ol>
              <li>
                Задайте секрет в переменной окружения <code>NEXBOARD_PAT</code> до запуска клиента. Не
                вставляйте его в чат или файл конфигурации.
              </li>
              <li>
                Добавьте настройки в <code>{path}</code>.
                <pre>
                  <code>{config}</code>
                </pre>
                <CopyButton key={client} label="Копировать конфигурацию" value={config} />
              </li>
              <li>
                Перезапустите клиент и выполните <code>{command}</code>. Статус токена не подтверждает
                подключение.
              </li>
              <li>
                Попросите клиента: «Найди NX-024 и покажи, в каких колонках она находится». Для своей
                доски подставьте ключ существующей задачи.
              </li>
            </ol>
          </section>
        </div>
      </div>
    </>
  )
}
