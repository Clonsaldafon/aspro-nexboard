from concurrent.futures import ThreadPoolExecutor


def together(*operations):
    with ThreadPoolExecutor(2) as pool:
        return sorted(r.status_code for r in pool.map(lambda fn: fn(), operations))


def test_independent_moves_and_shared_fields(alice):
    task = alice.post("tasks", json={"title": "Одна задача"}).json()
    url = "tasks/" + task["id"]
    assert alice.get("tasks?scope=inbox").json()["items"][0]["id"] == task["id"]
    boards = [alice.post("boards", json={"name": name}).json() for name in ("A", "B")]
    paths = ["boards/" + b["id"] for b in boards]
    placements = []
    for path, b in zip(paths, boards):
        body = {
            "task_id": task["id"],
            "column_id": b["columns"][0]["id"],
            "layout_version": 1,
        }
        placed = alice.post(path + "/placements", json=body).json()
        placements.append(path + "/placements/" + placed["placement"]["id"])
        assert (
            alice.post(
                path + "/placements", json=body | {"layout_version": 2}
            ).status_code
            == 409
        )
    assert not alice.get("tasks?scope=inbox").json()["items"]

    def move(i, col, version):
        return alice.patch(
            placements[i],
            json={
                "column_id": boards[i]["columns"][col]["id"],
                "before_placement_id": None,
                "layout_version": version,
            },
        )

    assert together(lambda: move(0, 1, 2), lambda: move(1, 2, 2)) == [200, 200]
    assert together(lambda: move(1, 0, 3), lambda: move(1, 1, 3)) == [200, 409]
    assert alice.get(url).json()["updated_at"] == task["updated_at"]

    def patch():
        return alice.patch(
            url,
            json={
                "version": 1,
                "title": "Новое",
                "priority": "high",
                "description": "Общий текст",
                "due_date": "2026-12-30",
            },
        )

    assert together(patch, patch) == [200, 409]
    for i, path in enumerate(paths):
        b = alice.get(path).json()
        assert b["layout_version"] == 3 + i
        cards = [card for c in b["columns"] for card in c["cards"]]
        assert len(cards) == 1
        assert cards[0]["task"]["priority"] == "high"
        assert cards[0]["task"]["title"] == "Новое"
        if i == 0:
            assert b["columns"][1]["cards"] == cards
    assert len(alice.get("tasks", params={"q": "Общий"}).json()["items"]) == 1
    assert alice.delete(url, headers={"If-Match": '"1"'}).status_code == 409
    assert alice.delete(url, headers={"If-Match": '"2"'}).status_code == 204
    assert alice.get(url).status_code == 404


def test_anchor_and_board_deletion(alice):
    board = alice.post("boards", json={"name": "Спринт"}).json()
    path = "boards/" + board["id"]
    target = {"board_id": board["id"], "column_id": board["columns"][0]["id"]}
    first, second = [
        alice.post("tasks", json={"title": t, "placement": target}).json()
        for t in ("a", "b")
    ]
    p = second["placements"][0]
    assert (
        alice.patch(
            path + "/placements/" + p["id"],
            json={
                "layout_version": 3,
                "column_id": p["column_id"],
                "before_placement_id": first["placements"][0]["id"],
            },
        ).status_code
        == 200
    )
    cards = alice.get(path).json()["columns"][0]["cards"]
    assert [(c["task"]["title"], c["placement"]["position"]) for c in cards] == [
        ("b", 0),
        ("a", 1),
    ]
    assert alice.delete(path, headers={"If-Match": '"4"'}).status_code == 204
    assert len(alice.get("tasks?scope=inbox").json()["items"]) == 2
