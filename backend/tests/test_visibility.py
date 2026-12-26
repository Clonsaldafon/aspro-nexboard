"""Интеграционные тесты HTTP API по ТЗ v1.0 §§3, 4, 8.

Покрыто: приватная + общая доска двух пользователей; отсутствие утечек в
поиске, деталях задачи и снимке доски; запрет перепубликации чужой задачи и
повторного размещения; отзыв членства; возврат задачи во «Входящие» после
снятия обоих размещений.

Контракт фикстур: alice и bob — авторизованные синхронные httpx.Client
(base_url http://api:8000/api/v1/, CSRF-заголовки), новые аккаунты на тест;
пути относительные ('boards'); GET me => {id,email}; POST boards => BoardSnapshot;
POST placements => {placement,layout_version}. Все данные создаются внутри теста.
"""


def _json(response, status=200):
    assert response.status_code == status, (
        f"ожидал {status}, получил {response.status_code}: {response.text}"
    )
    return response.json()


def _items(payload):
    # GET /boards может отдавать список или {items:[...]}; GET /tasks => {items,has_more}
    return payload["items"] if isinstance(payload, dict) else payload


def _create_board(client, name):
    snap = _json(client.post("boards", json={"name": name}), 201)
    assert snap["name"] == name and snap["columns"]
    return snap


def _column_id(snap):
    return min(snap["columns"], key=lambda c: c["position"])["id"]


def _placement_ids(snap):
    return [card["placement"]["id"] for col in snap["columns"] for card in col["cards"]]


def _invite(client, board_id, email):
    _json(client.post(f"boards/{board_id}/members", json={"email": email}), 201)


def test_private_board_invisible_to_other_user(alice, bob):
    me_a = _json(alice.get("me"))
    me_b = _json(bob.get("me"))
    assert me_a["id"] != me_b["id"]

    private = _create_board(alice, "Личная доска A")
    shared = _create_board(alice, "Общая доска")
    _invite(alice, shared["id"], me_b["email"])

    assert {b["id"] for b in _items(_json(alice.get("boards")))} == {
        private["id"],
        shared["id"],
    }

    secret = _json(
        alice.post(
            "tasks",
            json={
                "title": "Секретная задача A",
                "placement": {
                    "board_id": private["id"],
                    "column_id": _column_id(private),
                },
            },
        ),
        201,
    )

    # Боб видит только общую доску; приватная — как отсутствующая (404, без утечек)
    assert [b["id"] for b in _items(_json(bob.get("boards")))] == [shared["id"]]
    r_board = bob.get(f"boards/{private['id']}")
    r_task = bob.get(f"tasks/{secret['id']}")
    assert r_board.status_code == 404 and private["id"] not in r_board.text
    assert r_task.status_code == 404 and private["id"] not in r_task.text

    # Поиск не находит приватную задачу; снимок общей доски не утекает её данными
    assert _items(_json(bob.get("tasks", params={"q": "Секретная"}))) == []
    snap = bob.get(f"boards/{shared['id']}")
    assert snap.status_code == 200
    for leaked in (
        private["id"],
        private["name"],
        secret["id"],
        secret["key"],
        secret["title"],
        me_a["email"],
    ):
        assert leaked not in snap.text


def test_shared_board_snapshot_and_detail_hide_private_placement(alice, bob):
    me_a = _json(alice.get("me"))
    me_b = _json(bob.get("me"))
    private = _create_board(alice, "Личная доска")
    shared = _create_board(alice, "Общая доска")
    _invite(alice, shared["id"], me_b["email"])

    task = _json(
        alice.post(
            "tasks",
            json={
                "title": "Задача на двух досках",
                "placement": {
                    "board_id": private["id"],
                    "column_id": _column_id(private),
                },
            },
        ),
        201,
    )
    shared_now = _json(alice.get(f"boards/{shared['id']}"))
    _json(
        alice.post(
            f"boards/{shared['id']}/placements",
            json={
                "task_id": task["id"],
                "column_id": _column_id(shared_now),
                "layout_version": shared_now["layout_version"],
            },
        ),
        201,
    )

    # Снимок общей доски для Боб: задача один раз, только размещение через общую доску
    resp = bob.get(f"boards/{shared['id']}")
    assert resp.status_code == 200
    snap = resp.json()
    cards = [card for col in snap["columns"] for card in col["cards"]]
    assert [c["task"]["id"] for c in cards] == [task["id"]]
    assert cards[0]["placement"]["board_id"] == shared["id"]
    for leaked in (private["id"], private["name"], me_a["email"]):
        assert leaked not in resp.text

    # Детали для Боб: только видимое размещение; публикация и удаление — владельцу
    detail = _json(bob.get(f"tasks/{task['id']}"))
    assert [p["board_id"] for p in detail["placements"]] == [shared["id"]]
    assert detail["can_edit"] is True
    assert detail["can_place"] is False and detail["can_delete"] is False

    # Поиск: задача ровно один раз (уникальные задачи)
    found = _items(_json(bob.get("tasks", params={"q": "двух досках"})))
    assert [t["id"] for t in found] == [task["id"]]

    # Владелец видит оба размещения
    owner = _json(alice.get(f"tasks/{task['id']}"))
    assert {p["board_id"] for p in owner["placements"]} == {private["id"], shared["id"]}


def test_member_cannot_republish_foreign_task(alice, bob):
    me_b = _json(bob.get("me"))
    private = _create_board(alice, "Личная доска")
    shared = _create_board(alice, "Общая доска")
    _invite(alice, shared["id"], me_b["email"])

    foreign = _json(
        alice.post(
            "tasks",
            json={
                "title": "Чужая задача",
                "placement": {
                    "board_id": private["id"],
                    "column_id": _column_id(private),
                },
            },
        ),
        201,
    )

    # Скрытую для Боб задачу он опубликовать не может: 404 (не 403/422, без утечек)
    shared_now = _json(alice.get(f"boards/{shared['id']}"))
    denied = bob.post(
        f"boards/{shared['id']}/placements",
        json={
            "task_id": foreign["id"],
            "column_id": _column_id(shared_now),
            "layout_version": shared_now["layout_version"],
        },
    )
    assert denied.status_code == 404, denied.text
    assert foreign["id"] not in denied.text

    # Повторная публикация уже размещённой задачи — 409 already_placed
    own = _json(
        alice.post(
            "tasks",
            json={
                "title": "Своя задача",
                "placement": {
                    "board_id": shared["id"],
                    "column_id": _column_id(_json(alice.get(f"boards/{shared['id']}"))),
                },
            },
        ),
        201,
    )
    shared_now = _json(alice.get(f"boards/{shared['id']}"))
    dup = alice.post(
        f"boards/{shared['id']}/placements",
        json={
            "task_id": own["id"],
            "column_id": _column_id(shared_now),
            "layout_version": shared_now["layout_version"],
        },
    )
    assert dup.status_code == 409, dup.text
    assert dup.json()["error"]["code"] == "already_placed"

    # Участник может править доступную задачу, но не публиковать её у себя.
    destination = _create_board(bob, "Личная доска участника")
    target = f"boards/{destination['id']}/placements"
    body = {
        "task_id": own["id"],
        "column_id": _column_id(destination),
        "layout_version": destination["layout_version"],
    }
    assert bob.post(target, json=body).status_code == 403
    task_url = f"tasks/{own['id']}"
    assert bob.delete(task_url, headers={"If-Match": '"1"'}).status_code == 403
    assert (
        bob.patch(task_url, json={"version": 1, "priority": "high"}).status_code == 200
    )
    assert alice.get(task_url).json()["priority"] == "high"
    assert (
        bob.patch(
            target + "/" + own["placements"][0]["id"],
            json={
                "column_id": _column_id(destination),
                "before_placement_id": None,
                "layout_version": 1,
            },
        ).status_code
        == 404
    )


def test_membership_revocation_hides_board_and_its_tasks(alice, bob):
    me_b = _json(bob.get("me"))
    shared = _create_board(alice, "Общая доска")
    _invite(alice, shared["id"], me_b["email"])

    shared_now = _json(alice.get(f"boards/{shared['id']}"))
    task = _json(
        alice.post(
            "tasks",
            json={
                "title": "Задача до отзыва",
                "placement": {
                    "board_id": shared["id"],
                    "column_id": _column_id(shared_now),
                },
            },
        ),
        201,
    )

    # До отзыва Боб имеет доступ к доске и задаче
    assert bob.get(f"boards/{shared['id']}").status_code == 200
    assert _json(bob.get(f"tasks/{task['id']}"))["id"] == task["id"]

    revoked = alice.delete(f"boards/{shared['id']}/members/{me_b['id']}")
    assert revoked.status_code == 204, revoked.text

    # После отзыва доска и задача скрываются, учётная запись Боб остаётся активной
    assert bob.get(f"boards/{shared['id']}").status_code == 404
    assert bob.get(f"tasks/{task['id']}").status_code == 404
    assert _items(_json(bob.get("tasks", params={"q": "Задача до отзыва"}))) == []
    assert shared["id"] not in [b["id"] for b in _items(_json(bob.get("boards")))]
    assert _json(bob.get("me"))["id"] == me_b["id"]

    # Владелец ничего не теряет
    assert _json(alice.get(f"boards/{shared['id']}"))["id"] == shared["id"]


def test_task_returns_to_inbox_after_both_placements_removed(alice, bob):
    me_b = _json(bob.get("me"))
    private = _create_board(alice, "Личная доска")
    shared = _create_board(alice, "Общая доска")
    _invite(alice, shared["id"], me_b["email"])

    task = _json(
        alice.post(
            "tasks",
            json={
                "title": "Задача во входящие",
                "placement": {
                    "board_id": private["id"],
                    "column_id": _column_id(private),
                },
            },
        ),
        201,
    )
    shared_now = _json(alice.get(f"boards/{shared['id']}"))
    _json(
        alice.post(
            f"boards/{shared['id']}/placements",
            json={
                "task_id": task["id"],
                "column_id": _column_id(shared_now),
                "layout_version": shared_now["layout_version"],
            },
        ),
        201,
    )

    # Снятие первого размещения (приватная доска): Боб ещё видит задачу через общую
    private_now = _json(alice.get(f"boards/{private['id']}"))
    p_private = _placement_ids(private_now)
    assert len(p_private) == 1
    r = alice.delete(
        f"boards/{private['id']}/placements/{p_private[0]}",
        headers={"If-Match": f'"{private_now["layout_version"]}"'},
    )
    assert r.status_code == 204, r.text
    assert len(_json(bob.get(f"tasks/{task['id']}"))["placements"]) == 1

    # Снятие второго размещения: задача возвращается владельцу во «Входящие»
    shared_now = _json(alice.get(f"boards/{shared['id']}"))
    p_shared = _placement_ids(shared_now)
    assert len(p_shared) == 1
    r = alice.delete(
        f"boards/{shared['id']}/placements/{p_shared[0]}",
        headers={"If-Match": f'"{shared_now["layout_version"]}"'},
    )
    assert r.status_code == 204, r.text

    detail = _json(alice.get(f"tasks/{task['id']}"))
    assert detail["placements"] == []
    inbox = _items(_json(alice.get("tasks", params={"scope": "inbox"})))
    assert task["id"] in [t["id"] for t in inbox]

    # Боб теряет задачу: доступ был только через размещения
    assert bob.get(f"tasks/{task['id']}").status_code == 404
    assert _items(_json(bob.get("tasks", params={"q": "во входящие"}))) == []
