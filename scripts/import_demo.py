"""Import an isolated NEXBOARD fixture over HTTP. Never deletes boards or tasks."""

import json
import os
from contextlib import ExitStack, contextmanager
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from demo_content import task_fields

GROUPS = {
    "roadmap": ("Product Roadmap", 60),
    "sprint": ("Sprint 04", 10),
    "backlog": ("Engineering Backlog", 350),
    "personal_a": ("Personal Workspace", 50),
    "personal_b": ("Personal Workspace", 50),
}
SHARED = ("roadmap", "sprint", "backlog")


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def request(client, method, path, **kwargs):
    response = client.request(method, path, **kwargs)
    if not response.is_success:
        raise SystemExit(
            f"{method} {path}: HTTP {response.status_code}. Сверьте стенд и манифест."
        )
    if response.content:
        return response.json()


def login(client, suffix):
    data = {
        "email": os.environ[f"DEMO_EMAIL_{suffix}"],
        "password": os.environ[f"DEMO_PASSWORD_{suffix}"],
    }
    response = client.post("auth/login", json=data)
    if response.status_code == 401:
        return request(client, "POST", "auth/register", json=data)
    require(response.is_success, f"Вход: HTTP {response.status_code}")
    return response.json()


@contextmanager
def personal_api(web):
    name = "NEXBOARD: служебный импорт demo"
    # Reserved name on dedicated demo accounts: recover after an interrupted import.
    for previous in request(web, "GET", "tokens"):
        if previous["name"] == name and not previous["revoked_at"]:
            request(web, "DELETE", "tokens/" + previous["id"])
    token = request(web, "POST", "tokens", json={"name": name})
    try:
        with httpx.Client(
            base_url=web.base_url,
            headers={"Authorization": "Bearer " + token["secret"]},
            timeout=30,
        ) as client:
            yield client
    finally:
        request(web, "DELETE", "tokens/" + token["id"])


def prepare(web, name, group, expected, peer):
    found = [
        b
        for b in request(web, "GET", "boards")
        if b["role"] == "owner" and b["name"] == name
    ]
    require(len(found) <= 1, "Неоднозначная доска: " + name)
    if expected:
        require(
            found and found[0]["id"] == expected,
            "Доска не совпадает с манифестом: " + name,
        )
    board_id = (
        found[0]["id"]
        if found
        else request(web, "POST", "boards", json={"name": name})["id"]
    )
    path = "boards/" + board_id
    board = request(web, "GET", path)
    members = request(web, "GET", path + "/members")
    peers = {m["id"] for m in members if m["role"] != "owner"}
    require(peers <= ({peer["id"]} if peer else set()), "Посторонний участник: " + name)
    if peer and not peers:
        request(web, "POST", path + "/members", json={"email": peer["email"]})
    cols = {c["name"]: c["id"] for c in board["columns"]}
    match = {"If-Match": f'"{board["layout_version"]}"'}
    if group == "roadmap" and "В процессе" not in cols:
        request(
            web,
            "PATCH",
            path + "/columns/" + cols["В работе"],
            json={"name": "В процессе"},
            headers=match,
        )
    if group == "sprint" and "Проверка" not in cols:
        request(
            web, "POST", path + "/columns", json={"name": "Проверка"}, headers=match
        )
    return board_id


def cards(board):
    return [card["task"] for col in board["columns"] for card in col["cards"]]


def seed(api, group, board, state, save):
    existing = cards(board)
    by_title = {t["title"]: t for t in existing}
    require(len(existing) == len(by_title), "Повтор заголовка на доске: " + group)
    for i in range(1, GROUPS[group][1] + 1):
        fields = task_fields(group, i)
        name = f"{group}:{i}"
        task = by_title.get(fields["title"])
        if name in state:
            require(
                task and all(task[k] == v for k, v in state[name].items()),
                "Изменён ключ или задача: " + name,
            )
            continue
        if not task:
            cols = board["columns"]
            col = (
                next(c for c in cols if c["name"] == "В процессе")
                if name == "roadmap:24"
                else cols[(i - 1) % len(cols)]
            )
            task = request(
                api,
                "POST",
                "tasks",
                json={
                    **fields,
                    "placement": {"board_id": board["id"], "column_id": col["id"]},
                },
            )
        state[name] = {k: task[k] for k in ("id", "key")}
        save()


def publish(api, board, tasks):
    placed = {t["id"] for t in cards(board)}
    version = board["layout_version"]
    for i in range(1, 31):
        task_id = tasks[f"roadmap:{i}"]["id"]
        if task_id in placed:
            continue
        cols = board["columns"]
        col = (
            next(c for c in cols if c["name"] == "В работе")
            if i == 24
            else cols[(i - 1) % len(cols)]
        )
        result = request(
            api,
            "POST",
            f"boards/{board['id']}/placements",
            json={
                "task_id": task_id,
                "column_id": col["id"],
                "layout_version": version,
            },
        )
        version = result["layout_version"]


def discussions(webs, boards, tasks):
    task = request(webs["A"], "GET", "tasks/" + tasks["roadmap:24"]["id"])
    threads = {
        "roadmap": [
            ("A", "Для первого релиза оставим вход по почте. Подтверждение адреса пока не нужно."),
            ("B", "Согласовано. В критерии приёмки добавлю выход на одном устройстве без завершения остальных сессий."),
        ],
        "sprint": [
            ("B", "Проверил вход в двух браузерах. Осталось проверить повторный вход на телефоне."),
            ("A", "Возьму Android. После проверки перенесу карточку в «Проверка» только на доске спринта."),
        ],
    }
    for group, messages in threads.items():
        board = boards[group]
        place = next(p for p in task["placements"] if p["board_id"] == board)
        path = f"boards/{board}/placements/{place['id']}/comments"
        for author, body in messages:
            web = webs[author]
            if not any(c["can_edit"] and c["body"] == body for c in request(web, "GET", path)):
                request(web, "POST", path, json={"body": body})
        actual = request(webs["B"], "GET", path)
        require(all(any(c["body"] == body for c in actual) for _, body in messages),
                "Не совпала история обсуждения: " + group)


def verify(apis, boards, tasks):
    ids = {t["id"] for t in tasks.values()}
    require(
        len(ids) == len({t["key"] for t in tasks.values()}) == 520,
        "Неверное количество задач",
    )
    total = 0
    for group, board_id in boards.items():
        expected = {tasks[f"{group}:{i}"]["id"] for i in range(1, GROUPS[group][1] + 1)}
        if group == "sprint":
            expected.update(tasks[f"roadmap:{i}"]["id"] for i in range(1, 31))
        for suffix, api in apis.items():
            path = "boards/" + board_id
            if group not in SHARED and group != "personal_" + suffix.lower():
                require(
                    api.get(path).status_code == 404, "Нарушена изоляция личных досок"
                )
                continue
            board = request(api, "GET", path)
            rows = cards(board)
            require(
                board["is_shared"] == (group in SHARED)
                and len(rows) == len(expected)
                and {t["id"] for t in rows} == expected,
                "Не совпали размещения: " + group,
            )
        total += len(expected)
    require(total == 550, "Неверное количество размещений")
    sample = tasks["roadmap:24"]
    detail = request(apis["B"], "GET", "tasks/" + sample["id"])
    locations = {p["board_name"]: p["column_name"] for p in detail["placements"]}
    print(f"520 задач, {total} размещений, Sprint 04: 40. {sample['key']}: {locations}")


def main():
    origin = os.getenv("PUBLIC_ORIGIN", "http://localhost:3000").rstrip("/")
    url = urlsplit(origin)
    require(
        url.scheme + "://" + url.netloc == origin
        and not url.username
        and (
            url.scheme == "https"
            or (
                url.scheme == "http"
                and url.hostname in ("localhost", "127.0.0.1", "::1")
            )
        ),
        "Нужен HTTPS origin или локальный HTTP",
    )
    path = Path(os.getenv("DEMO_MANIFEST", ".local/demo-manifest.json"))
    state = (
        json.loads(path.read_text())
        if path.exists()
        else {"origin": origin, "boards": {}, "tasks": {}}
    )
    require(state["origin"] == origin, "Манифест другого стенда")

    def save():
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, indent=2) + "\n")
        tmp.replace(path)

    with ExitStack() as stack:
        webs = {}
        users = {}
        for suffix in "AB":
            web = stack.enter_context(
                httpx.Client(
                    base_url=origin + "/api/v1/",
                    headers={"Origin": origin, "X-Nexboard": "1"},
                )
            )
            users[suffix] = login(web, suffix)
            stack.callback(request, web, "POST", "auth/logout")
            webs[suffix] = web
            if not path.exists():
                require(
                    not request(web, "GET", "boards")
                    and not request(web, "GET", "tasks")["items"],
                    "Используйте пустые демоаккаунты либо исходный манифест",
                )
        owners = [u["id"] for u in users.values()]
        require(
            len(set(owners)) == 2 and owners == state.setdefault("users", owners),
            "Не совпали аккаунты",
        )
        save()
        boards, tasks = state["boards"], state["tasks"]
        apis = {k: stack.enter_context(personal_api(web)) for k, web in webs.items()}
        for group, (name, _) in GROUPS.items():
            owner = "B" if group == "personal_b" else "A"
            boards[group] = prepare(
                webs[owner],
                name,
                group,
                boards.get(group),
                users["B"] if group in SHARED else None,
            )
            save()
            board = request(apis[owner], "GET", "boards/" + boards[group])
            seed(apis[owner], group, board, tasks, save)
        publish(
            apis["A"], request(apis["A"], "GET", "boards/" + boards["sprint"]), tasks
        )
        discussions(webs, boards, tasks)
        verify(apis, boards, tasks)
    print("Токены импорта отозваны.")


if __name__ == "__main__":
    try:
        main()
    except httpx.RequestError as exc:
        raise SystemExit(
            "Ошибка транспорта. Повторите с тем же манифестом после проверки стенда и токенов."
        ) from exc
