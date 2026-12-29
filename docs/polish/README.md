# NEXBOARD 1.0.1 · Ручная приёмка

[Интерактивная галерея](index.html) открывается локально в браузере без сервера.

29 декабря 2026 года. Android 15, эмулятор API 35, release APK. Слева — установленная
1.0.0, справа — обновление через `adb install -r`. Один тестовый аккаунт, одни и те
же задачи. В обсуждении справа добавлено сообщение из браузера. Все данные синтетические.

## До и после

| Экран | До | После |
|---|---|---|
| Вход | ![Вход до](before/login.png) | ![Вход после](after/login.png) |
| Доски | ![Доски до](before/boards.png) | ![Доски после](after/boards.png) |
| Входящие | ![Входящие до](before/inbox.png) | ![Входящие после](after/inbox.png) |
| Канбан | ![Канбан до](before/kanban.png) | ![Канбан после](after/kanban.png) |
| Список | ![Список до](before/list.png) | ![Список после](after/list.png) |
| Задача на двух досках | ![Карточка до](before/detail.png) | ![Карточка после](after/detail.png) |
| Обсуждение | ![Комментарии до](before/comments.png) | ![Комментарии после](after/comments.png) |
| Входящие в браузере, 320 px | ![Входящие до](before/320-inbox.png) | ![Входящие после](web/320-inbox.png) |
| ИИ-агенты в браузере, 320 px | ![Агенты до](before/320-agents.png) | ![Агенты после](web/320-agents.png) |

## Android · дополнительные состояния

| Редактор | Выбор даты | Некорректный диапазон |
|---|---|---|
| ![Редактор](after/edit.png) | ![Календарь](after/picker.png) | ![Порядок дат](after/invalid.png) |

| Клавиатура | Меню задачи | Подтверждение удаления |
|---|---|---|
| ![Ввод](after/keyboard.png) | ![Действия](after/actions.png) | ![Подтверждение](after/confirm.png) |

- [Заставка](after/splash.png), [быстрое создание из списка](after/quick.png),
  [настройки](after/settings.png), [карточка участника](after/member.png).
- Переписка без перезагрузки: [Android](after/sync.png) и [Chromium](web/sync.png).
- [Другая доска без сообщений](after/empty.png), [снятое размещение](after/denied.png),
  [отзыв доступа](after/revoked.png), [потеря соединения](after/offline.png).

### Узкий экран, 320 × 640 dp, шрифт 130%, три кнопки навигации

Проверка с названием доски из 100 символов и заголовком задачи из 240.
В списке текст сокращается, в самой карточке доступен целиком с прокруткой.

| Канбан | Список | Полное название |
|---|---|---|
| ![Канбан](after/small-board.png) | ![Список](after/small-list.png) | ![Название](after/small-title.png) |
| ![Размещения](after/small-places.png) | ![Обсуждение](after/small-comments.png) | ![Ввод](after/small-keyboard.png) |

## Веб · Chromium

| Экран | 1440 × 900 | 360 × 800 |
|---|---|---|
| Канбан | [Открыть](web/1440-kanban.png) | [Открыть](web/360-kanban.png) |
| Список | [Открыть](web/1440-list.png) | [Открыть](web/360-list.png) |
| Календарь | [Открыть](web/1440-calendar.png) | [Открыть](web/360-calendar.png) |
| Гант | [Открыть](web/1440-gantt.png) | [Открыть](web/360-gantt.png) |
| Входящие | [Открыть](web/1440-inbox.png) | [Открыть](web/360-inbox.png) |
| Задача | [Открыть](web/1440-detail.png) | [Открыть](web/360-detail.png) |
| Обсуждение | [Открыть](web/1440-comments.png) | [Открыть](web/360-comments.png) |
| Доступ | [Открыть](web/1440-access.png) | [Открыть](web/360-access.png) |
| ИИ-агенты | [Открыть](web/1440-agents.png) | [Открыть](web/360-agents.png) |

[Сборка и обновление приложения](../mobile/README.md)
