# Развёртывание NEXBOARD на VPS

Инструкция для **нового** стенда. Не направляйте production-конфигурацию на локальный
том: пароль и имя проекта отличаются. Команды ниже выполняет администратор VPS
в Bash, кроме явно отмеченных. Публичный выпуск — отдельное согласованное действие.

## 1. Подготовка

- Ubuntu 24.04 LTS, ориентир для демонстрации: 2 vCPU, 4 ГБ RAM, 25 ГБ SSD.
  Поставьте [Docker Engine и Compose plugin](https://docs.docker.com/engine/install/ubuntu/)
  из официального репозитория. Проверьте `docker compose version` (не ниже 2.24.4:
  используется `!override`), `docker info`, `git --version`, `openssl version`.
  Включите запуск Docker при загрузке: `systemctl enable --now docker`.
- Настройте A-запись домена на VPS. AAAA задавайте только при рабочем IPv6.
  В сетевом экране провайдера оставьте TCP 80/443 и SSH с административных адресов.
  Не полагайтесь только на UFW для опубликованных Docker-портов. Не публикуйте
  5432, 8000, 2019. Освободите 80/443 для Caddy. Разрешите исходящие DNS, HTTPS и
  синхронизацию времени. Сначала проверьте DNS извне.
- После разрешения на передачу кода используйте приватный репозиторий либо перенесите
  только релиз без истории и `.local`. На рабочей машине, заменив адрес VPS:

```bash
git archive --format=tar.gz -o /tmp/nexboard-mvp.tar.gz v0.1.0-mvp
scp /tmp/nexboard-mvp.tar.gz admin@your-host:/tmp/
```

На сервере (`sudo -i`):

```bash
set -eu
install -d -m 755 /opt/nexboard/v0.1.0-mvp
tar -xzf /tmp/nexboard-mvp.tar.gz -C /opt/nexboard/v0.1.0-mvp
cd /opt/nexboard/v0.1.0-mvp
install -d -m 700 /etc/nexboard /var/backups/nexboard
umask 077
test ! -e /etc/nexboard/db_password
openssl rand -hex 32 > /etc/nexboard/db_password
chmod 0444 /etc/nexboard/db_password
```

Каталог `/etc/nexboard` доступен только root. Права самого файла позволяют
непривилегированному API (UID 10001) прочитать смонтированный Docker Compose secret.
Не копируйте файл в репозиторий или каталог с общим доступом. Это файловый секрет,
не зашифрованное хранилище. Защитите доступ к Docker-сокету. Не генерируйте пароль
заново при обновлениях: PostgreSQL применяет его при инициализации пустого тома.

## 2. Настройки и запуск

Вместо `board.example.org` укажите действительное доменное имя в нижнем регистре.
Без пути, порта или завершающего слеша. Не используйте `POSTGRES_PASSWORD` в `.env`.

```bash
cat > /etc/nexboard/production.env <<'EOF'
COMPOSE_PROJECT_NAME=nexboardprod
PUBLIC_ORIGIN=https://board.example.org
POSTGRES_DB=nexboard
POSTGRES_USER=nexboard
NEXBOARD_DB_SECRET=/etc/nexboard/db_password
EOF
chmod 600 /etc/nexboard/production.env
nx() {
  docker compose --env-file /etc/nexboard/production.env \
    -f compose.yaml -f compose.production.yaml "$@"
}
nx config -q
nx up -d --build --wait --wait-timeout 180
nx ps -a
nx exec -T api alembic current
nx exec -T web caddy validate --config /etc/caddy/Caddyfile
```

В новой SSH-сессии снова перейдите в каталог релиза и объявите `nx` как выше.
Не задавайте конкурирующие переменные в оболочке. Overlay задаёт `APP_ENV=production`,
передаёт файл пароля БД, миграциям и API, заменяет локальный порт и сохраняет
`/data` и `/config` Caddy в томах. PostgreSQL 17 → `migrate` (код выхода 0)
→ один worker API → Caddy. Не увеличивайте число API-реплик: подписки SSE в памяти
процесса. Проверка готовности API не гарантирует выдачу публичного сертификата.

```bash
origin=$(sed -n 's/^PUBLIC_ORIGIN=//p' /etc/nexboard/production.env)
curl -sSI "http://${origin#https://}/"       # 308 на HTTPS
curl -fsS "$origin/health/ready"            # {"ok":true}
curl -fsS "$origin/api/openapi.json" -o /dev/null
curl -sS -X POST -o /dev/null -w '%{http_code}\n' "$origin/mcp"  # 401
```

Не добавляйте `-k`. При ошибке проверьте DNS, порты и `nx logs --tail 60 web migrate api`.
Не включайте логирование тел, заголовков Authorization, cookie и переменных окружения.
Для автоматических сертификатов нужен доступный домен; не удаляйте том `caddy_data`.

## 3. Демоданные и внешняя приёмка

Запускайте [импорт](../README.md#демоимпорт-через-api) **с рабочей машины** с `PUBLIC_ORIGIN`
публичного стенда и отдельным `DEMO_MANIFEST`. Не передавайте демопароли серверу
через Compose. Сохраните два логина и пароля в менеджере паролей; передайте отдельно
от Git. При чистой БД импорт выполняют **до** ручного создания задач, чтобы получить NX-024.

Проверьте из РФ без VPN на ПК и телефоне вход обоих пользователей в разных профилях,
доступ к общей доске и изоляцию личных досок, перемещение и переименование колонки
без перезагрузки. В `/agents` создайте новый PAT для каждого клиента. Проверьте
`/api/docs`, чтение `/api/v1/me`, поиск и изменение задачи через `/mcp`, отзыв PAT.
Не передавайте секрет в URL или чате. Проверьте повторный вход и сохранность после
планового перезапуска. Включите внешний мониторинг HTTPS `/health/ready` и свободного места.

## 4. Резервирование, обновление, откат

Делайте ежедневные копии и отдельную перед каждым обновлением. Для согласованного
отката на время финальной копии и миграций остановите записи (`nx stop web api`).
Не используйте `down -v`. Команды рассчитаны на имена БД и роли из примера.

```bash
umask 077
backup="/var/backups/nexboard/$(date -u +%Y%m%dT%H%M%SZ).dump"
nx exec -T db pg_dump -U nexboard -d nexboard -Fc > "$backup.part"
nx exec -T db pg_restore -l < "$backup.part" >/dev/null
mv "$backup.part" "$backup"
```

Храните зашифрованную копию вне VPS, доступную только администратору, и отдельно
резервируйте секрет БД. Дамп содержит пользовательские данные и хеши. Проверяйте
восстановление на **новой** БД, не затирая рабочую:

```bash
restore="check_$(date +%s)"
nx exec -T db createdb -U nexboard -T template0 "$restore"
nx exec -T db pg_restore -U nexboard -d "$restore" --no-owner \
  --exit-on-error --single-transaction < "$backup"
nx exec -T db psql -U nexboard -d "$restore" -c \
  'select version_num,(select count(*) from tasks),(select count(*) from task_placements) from alembic_version'
```

Сохраните предыдущий каталог релиза. Распакуйте новую версию в соседний каталог,
соберите `nx build`, проверьте `nx config -q`. После остановки записей и копии
выполните `nx up -d --build --wait` из нового каталога с тем же именем проекта;
сверьте `alembic current`, готовность, данные и обе сессии. При несовместимой
миграции не запускайте старый код на новой схеме. Остановите проект **без удаления
томов**, создайте отдельный проект с новым именем и отдельным томом, поднимите только
`db`, восстановите проверенный дорелизный дамп в пустую `nexboard` и запустите
предыдущий релиз. Не допускайте параллельной записи в две копии. При откате учтите
потерю записей после копии и возможное восстановление ранее отозванных сессий/PAT.
