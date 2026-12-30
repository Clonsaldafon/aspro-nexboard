import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, KeyRound, Plug, Plus } from 'lucide-react'
import { api, useAction, useData, type Models } from '../shared/api'
import { Dialog, ErrorText } from '../shared/ui'
import './agents.css'

function CopyButton({ value, label }: { value: string; label: string }) {
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3500)
    return () => clearTimeout(timer)
  }, [message])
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
        Полный токен виден только при создании. Сохраните его в менеджере паролей. Токен действует
        30 дней. Клиент сможет от вашего имени читать и изменять доступные задачи, в том числе
        общие, и удалять ваши задачи через API.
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
          placeholder="Название токена"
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
            Секрет виден только сейчас. Сохраните его в менеджере паролей. Если потеряете токен,
            отзовите его и создайте новый.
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
    launch: 'codex',
    check: '/mcp',
    config: `[mcp_servers.nexboard]
url = "${endpoint}"
bearer_token_env_var = "NEXBOARD_PAT"`,
  },
  'Claude Code': {
    path: '.mcp.json',
    launch: 'claude',
    check: 'claude mcp list',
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

const shells = {
  Bash: {
    input: `read -rs -p 'NEXBOARD_PAT: ' NEXBOARD_PAT && export NEXBOARD_PAT; echo`,
    check: `if [ -n "$NEXBOARD_PAT" ]; then echo 'Задана'; else echo 'Не задана'; fi`,
  },
  Zsh: {
    input: `read -rs 'NEXBOARD_PAT?NEXBOARD_PAT: ' && export NEXBOARD_PAT; echo`,
    check: `if [ -n "$NEXBOARD_PAT" ]; then echo 'Задана'; else echo 'Не задана'; fi`,
  },
  PowerShell: {
    input: `$env:NEXBOARD_PAT = [System.Net.NetworkCredential]::new('', (Read-Host 'NEXBOARD_PAT' -AsSecureString)).Password`,
    check: `if ($env:NEXBOARD_PAT) { 'Задана' } else { 'Не задана' }`,
  },
}

function Command({ text, label }: { text: string; label: string }) {
  return (
    <div className="mcpCommand">
      <code>{text}</code>
      <CopyButton key={text} value={text} label={label} />
    </div>
  )
}

export function Agents() {
  const [client, setClient] = useState<keyof typeof clients>('Codex CLI')
  const [shell, setShell] = useState<keyof typeof shells>('Bash')
  const { config, launch, check, path } = clients[client]
  const codex = client === 'Codex CLI'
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
          <section className="mcpGuide">
            <h2>
              <Plug />
              Подключение по MCP
            </h2>
            <p>
              Создайте токен выше и выберите установленный клиент. MCP даст ему доступ к вашим
              задачам.
            </p>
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
                <strong>Настройте {client}</strong>
                <p>
                  {codex
                    ? 'Откройте или создайте файл '
                    : 'В корне доверенного проекта откройте или создайте файл '}
                  <code>{path}</code>.{' '}
                  {codex
                    ? 'Знак ~ означает вашу домашнюю папку. Добавьте блок в конец файла или замените прежний блок nexboard.'
                    : 'Для нового файла скопируйте весь JSON. Если уже есть mcpServers, добавьте в него только запись nexboard.'}{' '}
                  Сохраните файл. Оставьте ссылку на переменную как есть, без значения токена.
                </p>
                <pre>
                  <code>{config}</code>
                </pre>
                <CopyButton key={client} label="Копировать конфигурацию" value={config} />
              </li>
              <li>
                <strong>Введите токен в терминале</strong>
                <p>
                  Откройте терминал в папке проекта. Выберите свою оболочку и выполните команду.
                  Когда появится запрос NEXBOARD_PAT, вставьте токен из менеджера паролей и нажмите
                  Enter. Ввод скрыт. Не вставляйте токен в саму команду, чат или файл.
                </p>
                <div className="clientSwitch" role="group" aria-label="Оболочка">
                  {Object.keys(shells).map((key) => (
                    <button
                      key={key}
                      aria-pressed={shell === key}
                      onClick={() => setShell(key as keyof typeof shells)}
                    >
                      {key}
                    </button>
                  ))}
                </div>
                <Command text={shells[shell].input} label="Копировать команду ввода" />
                <p>
                  Запускайте клиент из этого же терминала. В новой сессии переменную нужно задать
                  заново.
                </p>
              </li>
              <li>
                <strong>Запустите клиент и проверьте связь</strong>
                <Command text={launch} label="Копировать запуск" />
                <p>
                  {codex
                    ? 'Внутри Codex введите команду:'
                    : 'Разрешите сервер nexboard в Claude Code. Выйдите из клиента и в том же терминале выполните:'}
                </p>
                <Command text={check} label="Копировать проверку" />
                <p className="mcpExpected">
                  Ожидаемый результат:{' '}
                  <code>{codex ? 'nexboard: connected (9 tools)' : 'Connected'}</code>
                  {!codex && ' у сервера nexboard. Снова запустите claude в этом терминале.'}
                </p>
              </li>
              <li>
                <strong>Отправьте первый запрос в чат клиента</strong>
                <Command
                  text="Покажи названия доступных мне досок в NEXBOARD. Ничего не изменяй."
                  label="Копировать запрос"
                />
              </li>
            </ol>
            <details>
              <summary>Не удаётся подключиться?</summary>
              <p>Выйдите из клиента. В том же терминале проверьте переменную без вывода токена:</p>
              <Command text={shells[shell].check} label="Копировать проверку переменной" />
              <p>
                Если видите «Не задана», повторите шаг 2. В «Личных токенах» проверьте статус
                «Активен» и дату окончания. Вместо отозванного или истёкшего токена создайте новый и
                повторите ввод.
              </p>
              {codex ? (
                <>
                  <p>
                    Фоновый сервер Codex, запущенный до ввода токена, мог не получить переменную.
                    Проверьте, доступна ли команда в вашей версии:
                  </p>
                  <Command
                    text="codex app-server daemon restart --help"
                    label="Копировать справку"
                  />
                  <p>
                    Если открылась справка по перезапуску, выполните команду ниже в том же
                    терминале.{' '}
                    <strong>
                      Перезапуск может прервать активные задачи. Дождитесь их завершения.
                    </strong>
                  </p>
                  <Command text="codex app-server daemon restart" label="Копировать перезапуск" />
                </>
              ) : (
                <p>
                  Убедитесь, что терминал открыт в папке с .mcp.json и сервер nexboard разрешён в
                  проекте.
                </p>
              )}
              <p>
                Повторно запустите {client} из этого же терминала и повторите проверку из шага 3.
              </p>
            </details>
          </section>
        </div>
      </div>
    </>
  )
}
