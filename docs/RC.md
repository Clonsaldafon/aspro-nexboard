# NEXBOARD · публичный стенд, 30.12.2026

[Приложение](https://graciously-completed-crossbill.cloudpub.ru) ·
[API](https://graciously-completed-crossbill.cloudpub.ru/api/docs) ·
[Личные токены](https://graciously-completed-crossbill.cloudpub.ru/agents)

Локальный запуск из корня: `docker compose up`, затем `http://localhost:3000`.
Для публичного REST замените origin в [примерах](../README.md#api-и-личные-токены)
на адрес стенда. Для каждого клиента создайте собственный PAT, храните в менеджере
паролей. В [конфигурациях Codex и Claude Code](../README.md#mcp--streamable-http)
задайте URL `https://graciously-completed-crossbill.cloudpub.ru/mcp` и передайте
`NEXBOARD_PAT` через окружение. После проверки отзовите токен в «ИИ-агенты».

## Приёмка за пять минут

1. Войдите под A и B в двух профилях. У обоих три общие доски. Personal Workspace
   у каждого своя. Создайте задачу во «Входящих» и добавьте на доску.
2. Откройте Sprint 04 в обоих окнах. Передвиньте NX-024 в «Проверка».
   Второй клиент увидит перенос, Product Roadmap сохранит «В процессе».
   Изменение описания видно на обеих досках, обсуждения разные. Верните статус.
3. Проверьте список, календарь и Гант на неделе с 28 декабря 2026 года.
   В Engineering Backlog 350 карточек. На отдельной доске пригласите B,
   измените колонку и закройте доступ — B должен потерять доску без перезагрузки.
4. После [скрытого ввода PAT](../README.md#mcp--streamable-http) запустите клиент в том же терминале.
   В Codex выполните `/mcp` → `nexboard: connected (9 tools)`, для Claude Code проверьте
   `claude mcp list` → `Connected`. [Диагностика](../README.md#не-удаётся-подключиться).
   Запросите `search_tasks` для NX-024. После отзыва PAT повторите
   запрос. Проверьте синхронизацию с Android и восстановление после потери сети.

Импорт через HTTPS: 520 уникальных задач, 550 размещений, 434 пары дат, 4 сообщения.
Затем Codex CLI через `app-server` вызвал инструменты поиска, создания, изменения,
размещения и перемещения NX-521. «Приёмка релиза» осталась личной доской A.
После этой проверки — 521 задача, 551 размещение, 5 сообщений. Claude Code:
`mcp list` → `Connected`. Вызовы шли через клиент Codex без платной генерации;
поручение модели Claude и веб-ChatGPT не проверялись.

## Android

Передаваемый отдельно `mobile/NEXBOARD-1.0.2-rc.apk`, versionCode 3, SHA-256:
`9f18403eda445dc15ae0525eff81371f042f2015d8df5cb0ddab628224383c57`.
Сравните `sha256sum` перед установкой. Подпись демонстрационная Android Debug,
не ключ магазина. Сервер уже встроен; Metro, Expo Go и `adb reverse` не нужны.
Для пересборки в чистой копии с [Android SDK и JDK](mobile/README.md):

```bash
cd mobile
npm ci
EXPO_PUBLIC_API_URL=https://graciously-completed-crossbill.cloudpub.ru npm run apk
cp NEXBOARD.apk NEXBOARD-1.0.2-rc.apk
sha256sum NEXBOARD-1.0.2-rc.apk
```

Хеш выше относится к переданному файлу. iOS не собиралась.

## Развёртывание через CloudPub

Это альтернатива [прямому HTTPS на VPS](VPS.md). Нужны Docker с Compose v2.24.4+
(проверено на Compose 5), Bash, Python 3, OpenSSL, flock. В корне исходников
на сборочной машине той же архитектуры:

```bash
docker build -t nexboard-rc-api:c2970e8 backend
docker build -f deploy/Dockerfile -t nexboard-rc-web:c2970e8 .
docker pull postgres:17-alpine
docker tag postgres:17-alpine nexboard-rc-db:17-local
```

`c2970e8` — базовая версия API и веба. Для новой версии используйте новый тег и
экспортируйте `NEXBOARD_RELEASE` для всех команд. Передайте образы на сервер через
`docker save` и `docker load`. Для новой сборки БД задайте `NEXBOARD_PG_TAG=17-local`
в окружении запуска (на действующем стенде сохранён `17-ab20e934`; не меняйте
образ существующей БД без проверки совместимости). На сервере загрузите агент:

```bash
docker pull cloudpub/cloudpub@sha256:2190215bb536692fde133e251f1799dd3788c34ad9f47fe97564d01ebca9fe31
```

На действующем стенде после обновления «ИИ-агентов» в серверной копии
`compose.tunnel.yaml` отдельно закреплён `web.image: nexboard-rc-web:agents-df2e2e85d972`.
Не затирайте этот тег при синхронизации. API остаётся на `c2970e8`. Для отката
верните вебу `nexboard-rc-web:c2970e8` и выполните
`./deploy/nx --profile public up -d --no-deps --wait web`.

Разместите `compose*.yaml`, `deploy/` и `scripts/` в `~/nexboard/release/`.
Только для **нового** стенда, без существующего агента, секретов и базы:

```bash
cd ~/nexboard/release
umask 077
chmod 700 ..
mkdir -m 700 ../secrets ../demo ../backups
set -C
openssl rand -hex 32 > ../secrets/db_password
chmod 444 ../secrets/db_password
echo pending.invalid > ../secrets/host
read -rs -p 'CloudPub token: ' token
printf '%s' "$token" > ../secrets/cloudpub_token
unset token
./deploy/nx up -d --wait web
./deploy/register
```

Сверьте полученный домен с публикацией NEXBOARD → `web:80` в панели. Запишите
только имя без схемы и пути в `../secrets/host` редактором. При неоднозначном
ответе проверьте панель, не создавайте второй агент. Сохраните том
`nexboardrc_cloudpub_state` с конфигурацией и ключом; защищайте его как секрет.
На работающем стенде регистрация и импорт повторно не нужны.

```bash
./deploy/nx --profile public config -q
./deploy/nx --profile public up -d --wait
./deploy/nx --profile public ps -a
curl -fsS "https://$(cat ../secrets/host)/health/ready"
```

`deploy/nx` объединяет три Compose-файла, проект `nexboardrc`. Только Caddy
публикует `127.0.0.1:3000`. TLS завершает CloudPub. В сети edge должны оставаться
только Caddy и агент: Caddy доверяет перезаписанному провайдером X-Real-IP
лишь с этой подсети. При смене сети перезапустите через `up`, сверьте
`TUNNEL_SUBNET` с `docker network inspect nexboardrc_edge`. API работает в один
процесс для SSE. Успешная миграция завершает работу с кодом 0.
Лимиты бесплатного тарифа проверяйте в личном кабинете.

Для первого наполнения пустого стенда `./deploy/demo` создаёт `../secrets/demo`
и `../demo/manifest.json`. Сохраните оба файла приватно. Используется публичный
HTTPS, отдельный контейнер и два временных PAT. Запуск защищён `flock`.
После прерывания отзовите оставшиеся PAT через UI; при возобновлении служебный
PAT с именем «NEXBOARD: служебный импорт demo» отзывается автоматически.
Не используйте это имя для других токенов. [Состав набора](../README.md#демоимпорт-через-api).

## Резервирование и восстановление

Из `~/nexboard/release` запускайте `./deploy/backup`. Архив PostgreSQL в
`../backups` проверяется чтением через `pg_restore`, затем создаётся SHA-256.
В пользовательском `crontab -e` на сервере UTC добавлена одна строка:

```cron
17 1 * * * umask 077; "$HOME/nexboard/release/deploy/backup" >> "$HOME/nexboard/backups/backup.log" 2>&1
```

Проверяйте лог и свободное место. Автоудаления нет. Копии на том же диске
не переживут его отказ: отдельно храните зашифрованные архивы вне сервера,
секреты, манифест и состояние агента. Дамп содержит пользовательские данные.
Проверяйте восстановление только в **новой** базе:

```bash
set -e
f=../backups/nexboard-YYYYMMDDTHHMMSSZ.dump  # подставьте имя
sha256sum -c "$f.sha256"
db="restore_$(date -u +%Y%m%d%H%M%S)"
./deploy/nx exec -T db createdb -U nexboard "$db"
./deploy/nx exec -T db pg_restore -U nexboard --exit-on-error --no-owner --no-acl -d "$db" < "$f"
./deploy/nx exec -T db psql -U nexboard -d "$db" -c 'SELECT count(DISTINCT id) FROM tasks'
```

Для аварийного переключения остановите запись (`./deploy/nx --profile public stop tunnel web api`),
сохраните текущую БД, проверьте схему и количество записей. Из подключения к `postgres`
переименуйте исходную БД в резервную, проверенную — в `nexboard`, только после отключения
клиентов. Учитывайте восстановление старых сессий и PAT: аннулируйте их до публикации.
Запустите совместимую версию через `up` выше. Для отката при совместимой схеме
выберите прежний тег через `NEXBOARD_RELEASE`. Не удаляйте тома.
